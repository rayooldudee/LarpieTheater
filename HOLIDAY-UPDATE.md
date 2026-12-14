# Winter collection — December 2026

A focused seasonal release based on production main 053a495, retaining the approved wordmark, account storage, room protocol and media functionality.

- Original SVG atlas of 24 free decorations, with reusable renderer, optional frame and profile atmosphere, persistent selection and explicit off/None. Regenerate the atlas with `python tools/generate-holiday-atlas.py`.
- Additive per-account SQLite table. New accounts are assigned one random decoration; existing accounts are initialized lazily and only once. Existing profile fields remain untouched. Disabled looks and private profile images are not disclosed to other users.
- New neon navbar strands, brand hover, seasonal campaign and card feedback. Reduced motion and contextual snow suspension; holiday campaign remains between recent/recommended and genres.
- Account menu and profile editor link to the cosmetics picker. Shared avatar rendering is used in social and watch-party views.

## Verification

- Node regressions: 55/55 passed.
- Local Wrangler: account/profile/catalog journey, two-client room Worker smoke tests, browser voice checks (synthetic mic streams, real local WebRTC peers), cosmetics persistence and two-client avatar/chat checks passed.
- Seasonal browser suite: desktop/mobile, shelf order, holiday brand, party search, password rejection, modal snow suspension and viewport bounds passed.
- Independent SQLite and Chromium review: account isolation, enum validation, 24 choices + None, resize at 1440/390/320 pixels, reduced motion, actual hover transforms, no page exceptions. Independent browser catalog/profile fixtures; local integration uses real Worker accounts and rooms with sample external catalog artwork.
- Physical-device remote microphone audio and authenticated production account changes were not re-tested in this seasonal release; no voice or playback protocol changes were made.

Rollback: redeploy the previous production commit 053a495584c55bee193cc6ce423ae5d74e50e3ca using the existing hosting release mechanism. The additional cosmetics table is backward-compatible; do not delete account storage.
