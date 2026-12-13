# Phase 6 recovery — isolated development checkpoint

Base: bfe0db54fd12eb218e20ef5315186bc0aeba91f9. This branch reconstructs only the changes recorded here; the interrupted Work session's unpublished files were not available. Production and the original development ref are not modified.

## Implemented
- Separate `wrangler.staging.toml`: Worker name larpie-staging, same class definitions but independent Worker/storage namespaces and rate-limit IDs. No public route or workers.dev hostname is enabled by the file.
- Explicit reversible profile visibility, preserving omitted settings and library. Legacy publish-only clients remain supported.
- Browser identity hint on mutation requests and room handshakes. The authenticated session remains authoritative. A conflicting hint returns 409. Older clients without the hint remain compatible.
- Added regression tests for profile visibility and the identity-matching helper. Full integration verification is outstanding.

## Staging procedure
1. On an authenticated Wrangler installation run `npx wrangler deploy --config wrangler.staging.toml --dry-run`. Inspect the name and bindings; stop if they target production.
2. With authorization, deploy ONLY `npx wrangler deploy --config wrangler.staging.toml`. Configure staging-only secrets (TMDB_READ_TOKEN and, if approved, TURN_KEY_ID/TURN_API_TOKEN). Do not copy production storage, cookies, or secrets into source.
3. Provision a staging hostname protected with Cloudflare Access before exposing it; no staging hostname is claimed to exist. Ensure Access permits authenticated browser WebSocket upgrades and the API origin remains same-origin. Use distinct OAuth callbacks and test accounts. Check hosting/relay costs before enabling metered services.
4. Test both users with separate browser profiles and networks: room creation/invite, chat, reactions, host transfer, playback sync, reconnect, actual microphone audio, receiver-side mute/PTT, and session revocation. Inspect ICE candidate types and RTP receive bytes, without logging SDP, private IPs or secrets.
5. Verify complete account/privacy/library/discussion journeys with the real Worker; test physical devices and additional engines. Run Node 24 regression suite.
6. Do not merge or deploy production until approved. The existing production config is unchanged.

## Verification limits
No authenticated hosting session or Worker runtime available in this Chat environment. The configuration and source changes are not a deployed environment; real-network voice, authenticated staging, full integration tests, and production release remain open. The old Work workspace must be recovered separately if available.

## Local end-to-end harness

From a checkout of this recovery branch, start a disposable Worker using `npx wrangler dev --config wrangler.staging.toml --local --persist-to .wrangler/phase6-smoke`. In another terminal install the Python `websocket-client` package in a virtual environment and run `python tests/phase6-worker-smoke.py`. The script refuses remote origins. It checks two actual upgrades, presence, chat, reaction, playback state, host transfer, voice signaling, ICE configuration and logout, as well as privacy and stale writes. It creates disposable accounts; never use production. It intentionally does not claim microphone delivery or actual synchronized video decoding. This environment cannot install Wrangler (package registry DNS unavailable); the harness is added but has not run against a Worker.
