# Larpie Cinema Player
The existing player now has an overlay transport, seek and volume, browser-controls fallback, source console, manual check and switch, and bounded automatic failover. Embedded official players retain their own controls. Party playback only offers matching verified timelines (or a single default source). No generic third-party embed provider is enabled.

## Add an authorized source
Edit `public/authorized-sources.js` in the repository. Fill the authorizedEntries array using the example schema at the top of the file. Use the correct TMDB/IMDb movie ID or TMDB TV ID plus exact season/episode. Supply an HTTPS media URL, display label and rights/ownership reference. The Worker generates its media CSP origin allowlist from these entries. Deploy the Worker and static files together. Never put private credentials, bearer tokens or permanent signed URLs in this public file. Use a separately authenticated, server-side integration for private/DRM-protected content.

Use the same timeline ID only when the two renditions are the same edit and have aligned timestamps. Playback resumes at the saved position only for matching verified custom timelines; a different cut starts from the beginning. Built-in open-film alternate renditions retain their prior solo resume behavior. Download links remain restricted to existing downloadable open films. Native formats depend on the browser, including native HLS where available. This release does not implement DASH, MSE HLS, DRM, arbitrary scraping or provider account integration.

Checking a source verifies the actual media element or an official player's readiness event, not an HTTP HEAD response. A failed startup, media error or prolonged active buffering can try each remaining source once, with an 18-second timeout. User retries clear the failed-source set. An iframe load alone is not evidence of playable media.

## Design references
Plex Web App Player and playback quality settings; Jellyfin track/quality menus; YouTube keyboard shortcuts; Shaka Player bounded retry/error recovery documentation.
