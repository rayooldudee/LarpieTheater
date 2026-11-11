# LarpieTheater

A public movie and TV catalog with individual accounts and invite-link watch parties. The browser handles the player and voice. One Cloudflare Worker keeps account sessions, room playback state and the last 50 chat messages per room in SQLite-backed Durable Objects.

## Deploy once

1. Put the extracted contents in the root of a GitHub repo. In Cloudflare, open **Workers & Pages → Create application → GitHub**, then connect the repo. Use Worker name `larpietheater`, leave the build command blank, and use `npx wrangler deploy` as the deploy command. You can also deploy with Wrangler from a clone. The first deployment creates both storage bindings automatically.
2. Under the Worker's **Settings → Variables and Secrets**, add your TMDB API Read Access Token as `TMDB_READ_TOKEN` to enable title search. The latest feeds are available without it.
3. For voice on networks where direct connections fail, create a TURN key under Cloudflare Realtime. Set the key ID as `TURN_KEY_ID` and its API token as `TURN_API_TOKEN` in the Worker's runtime secrets. The Worker hands out short-lived relay credentials to signed-in users. Without TURN configured, voice attempts direct WebRTC connections.
4. Open the Worker URL and create an account. To verify the group flow, use two independent Chrome profiles, create a room in one, and join the invite in the other. Chat, select a title, start each embedded player once, then use **Play together** or **Sync to host**. Join voice in both profiles and check mute and deafen. Chrome must grant microphone access for speaking. You can join voice in listening mode if mic access is denied.

## Accounts and URLs

Keep the same Worker and Durable Object bindings when updating the app. To serve a second hostname, add it under the existing Worker's **Settings → Domains & Routes**. Both hostnames then reach the same accounts and rooms. Users sign in again on a different hostname because each site's session cookie is scoped to that hostname. An invite's room code can be entered on either hostname. If the Worker or its storage is deleted, a new deployment alone cannot restore the data. A GitHub Pages deployment has no account or room backend.

Accounts use a username and a password. No email is collected and password recovery is not included. Rooms support up to eight connections and require both a signed-in account and a current invite. The room creator can reset the invite or remove an account. Removal also rotates the invite. Playback control passes to the next connected participant when the playback host leaves, while moderation stays with the room creator.

## Updating from the previous version

Deploy over the same Worker and keep both Durable Object bindings. Existing accounts keep their usernames and passwords, and the Worker upgrades their hashes when they next sign in. Create new rooms after this update because old rooms have no verified creator or revocable invite.

Room links place the invite in a URL fragment. Treat it like a password and only share it with the group. Logout revokes the session and closes its room connections. Room messages and periodic heartbeats revalidate sessions, with an additional server-side sweep for idle connections. TURN credentials are issued only to a signed-in session currently in that room and expire after one hour. Removing a user ends their room access, but a previously issued relay credential can stay valid until it expires.

## Catalog and playback

Latest Movies, TV Shows, and Episodes are loaded from VidSrc's addition feeds when you open the shelf. The first page also checks for new additions every five minutes while the catalog is visible and you are outside a room. Feed requests fall back to VidSrc's listed mirror domains. TMDB search is separate, so a title in search may not yet be available for playback. The primary VidSrc player and its two mirrors use the same provider and support Watch Together controls. VidLink is a separate player option for titles with a TMDB ID and plays independently. Different providers can carry different versions or offer different episode availability.

On managed ChromeOS, microphone policy and network rules can affect WebRTC or embedded video independently of the site. Text chat works when the room's WebSocket is reachable.

## Design references

- [Juxtopposed's Steam redesign](https://www.youtube.com/watch?v=cDY2p1CTkPo) informed the separation of discovery, viewing, and profile actions.
- [Spotify redesign](https://www.youtube.com/watch?v=suhEIUapSJQ) informed grouping the catalog into explicit movie, show, and episode tabs.
- [YouTube redesign](https://www.youtube.com/watch?v=OUM6XmhViN4) informed keeping chat beside the player, giving it a persistent composer, and using colored names for quick scanning.
- [VLC redesign](https://www.youtube.com/watch?v=ERFeOgqk324) informed the compact row of playback and source controls. The layout stacks on narrow screens.
