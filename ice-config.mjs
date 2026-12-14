const fallback = () => [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.cloudflare.com:443'] }];
const ttl = 3600;

// Only accept the documented relay service, never arbitrary network destinations
// from an upstream response. TURN keys remain on the Worker.
export async function iceConfiguration(env) {
  const direct = { iceServers: fallback(), relay: false, expiresAt: null, reason: 'relay_not_configured' };
  if (!env.TURN_KEY_ID || !env.TURN_API_TOKEN) return direct;
  try {
    const response = await fetch('https://rtc.live.cloudflare.com/v1/turn/keys/' +
      encodeURIComponent(env.TURN_KEY_ID) + '/credentials/generate-ice-servers', {
      method: 'POST', headers: { Authorization: 'Bearer ' + env.TURN_API_TOKEN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ttl}), signal: AbortSignal.timeout(7000), redirect: 'error'
    });
    if (!response.ok) return {...direct, reason:'relay_unavailable'};
    const {iceServers} = await response.json();
    const relay = (Array.isArray(iceServers) ? iceServers : [iceServers]).flatMap(server => {
      if (!server || typeof server.username !== 'string' || !server.username || typeof server.credential !== 'string' || !server.credential) return [];
      const urls = (Array.isArray(server.urls) ? server.urls : [server.urls]).filter(url =>
        typeof url === 'string' && /^turns?:turn\.cloudflare\.com:(?:80|443|3478|5349)(?:\?transport=(?:udp|tcp))?$/.test(url));
      return urls.length ? [{urls,username:server.username,credential:server.credential}] : [];
    });
    if (!relay.length) return {...direct, reason:'relay_unavailable'};
    return {iceServers:[...fallback(), ...relay],relay:true,expiresAt:Date.now()+ttl*1000};
  } catch { return {...direct, reason:'relay_unavailable'}; }
}
