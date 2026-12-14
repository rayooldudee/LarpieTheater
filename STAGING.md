# Private staging and acceptance

Phase 6 uses the same Worker application and separate staging configuration. No production deployment is authorized by this document.

## Isolation and access

- Production configuration `wrangler.toml` remains unchanged; production is named `larpietheater`. Staging is named `larpie-staging` with its own Accounts and Room Durable Objects, v1 migrations and rate-limit namespaces.
- Staging workers.dev is enabled behind a per-Worker Cloudflare Access policy; preview URLs remain disabled. Do not attach a hostname to the production Worker or connect staging to its storage. Railway's owner-configured nginx front door is production context, not a staging proxy. GitHub main and development remain separate.
- In an authenticated Cloudflare account, verify free/paid limits, Worker name and bindings. Deploy only the staging config after ensuring the new name has no existing production data or routes. The staging Worker was created with **per-Worker Cloudflare Access** for all traffic (Cloudflare account members only). Invite additional testers through a narrowly scoped Access policy, never by granting them Cloudflare administration. Verify the policy before enabling or sharing the route. Do not change account-wide Access settings, DNS, or Railway infrastructure. Verify anonymous access denied for assets, APIs and WebSocket handshake before sharing. If the account cannot restrict spending or provide the required entitlement with no additional charges, hold deployment.
- Set a separately authorized `TMDB_READ_TOKEN` as a staging runtime secret. Without it, search and browse use a small curated catalog and live-only feeds explicitly fail. OAuth requires provider client IDs, secrets and registered staging callbacks if it is wanted in staging. Never copy production user records, secrets or session cookies.
- Cloudflare Realtime has a free allowance followed by metered TURN usage. See [TURN FAQ](https://developers.cloudflare.com/realtime/turn/faq/) and [credential generation](https://developers.cloudflare.com/realtime/turn/generate-credentials/). Confirm spending safeguards before provisioning TURN. Stage-specific secrets `TURN_KEY_ID`, `TURN_API_TOKEN` are needed for relay; keys never enter browser or Git. STUN is free. The Worker requests one-hour credentials after verified room membership, filters to the documented service, and refreshes before expiration. Connection statistics distinguish selected relay paths. Direct-only voice may fail on some networks.

## Run locally

Using Node 24 and Wrangler 4.173.1, from the repository root:

```sh
npx --yes wrangler@4.173.1 dev --local --config wrangler.staging.toml --ip 127.0.0.1 --port 8786 --persist-to ./phase6-local-state
```

Open http://localhost:8786 in a browser on the same computer. The Worker and SQLite Durable Objects are real, but the local Cloudflare runtime does not model every hosted limit. Local storage is disposable and gitignored. For supported local API checks, run in another terminal:

```sh
node --test tests/*.test.mjs
node tests/staging-journey.mjs
```

The journey creates randomly named disposable accounts and never uses production. Do not point it at a public URL. For hosted staging when access and budget are confirmed, use `wrangler deploy --config wrangler.staging.toml` after the isolation checks above. Apply the stage-only access controls before enabling its URL.

## Personal acceptance

1. On the private staging URL, create a test account and select private/public visibility in Edit profile. Save, rate and resume a credited film. Sign in on a separate device and verify the resume point. Sign out and change password; verify old sessions and invites behave correctly. Explore title, creator, season, search and filters with actual TMDB metadata.
2. Invite a friend on a different network. Both join voice explicitly. Confirm mute-on-join; speak only after unmuting. Test actual two-way audible speech, manual/automatic sensitivity, hold-to-talk, device change and test meter, independent volume, deafen and disconnect. Confirm two connected peers and measured latency. If both are behind restrictive networks verify a selected TURN relay. Verify silence at the receiving device on mute, deafen, test and release. Disconnect/reconnect Wi-Fi and test a long session across credential renewal. Ensure browsing keeps voice connected and logout stops capture.
3. Choose the same licensed film, play, pause, seek, transfer host, react and chat, kick a test participant, rotate invite, rejoin. Confirm sync after network recovery. Validate fullscreen, captions where available, phone orientation and touch behavior. Report browser, device and reproduction if a check fails.
4. Review real artwork, missing artwork, empty history and unavailable catalog behavior. On an authorized test, verify provider links/region and official embeds per title. Approve a production release only after resolving critical blockers.

Production rollback is the unmodified main ref or the last approved deployment. No migrations or account data have been transferred. Staging itself must be separately provisioned.

## Two-client integration verification

With the isolated local Worker running, use the following tests. The Python harness requires websocket-client; the optional browser harness requires Playwright and Chromium. Neither is a production runtime dependency.

```sh
python -m pip install websocket-client==1.9.0
python tests/phase6-worker-smoke.py --origin http://localhost:8786
npm install --no-save --package-lock=false playwright@1.61.1
npx playwright install chromium
node tests/phase6-browser.mjs
```

For isolated test dependency locations, the browser harness accepts `LARPIE_PLAYWRIGHT` (absolute module path), `LARPIE_CHROMIUM` (browser executable path), and `LARPIE_SCREENSHOTS` (optional output directory). It refuses non-loopback URLs. Real microphone and cross-network checks still require invited people on hosted staging.

See [RELEASE.md](RELEASE.md) for launch gates and rollback.

## Hosted staging setup checkpoint

The separate `larpie-staging` Worker was created on Cloudflare with all-traffic Access protection, account-members-only policy, preview builds off and the existing repository connection. Stage builds target `phase5/production-development`, using `test -f wrangler.staging.toml && npx --yes wrangler@4.173.1 deploy --config wrangler.staging.toml --name larpie-staging`. The starting account showed the free Workers daily quota; no service upgrade was selected. The initial Git build selected main by default, and the deployment guard prevents deploying main without the staging configuration. The next build must succeed before acceptance. No production routes or credentials have been changed.

Hosted staging is now operational at https://larpie-staging.alrybfj47.workers.dev/ with encrypted TMDB_READ_TOKEN. See PHASE6-VERIFICATION.md for hosted test results. Cloudflare Access is restricted to the owner's account; no preview route, additional tester access, or paid TURN enrollment was enabled.
