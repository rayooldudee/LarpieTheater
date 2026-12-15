# Additive viewing and discovery tools

Scope: do not modify provider configurations, existing playback selection, party transport, cosmetics, navbar or spotlight rules. No new paid dependencies or database migrations.

- Solo native video: local SRT/WebVTT upload, cue delay, size, color and background. No remote subtitle scraping; embedded players retain their existing controls.
- Title details: runtime and estimated binge planner from TMDB metadata.
- Profiles: library-state counts; owner-only on-demand calendar checks up to twenty saved titles.
- Search results: TMDB keyword matching, not full natural-language semantic search.
- Anime: opt-in screenshot identification via trace.moe. The worker validates bounded image uploads and forwards only bytes to the fixed upstream; results omit adult/unknown-classification entries and video previews. Upstream limits may apply.
- Existing JustWatch-powered listings remain unchanged.

Deferred pending separate credentials/approval and integration testing: Trakt OAuth and sync, external subtitle catalogs, Letterboxd CSV import, complete playback history and episode statistics, reminders, annual Wrapped, external trend feeds and adaptive streaming for compatible authorized HLS/DASH sources. Do not present these as implemented. No changes to existing source adapters or embedded frames.
