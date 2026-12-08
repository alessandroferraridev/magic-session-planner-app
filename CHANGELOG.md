# Changelog

All notable changes to the Magic Session Planner app. Versions follow [Semantic Versioning](https://semver.org/) and are tagged `vX.Y.Z` on `main` (see the [Git workflow](https://github.com/alessandroferraridev/magic-session-planner-docs/blob/main/git-workflow.md)). The app version is `version` in `app.json`; the Android `versionCode` / iOS build number is the CI build number. App and API versions are independent.

## [Unreleased]

### Added

- Device E2E captures the card-art format picker for the user guide (`guide-07-format-picker`).
- Format tiles and the chosen-format banner show the artwork as a strip above the text instead of under a dark scrim: the art stays visible and the name, hint and credit (up to two lines each) sit on the card surface, readable on narrow phones.
- Native two-account E2E (roadmap step 5): Maestro flow `two-accounts.yaml` with request, approval, exact address and leaving; E2E builds choose the test account on the sign-in screen.
- Web E2E smoke (roadmap step 5b): Playwright and Chromium against the static export and the API E2E server, with two test accounts: sign-in and onboarding, venue, published game, nearby discovery with a mocked position, seat request and approval, exact address, a scoreboard game. New CI check "Web E2E smoke".
- Seat preferences and placement: optional table/team/role preference when requesting a seat, host placement when approving; the cached exact address is dropped when access ends.
- Blocking and account deletion (roadmap step 5): "Safety" on the game detail blocks the host or other players after explaining the effect, Profile → Blocked users with unblock, Profile → Delete account with a fresh Google proof (also on the web through the redirect), "Open in maps" for the exact place. English and Italian. Requires the API block and account deletion routes.
- Notifications (roadmap step 5): entry and foreground snapshot, in-app inbox with unread count, read on open and older pages, push notifications opt-in from Profile (Expo push, FCM on Android; the APK workflow adds the Firebase config from a secret), pushes are applied locally without extra requests and settle accepted commands, tapping one opens the game. Not on the web, where the inbox remains. Requires the API snapshot, inbox and push-device routes.
- Seat requests (roadmap step 5): request a seat, waiting/approved/not accepted status, withdraw or leave, exact address and table for approved players; host requests list with approve and reject; "My games" also lists the games you play in and your pending requests; accepted (202) commands show "In progress", "Check result" and, at the deadline, "Outcome unknown". English and Italian.
- Session games and scoreboard (roadmap step 5c): "Games" on the session detail for the host and approved players (summary, games, "New game"), new game with players, guests, sides or teams, starting life and commander damage, scoreboard tiles with life, poison and commander damage applied at once and saved in batches (UUIDv7 operation, retry without double counting, undo before saving, "Not saved yet" offline), "may have lost" hint, end with winner, placements, draw or void, reopen. English and Italian. Requires the API scoreboard routes.
- Web version (roadmap step 5b): Expo web export with a Content-Security-Policy limited to the API origin, `vercel.json` for the `msp-web-staging` project, Google sign-in by full-page redirect to `/auth/google`, browser storage, geolocation, date/time inputs and confirmations, centred layout, `Web export` CI job. Requires an API with `WEB_ALLOWED_ORIGINS` and the `web` platform.

### Changed

- Format picker with card art (roadmap step 6, design.md): search, family chips and a grid of tiles with curated Magic artwork, scrim, hint and artist credit; the chosen format shows as an art banner with the full credit; custom formats use a gradient tile. 57 artworks are bundled (WebP, about 3.1 MB) by `npm run format-art`; the app never contacts Scryfall or Wizards. Profile → About shows the Fan Content notice. English and Italian.
- Dark theme (roadmap step 6, design.md): night-sky indigo background, solid card surfaces with a light top edge, violet accents, the violet-to-blue gradient and a soft glow on the primary action only, violet fills for selected chips, language and checkboxes, a violet light behind the hero card, dark splash and light status bar. The app no longer follows the device light/dark setting. A unit test checks AA contrast of every token pair.
- "My hosted games" is now "My games", with the hosted games under "Hosting".
- Brawl is no longer offered: the API catalogue revision `2026-12-07.1` drops it; test fixtures use Historic instead.
- Versioned GitHub Releases now carry their signed APK (`msp-X.Y.Z.apk`), built from the tagged commit; manual runs can attach it to an existing release.

### Fixed

- Seat requests: "Approve" and "Reject" are stacked full width; side by side their labels broke mid-word on narrow phones.
- Bottom tab bar tall enough for the icon and its label, with the device bottom inset below it: labels were clipped on web and Android.

## [0.1.0] - 2026-12-03

First milestone release, covering roadmap steps 1-4. Distributed as the internal staging APK, against the staging API.

Requires API `v0.1.0` or later (`/v1`).

### Added

- Expo app with an API readiness screen, English and Italian, test suites, and API client types generated from the API's OpenAPI export (#5, #6).
- Signed APK distribution; sign-in provider wiring with Apple prepared and disabled (#7).
- Google sign-in on Android, onboarding, session management, and linking and unlinking of providers (#8, #9).
- Signed-in device E2E journeys with Maestro, which also produce the user-guide screenshots (#10).
- Hosting: venues with address lookup, a progressive format picker, drafts, publication, the host seat and city-only privacy (#12).
- Design system: tokens, UI primitives and icons (#13).
- Bottom tabs (Discover, My games, Host, Profile) and the Discover screen, which finds nearby games from one approximate position, with permission recovery, radius, paging and city-only cards (#14).
- UI/UX standards pass: four type sizes and two weights, the 4/8 grid, fixed bottom actions, native date and time pickers, a status timeline, the "Your game is live" state and the player's next games on Discover (#15).
- Discover filters: type of game, start window, level and language of play (#16).

### Fixed

- iOS E2E keychain in simulator builds, and resilient session restore (#11).
