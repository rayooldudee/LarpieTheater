# Larpie

**Development only.** Read [the current verification record](PHASE5-1-VERIFICATION.md) and [design decisions](DESIGN.md) before release. Run `node --test tests/*.test.mjs` with Node 24. For local Worker development, use `npx wrangler dev --local` with disposable storage and separate development credentials. Keep production resources disconnected.

A public movie and TV catalog with individual accounts and invite-link watch parties. The browser handles the player and voice. One Cloudflare Worker keeps account sessions, room playback state and the last 50 chat messages per room in SQLite-backed Durable Objects.

## Deployment reference for an approved release

For staging, see [STAGING.md](STAGING.md). A second hostname of the production Worker shares production storage and must never be used for staging.

1. Put the extracted contents in the root of a GitHub repo. In Cloudflare, open **Workers & Pages → Create application → GitHub**, then connect the repo. Use Worker name `larpietheater`, leave the build command blank, and use `npx wrangler deploy` as the deploy command. You can also deploy with Wrangler from a clone. The first deployment creates both storage bindings automatically.
2. Under the Worker's **Settings → Variables and Secrets**, add your TMDB API Read Access Token as `TMDB_READ_TOKEN` to enable title search. The latest feeds are available without it.
3. For voice on networks where direct connections fail, create a TURN key under Cloudflare Realtime. Set the key ID as `TURN_KEY_ID` and its API token as `TURN_API_TOKEN` in the Worker's runtime secrets. The Worker hands out short-lived relay credentials to signed-in users. Without TURN configured, voice attempts direct WebRTC connections.
4. Optional playback health: set `PLAYBACK_HEALTH` to `on` to enable measured provider ordering (leave it unset or set `off` to restore static ordering). Configure `PLAYBACK_ADMIN_TOKEN` as a secret for the candidate endpoint. Deployments using health require the `HEALTH` Durable Object and `REPORT_LIMIT` bindings included in Wrangler configuration.

Provider attribution templates enabled as reported-agreement PaaS guesses: VidSrc, BingeAPI, VidCore, and 2Embed. EmbedMaster is intentionally skipped. These records remain unplayed templates and are not independently verified; agreement and rights checks still apply.
4. Open the Worker URL and create an account. To verify the group flow, use two independent Chrome profiles, create a room in one, and join the invite in the other. Chat, select a title, start each embedded player once, then use **Play together** or **Sync to host**. Join voice in both profiles and check mute and deafen. Chrome must grant microphone access for speaking. You can join voice in listening mode if mic access is denied.

## Accounts and URLs

Keep the same Worker and Durable Object bindings when updating the app. To serve a second hostname, add it under the existing Worker's **Settings → Domains & Routes**. Both hostnames then reach the same accounts and rooms. Users sign in again on a different hostname because each site's session cookie is scoped to that hostname. An invite's room code can be entered on either hostname. If the Worker or its storage is deleted, a new deployment alone cannot restore the data. A GitHub Pages deployment has no account or room backend.

Password accounts use a username and a password. Open **Account security** from the site menu to change your password. The current browser gets a fresh session and other sessions are signed out. Social sign-in can provide a private email for account matching. Password recovery is not included. Rooms support up to eight connections and require both a signed-in account and a current invite. The room creator can reset the invite or remove an account. Removal also rotates the invite. Playback control passes to the next connected participant when the playback host leaves, while moderation stays with the room creator.

## Updating from the previous version

Deploy over the same Worker and keep both Durable Object bindings. Existing accounts keep their usernames and passwords, and the Worker upgrades their hashes when they next sign in. Create new rooms after this update because old rooms have no verified creator or revocable invite.

Room links place the invite in a URL fragment. Treat it like a password and only share it with the group. Logout revokes the session and closes its room connections. Room messages and periodic heartbeats revalidate sessions, with an additional server-side sweep for idle connections. TURN credentials are issued only to a signed-in session currently in that room and expire after one hour. Removing a user ends their room access, but a previously issued relay credential can stay valid until it expires.

## Catalog and playback

Home rotates through featured films and series from TMDB, with open films in a separate shelf. Recent Movies, TV Shows, and Episodes check addition feeds and fall back to TMDB. Anime is Japanese animation from the TMDB TV catalog. A title’s details show credits and US provider listings when available.

**Watch** opens native open films, selected official anime uploads, or configured provider embeds where available. Embedded video availability varies; iframe delivery does not establish playback. Title and series listings point to outside services. A provider may offer only some seasons or require a subscription. Room sync requires a supported, ready player on each device. Live TV and sports link to broadcasters.

Open films use browser-native playback. **Keyboard shortcuts** shows the keys available for that video. Caption, alternate audio, picture-in-picture and AirPlay controls appear when the browser and source support them. The film details and player link to the creator and the applicable license.

## Web app and offline files

Use **Install Larpie** from the site menu when your browser offers installation. The offline player is also available from the menu. It plays a file already saved on the device and keeps it local to that page. A service worker caches the offline page and its assets after an online visit. Catalog queries, account data and video streams are outside that cache.

## Profiles and libraries

Sign in and select your username to edit your profile picture, banner, display name, and bio. New accounts start private. Existing privacy settings are preserved. Use Edit profile to publish or make your profile private at any time. Use Edit profile to drag, fit, or zoom the picture and banner. The exact resume position, duration, viewing timestamps and follows stay private. Find people by username in Friends to send and accept requests. Follow a genre, franchise, actor, or director from the genre and title pages to see their work in Following. Continue Larping shows the season, episode, and progress bar once a supported player reports progress. The title menu can remove an item or mark it complete. Ratings show Disliked, Liked, or Loved.

The new profile tables initialize in the existing Accounts Durable Object when it starts. Update the existing Worker to keep the accounts and rooms you already have.

Open Watch party from the main navigation. The participant list shows avatars and mute or deafen status. Browse titles without leaving the room and reopen it from the same button. Menu → Replay intro with sound plays the opening animation and cue.

On managed ChromeOS, microphone policy and network rules can affect WebRTC or embedded video independently of the site. Text chat works when the room's WebSocket is reachable.

## Design references

- [Juxtopposed's Steam redesign](https://www.youtube.com/watch?v=cDY2p1CTkPo) informed the separation of discovery, viewing, and profile actions.
- [Spotify redesign](https://www.youtube.com/watch?v=suhEIUapSJQ) informed grouping the catalog into explicit movie, show, and episode tabs.
- [YouTube redesign](https://www.youtube.com/watch?v=OUM6XmhViN4) informed keeping chat beside the player, giving it a persistent composer, and using colored names for quick scanning.
- [Discord redesign](https://www.youtube.com/@juxtopposed) informed the separate member, voice, and conversation areas next to playback.
- [VLC redesign](https://www.youtube.com/watch?v=ERFeOgqk324) informed the compact row of playback and source controls. The layout stacks on narrow screens.

The current visual system is documented in [DESIGN.md](DESIGN.md).

## Anime and episode browsing

Open `/anime` for seasonal discovery, a latest-episode shelf, a TMDB episode calendar, daily and weekly rankings, genre browsing and an A–Z title index. The calendar covers TMDB's listed dates for a selection of popular series and uses UTC. The index uses TMDB search and filters matches by the selected initial.

Anime playback uses a dedicated source list. It embeds select uploads from Pokémon TV, Gundam Channel INTL, and the official Cardfight!! Vanguard channel. Select series link to official TMS playlists when available. Recent shows use verified provider links where available, including Crunchyroll for The Apothecary Diaries, Overgeared, and A Tale of the Secret Saint. Regional availability listings come from JustWatch via TMDB. Mapped anime can select SUB, DUB, HSUB or the movie/TV server list. Availability, subscriptions, and supported playback controls are managed by the provider.

Movies and TV have release windows, US streaming providers, studio search, multi-genre matching and media-specific filters. Series details include season art, a searchable episode list, dates, stills, and runtime where available. The player has theater mode, previous and next episodes, spoiler controls, and automatic advance when a supported source reports completion. Anime in-page progress uses the YouTube IFrame Player API. Intro skipping requires source-specific timing data, which the current providers do not supply.

Movie and TV details include trailers, still galleries, cast and voice credits, person biographies, and TMDB reviews where available. Open films have a download menu with the credited Blender Studio and Wikimedia Commons variants. Accounts can post, reply, vote, and delete their own posts in title discussions. Guest visitors can read discussions.

## Social sign-in setup

Register a web client with each provider, using the Worker origin you actually serve. Each configured client appears in the sign-in dialog and in the profile editor. Store the client IDs and secrets as Worker runtime variables and encrypted secrets. Never place secrets in the GitHub repository.

| Provider | Runtime settings | Callback path |
| --- | --- | --- |
| Google | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | `/api/oauth/google/callback` |
| Apple | `APPLE_CLIENT_ID`, `APPLE_CLIENT_SECRET` | `/api/oauth/apple/callback` |
| Microsoft | `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET` | `/api/oauth/microsoft/callback` |

Use your deployed origin, `https://larpietheater.alrybfj47.workers.dev`, followed by the callback path in the table. Each provider needs the full URL with no trailing slash.

1. **Google.** In Google Cloud, open Google Auth Platform and set up Branding and Audience. Choose External for personal Gmail accounts and add each test user if the app is in Testing. Under Clients, create a Web application and add the Google callback under Authorized redirect URIs. Copy the client ID and client secret.
2. **Microsoft.** In Microsoft Entra, create an App registration. Choose Accounts in any organizational directory and personal Microsoft accounts. Add a Web platform with the Microsoft callback. Copy the Application (client) ID, then create a client secret under Certificates & secrets and copy its **Value**.
3. **Apple.** In Apple Developer, enable Sign in with Apple on a primary App ID, associate a Services ID with that App ID, and register the deployed domain and Apple callback. Create a Sign in with Apple key. The Services ID is the client ID. The client secret is an ES256 JWT signed with the Apple private key. Use `kid` as the key ID, `iss` as the Team ID, `sub` as the Services ID, `aud` as `https://appleid.apple.com`, and current Unix timestamps for `iat` and `exp` with a validity of at most six months. Rotate the JWT before expiration. If Apple rejects your Worker domain, register a custom domain you control and use that origin for all callbacks you want to serve from it.
4. **Cloudflare.** Open Workers & Pages → larpietheater → Settings → Variables and Secrets. Add the ID variables as Text and the secret variables as Secret, then select Deploy. Keep secrets out of GitHub and chat. Open `/api/oauth/providers` on the same host to see which clients are configured. Test each button in the sign-in dialog to verify the provider accepts the redirect and credentials.

An existing username and password account can attach a provider through Edit profile after signing in. A matching verified Apple or Google-managed email can link social sign-ins to one account. Apple's Hide My Email returns a separate address. Microsoft sign-ins link by their identity or by the explicit link flow. Emails never appear on public profiles.

## Watch progress

Use the bookmark or title menu to save a title to Wants to Larp. A supported player moves it to Currently Larping as it plays. A movie moves to Larped on completion. For ended series, Larped requires completion of all regular episodes known to TMDB. Returning series can stay in Currently Larping between seasons. Progress is saved periodically and on pause, page exit and player close. External provider sites manage their own history.


## Embedded playback credits

Playback integration credits: Viduki, Vidy, VidFast, VidLink, VidRock, VidZee, XPass, Megaplay, TryEmbed, and NovusCloud. The repository owner reports permission to embed these services, conditional on attribution. No independent verification of the agreements or live playback is claimed. Providers remain responsible for serving content within their authorized scope. Existing open-film and official-upload credits are unchanged.
