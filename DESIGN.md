# Larpie · Phase 5.1

This development revision follows Concept D and the owner's revised direction for watch parties. The approved SVG wordmarks and favicon remain byte-for-byte identical. [Verification and release limits](PHASE5-1-VERIFICATION.md)

## A screen, then a shelf

The featured still runs to the edges. The subject stays on the right on larger screens, with the title and main action aligned to the shelf below. A slanted three-stroke mark ties section labels to the active navigation tab and the feature selector. It echoes the lean of the wordmark. Rotation starts only on request. The sound cue belongs to Replay intro with sound.

Use cool ink (#0c0e12), off-white (#f7f7f3) and pale yellow (#f6ed7b) for current position, progress and primary actions. Use local DM Sans for the interface and Bricolage Grotesque for titles and shelf headings. Let the artwork supply the other colors. Preserve the title text when a title graphic fails.

Continue Larping uses landscape images, a progress line and time remaining where known. Recommended for You follows with upright posters. A profile with no banner moves straight to identity and lists. A viewer with an empty list gets an explanation and a way back into Movies. Cards with no image still have a title. Future releases, outside providers and playable films have distinct actions.

Phones put the five browsing destinations at thumb level and move search into an expandable header. Omit the feature synopsis on small screens. Keep the feature selector and artwork above the two personal shelves. Rows use native touch scrolling, arrow controls for keyboard and desktop browsing, and recalculate when the viewport changes.

## Application structure

The Worker still serves native modules. No new framework, build system or runtime dependency is required. The six previous application stylesheets were removed. In public/ui, core.css owns shared tokens, controls, navigation, forms and dialogs. catalog.css owns discovery and shelves. detail.css covers credits, profiles, discussions and episodes. player.css owns the shared stage and solo playback. party.css scopes the channel workspace and dock. The offline shell has an independent cache, local fonts and a restrictive content policy.

Shared DOM primitives live in elements.js. shelves.js owns card and rail behavior. availability.js classifies actions consistently. theater.js coordinates catalog routes, user state and title views. app.js continues to own media, room sessions and the existing API calls. party-ui.js manages the workspace and panels. Keep the media element and voice session alive across in-app browsing. A document reload ends that local session.

## Screening room

The [Discord Go Live and screen share reference](https://support.discord.com/hc/en-us/articles/360040816151-Go-Live-and-Screen-Share) informed the fixed channel list, participant rows, lower connection strip and stage. Larpie uses the middle column for synchronized local playback. Chat sits on a lighter charcoal panel with grouped messages, timestamps and reactions. A participant tile, context click or options control exposes listening levels and permitted moderator actions. Green rings indicate detected sound. A flat connection label distinguishes membership from connected audio peers.

Theater mode clears the stage while retaining voice controls. Fullscreen uses browser support. Phones switch the area below video between participants and conversation, with voice at the bottom. Disconnecting voice, stopping the shared title and leaving the room are separate actions. Larpie does not broadcast a participant's screen or retransmit their movie.

## Sources and rights

- Catalog integrations supply descriptive data and artwork. [TMDB terms and attribution](https://developer.themoviedb.org/docs/faq) and [provider data](https://developer.themoviedb.org/reference/movie-watch-providers) need review for the intended use. The provider section credits JustWatch and labels the US region. A series listing cannot guarantee one episode.
- Native playback uses the credited open film records in public/program.js. Preserve the creator and license links alongside the film. Pin the room to a single Big Buck Bunny cut. Alternate encodes with different runtimes remain available to solo viewers.
- Selected official uploads use the [YouTube IFrame API](https://developers.google.com/youtube/iframe_api_reference). Wait for player readiness. Embedding, location, ads and autoplay can limit sync. Other providers open their own sites.
- Before adding commercial streams, obtain distribution and group-viewing permissions by territory, define entitlement and expiry checks, and validate the licensed provider's player, captions, seeking and synchronization terms. Do not infer access from a title ID, a trailer, a search link or a metadata match.

## Playback health

Playback provider health is measured operationally, not authorization. The optional playback health store records failures and successful reports, applies a circuit-breaker cooldown, and server-orders approved embed sources. Health is not proof that a title is licensed or playable, and an origin response is not proof that a title will play. The client can fail over in place, but it remains heuristic outside VidLink; this branch has a verified public event contract only for VidLink. `PLAYBACK_HEALTH=off` restores static source ordering.
