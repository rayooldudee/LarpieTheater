# Larpie release and rollback

**Status: release candidate development branch; production not approved.** Keep `phase5/production-development` separate from main until Ray explicitly approves after hosted acceptance. No paid services, infrastructure changes, record deletion, storage import or production migration is authorized.

## Launch gates

1. Record the exact tested development SHA. Run `node --test tests/*.test.mjs`, both Worker journey harnesses and the browser harness described in STAGING.md. Verify that production Worker config and Durable Object class names/migration tags remain unchanged.
2. Provision only the isolated `larpie-staging` Worker with separately authorized secrets, no production storage, and a stage-specific Access allowlist. Confirm unauthorized visitors cannot access assets, APIs or room sockets. Confirm budget and available catalog credentials.
3. Ray and a friend complete the two-device, different-network acceptance checklist. Verify audible speech, mic privacy, relay where necessary, playback and seeking, account persistence, moderation and representative real catalog data. Test on actual mobile browsers. Disable or clearly label unavailable capabilities rather than advertising them as verified.
4. Record the current production Git head (observed before Phase 6: `7a44831e269801dd2e660c7cf427c9e7e0baea3b`), actual deployed Worker version ID, routes, binding names, and provider settings. Compare the deployment's source to the release candidate. Confirm existing session and storage compatibility; if a migration or data export is necessary, stop and obtain authorization.
5. After explicit approval, deploy the exact approved SHA through the existing production workflow, preserving Worker identity `larpietheater`, routes, secrets, bindings, and storage. Confirm the actual workflow and deployment target in the authenticated account first. Do not create a new production Worker or reinitialize its data. Check health, signed-in and signed-out journeys, existing account access, party reconnection, browser console errors and production metrics. Do not conflate successful deployment with successful acceptance.

## Rollback

If authentication, storage compatibility, core browsing or party operation regresses, pause further changes. Open the existing production Worker's Deployments panel and roll back to the recorded known-good Worker version. Cloudflare supports rolling back a deployment in the dashboard or via Wrangler. Do not delete the Worker or its Durable Objects; code rollback does not revert storage changes. Confirm existing data is readable before and after rollback, repeat core smoke tests, and record the failure and exact version. Revert the release commit if necessary to prevent automatic redeployment of a broken version. Keep staging independent.

Official reference: https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/
