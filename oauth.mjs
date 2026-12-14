const providers = {
  google: ['https://accounts.google.com/o/oauth2/v2/auth', 'https://oauth2.googleapis.com/token', 'https://www.googleapis.com/oauth2/v3/certs'],
  apple: ['https://appleid.apple.com/auth/authorize', 'https://appleid.apple.com/auth/token', 'https://appleid.apple.com/auth/keys'],
  microsoft: ['https://login.microsoftonline.com/common/oauth2/v2.0/authorize', 'https://login.microsoftonline.com/common/oauth2/v2.0/token', 'https://login.microsoftonline.com/common/discovery/v2.0/keys']
};

const encode = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const decode = data => Uint8Array.from(atob(data.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0));
const random = () => encode(crypto.getRandomValues(new Uint8Array(32)));
const idPattern = /^[A-Za-z0-9_-]{43}$/;
const flowCookie = (value, age) => '__Host-larpie-oauth=' + value + '; Path=/; Secure; HttpOnly; SameSite=None; Max-Age=' + age;
const configured = (env, name) => Boolean(env[name.toUpperCase() + '_CLIENT_ID'] && env[name.toUpperCase() + '_CLIENT_SECRET']);

async function verifiedClaims(token, name, client, nonce) {
  if (typeof token !== 'string' || token.length > 16000) throw new Error('Invalid identity token');
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('Invalid identity token');
  const read = part => JSON.parse(new TextDecoder().decode(decode(part)));
  const header = read(parts[0]);
  const claims = read(parts[1]);
  const issuers = {
    google: ['https://accounts.google.com', 'accounts.google.com'],
    apple: ['https://appleid.apple.com'],
    microsoft: /^[a-f0-9-]{36}$/i.test(claims.tid || '') ? ['https://login.microsoftonline.com/' + claims.tid + '/v2.0'] : []
  };
  const now = Date.now() / 1000;
  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !issuers[name].includes(claims.iss) ||
      claims.aud !== client || claims.nonce !== nonce || !(claims.exp > now) ||
      (claims.nbf !== undefined && !(claims.nbf <= now + 60)) ||
      typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 255) throw new Error('Invalid identity claims');
  const response = await fetch(providers[name][2], { signal: AbortSignal.timeout(7000), redirect: 'error' });
  if (!response.ok) throw new Error('Identity keys unavailable');
  const { keys } = await response.json();
  const jwk = keys.find(key => key.kid === header.kid && key.kty === 'RSA' && (!key.use || key.use === 'sig') &&
    (!key.issuer || key.issuer.replace('{tenantid}', claims.tid) === claims.iss));
  if (!jwk) throw new Error('Unknown signing key');
  const algorithm = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
  const key = await crypto.subtle.importKey('jwk', jwk, algorithm, false, ['verify']);
  if (!await crypto.subtle.verify(algorithm, key, decode(parts[2]), new TextEncoder().encode(parts.slice(0, 2).join('.')))) {
    throw new Error('Invalid identity signature');
  }
  return claims;
}

export async function oauth(request, url, env, account, headers) {
  if (url.pathname === '/api/oauth/providers' && request.method === 'GET') {
    return Response.json(Object.keys(providers).filter(name => configured(env, name)), { headers });
  }
  const path = url.pathname.match(/^\/api\/oauth\/(google|apple|microsoft)\/(start|callback)$/);
  if (!path) return Response.json({}, { status: 404, headers });
  const [, name, action] = path;
  const finish = (status, cookie) => {
    const result = new Headers(headers);
    result.set('Location', status === 'ok' ? '/' : '/?signin=' + status);
    result.append('Set-Cookie', flowCookie('', 0));
    if (cookie) result.append('Set-Cookie', cookie);
    return new Response(null, { status: 303, headers: result });
  };
  if (!configured(env, name)) return finish('unavailable');
  const client = env[name.toUpperCase() + '_CLIENT_ID'];
  const redirect = url.origin + '/api/oauth/' + name + '/callback';
  const internal = (route, data) => account.fetch('https://accounts/' + route, {
    method: 'POST', headers: { Cookie: request.headers.get('Cookie') || '' }, body: JSON.stringify(data)
  });
  try {
    if (action === 'start' && request.method === 'GET') {
      if (request.headers.get('Sec-Fetch-Site') === 'cross-site') return finish('retry');
      const state = random(), nonce = random(), proof = random(), verifier = random();
      const saved = await internal('oauth-start', { name, state, nonce, proof, verifier, link: url.searchParams.get('link') === '1', expected: url.searchParams.get('expected'), redirect });
      if (!saved.ok) return finish('retry');
      const target = new URL(providers[name][0]);
      target.search = new URLSearchParams({ client_id: client, redirect_uri: redirect,
        response_type: 'code', scope: name === 'apple' ? 'email' : 'openid email', state, nonce });
      if (name === 'apple') target.searchParams.set('response_mode', 'form_post');
      else {
        target.searchParams.set('code_challenge_method', 'S256');
        target.searchParams.set('code_challenge', encode(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)))));
      }
      return new Response(null, { status: 303, headers: { ...headers, Location: target.href, 'Set-Cookie': flowCookie(proof, 600) } });
    }
    if (action !== 'callback' || request.method !== (name === 'apple' ? 'POST' : 'GET')) return finish('retry');
    let params = url.searchParams;
    if (name === 'apple') {
      if (!request.headers.get('Content-Type')?.startsWith('application/x-www-form-urlencoded')) return finish('retry');
      const reader = request.body?.getReader();
      if (!reader) return finish('retry');
      const decoder = new TextDecoder();
      let text = '', size = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > 8192) { await reader.cancel(); return finish('retry'); }
        text += decoder.decode(value, { stream: true });
      }
      params = new URLSearchParams(text + decoder.decode());
    }
    const state = params.get('state'), code = params.get('code');
    const proof = (request.headers.get('Cookie') || '').match(/(?:^|;\s*)__Host-larpie-oauth=([\w-]{43})(?=;|$)/)?.[1];
    if (!proof || !idPattern.test(state || '') || !code || code.length > 4096) return finish('retry');
    const consumed = await internal('oauth-consume', { name, state, proof, redirect });
    if (!consumed.ok) return finish('retry');
    const { verifier, nonce, session } = await consumed.json();
    const body = new URLSearchParams({ grant_type: 'authorization_code', client_id: client, redirect_uri: redirect,
      client_secret: env[name.toUpperCase() + '_CLIENT_SECRET'], code });
    if (name !== 'apple') body.set('code_verifier', verifier);
    const tokens = await fetch(providers[name][1], { method: 'POST', body, redirect: 'error', signal: AbortSignal.timeout(10000) });
    if (!tokens.ok) return finish('retry');
    const claims = await verifiedClaims((await tokens.json()).id_token, name, client, nonce);
    const email = typeof claims.email === 'string' ? claims.email.trim().toLowerCase() : '';
    const verified = [true, 'true'].includes(claims.email_verified);
    const trustedEmail = verified && (name === 'apple' || (name === 'google' && (email.endsWith('@gmail.com') || claims.hd === email.split('@')[1])));
    const result = await internal('oauth-login', { provider: name, subject: claims.iss + '|' + claims.sub,
      email: trustedEmail && email.length <= 254 && /^[^\s@]+@[^\s@]+$/.test(email) ? email : null, session });
    return result.ok ? finish('ok', result.headers.get('Set-Cookie')) : finish(result.status === 409 ? 'linked' : 'retry');
  } catch { return finish('retry'); }
}
