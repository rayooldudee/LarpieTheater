# Provider adapter activation review

All 15 configurations are enabled in this branch on the basis of the repository owner's reported agreements, subject to required provider attribution. Credits are included in README.md. The GitHub repository's About description must also contain these credits before production deployment: Viduki, Vidy, VidFast, VidLink, VidRock, VidZee, XPass, Megaplay, TryEmbed, and NovusCloud.

Eight movie/TV choices, five SUB/DUB choices and two HSUB choices. Viduki internal servers remain internal. The unverified vidfast.pro alias is not enabled. Non-captured movie patterns remain extrapolations. Anime episode mappings must match the exact TMDB type, title, season and episode before anime-specific choices are shown.

Native open films and official uploads retain precedence. The existing manual source switch and iframe-error fallback are retained. VidLink's public documentation provides playback events and a startAt parameter; other providers do not have verified message contracts in this branch. External provider frames are unsandboxed at the owner's request for playback compatibility. Browser popup, navigation and download policies apply; provider popups and redirects are no longer reliably blocked by Larpie. The origin allowlist and sensitive-device permission restrictions remain. An iframe load does not prove playback.

Unit tests use synthetic IDs. Real playback, provider availability, language accuracy, and compatibility on the deployed site have not been verified. The repository owner's authorization statement is recorded as reported, not independently verified.

Popup handling: unsandboxed cross-origin frames are subject to browser popup policies. Parent-page JavaScript cannot override the provider's window.open or intercept its internal links; CSP frame-src is not a popup blocker. Player help recommends keeping the browser's popup and redirect protection enabled and switching sources if needed. No proxy rewriting, provider ad-control bypass or global opener policy change is used.

## Measured playback health

The optional health model records provider reports, probes origins, applies failure/cooldown state, and lets the Worker order sources for a title. These measurements are evidence of reachability or reported player behavior, not provider authorization and not a guarantee that a title is available, licensed, or playable. Agreement data remains the separate owner-reported source of embedding permission.

An origin probe proves only that the tested origin answered in a way the probe could classify; it does not prove that an iframe or a title will play. Most providers in this branch do not have a verified parent-frame event contract. Only VidLink's documented `PLAYER_EVENT` contract is used for verified provider events; failover and playback reporting for other providers are heuristic (load, timeout, and explicit iframe-error signals). Static ordering remains available with `PLAYBACK_HEALTH=off`.

## Unplayed PaaS template guesses

BingeAPI, VidCore, VidSrc, and 2Embed are enabled as reported-agreement templates. EmbedMaster remains skipped and is not enabled. These remain unplayed template guesses and are not authorization or availability evidence. Intended ad-cost weights are 30 (BingeAPI, no ads reported), 15 (VidCore), 10 (VidSrc), and 5 (2Embed). VidCore, VidSrc, and 2Embed carry ads and are intentionally demoted.

VidSrc's `vidsrc.me` domain is mutable; `https://vidsrc.domains/` is the adapter review's documented source of truth. The health Durable Object stores one `provider_domains` row and a domain move updates that single row; the provider record and Worker origin are refreshed from it. Until a domain or contract is verified, these templates use no invented postMessage contract.

Client failure modes are measured separately: load in 1.5 seconds with no load event is `blocked` (DNS/policy), no playing event by 8 seconds is `timeout`, and playback followed by an error or blank frame is `error`. `blocked` has a separate breaker threshold of two; timeout and error retain existing failure thresholds. Local 7-day block memory and popup-heavy device memory affect only that device.
