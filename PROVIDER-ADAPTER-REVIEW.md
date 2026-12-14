# Provider adapter review

Draft only. Captured URL patterns from the supplied investigation have been encoded as 15 candidate configurations: eight movie/TV choices, five anime SUB/DUB choices, and two HSUB choices. Viduki's internal server labels remain internal; the unverified vidfast.pro alias is not included. Movie URL patterns other than the captured Viduki example are extrapolations and must be verified before approval.

The existing title/episode authorization requirement is retained. No live source has been approved or enabled, and no new CSP origins are enabled by default. Before adding an approval record to public/provider-sources.js, establish that the provider permits embedding and the relevant title/episode is licensed, verify the exact URL and mapping, and test in an isolated browser. An approval is per title or episode, provider, and audio mode; metadata IDs alone do not grant approval.

Existing native films and official YouTube uploads retain precedence. The UI offers manual source switching and existing iframe-error fallback when enabled. An iframe load is not proof of playback. No undocumented postMessage schema or resume support is assumed; automatic detection of a missing video inside an otherwise loaded cross-origin iframe requires a documented event or API. External player frames do not have popup, top-navigation or download permission. Provider compatibility with the sandbox has not been tested.

Tests use synthetic IDs only. No live playback, deployment, or redistribution authorization was verified.
