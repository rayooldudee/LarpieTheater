# Provider adapter activation review

All 15 configurations are enabled in this branch on the basis of the repository owner's reported agreements, subject to required provider attribution. Credits are included in README.md. The GitHub repository's About description must also contain these credits before production deployment: Viduki, Vidy, VidFast, VidLink, VidRock, VidZee, XPass, Megaplay, TryEmbed, and NovusCloud.

Eight movie/TV choices, five SUB/DUB choices and two HSUB choices. Viduki internal servers remain internal. The unverified vidfast.pro alias is not enabled. Non-captured movie patterns remain extrapolations. Anime episode mappings must match the exact TMDB type, title, season and episode before anime-specific choices are shown.

Native open films and official uploads retain precedence. The existing manual source switch and iframe-error fallback are retained. VidLink's public documentation provides playback events and a startAt parameter; other providers do not have verified message contracts in this branch. External provider frames are unsandboxed at the owner's request for playback compatibility. Browser popup, navigation and download policies apply; provider popups and redirects are no longer reliably blocked by Larpie. The origin allowlist and sensitive-device permission restrictions remain. An iframe load does not prove playback.

Unit tests use synthetic IDs. Real playback, provider availability, language accuracy, and compatibility on the deployed site have not been verified. The repository owner's authorization statement is recorded as reported, not independently verified.

Popup handling: unsandboxed cross-origin frames are subject to browser popup policies. Parent-page JavaScript cannot override the provider's window.open or intercept its internal links; CSP frame-src is not a popup blocker. Player help recommends keeping the browser's popup and redirect protection enabled and switching sources if needed. No proxy rewriting, provider ad-control bypass or global opener policy change is used.
