# Magic session planner app

React Native (Expo) app for discovering nearby Magic: The Gathering sessions, hosting games, and managing seat requests.

Start with the [shared development plan](../magic-session-planner-docs/README.md) and the [development roadmap](../magic-session-planner-docs/development-roadmap.md); clone `magic-session-planner-docs` alongside this repository so relative links resolve. Use feature branches from the protected default `dev` branch and pull requests, following the [Git workflow](../magic-session-planner-docs/git-workflow.md).

## Current state (roadmap step 1, first increment)

| Area              | Implemented                                                                                                                                                                                                                                                                                                                                                                                       |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Framework         | Expo SDK 58 (React Native 0.88, React 19.3), TypeScript strict, Expo Router, ESLint (`eslint-config-expo`), Prettier                                                                                                                                                                                                                                                                              |
| Sign-in providers | Google and Apple are prepared; **Apple is disabled**. The app shows `GET /v1/auth/providers` (what the API enables) intersected with what the build supports (`extra.buildAuthProviders`: Google, plus Apple only with `APP_APPLE_SIGN_IN=true`, which also adds the iOS Sign in with Apple capability and needs the paid Apple Developer Program). The status screen lists the effective methods |
| Variants          | `app.config.ts`: `APP_VARIANT=staging` (default) → `com.alessandroferraridev.magicsessionplanner.staging`, scheme `magicsessionplanner-staging`; `production` → base identifiers. Cleartext HTTP allowed only in staging builds (local/emulator test API)                                                                                                                                         |
| Server state      | TanStack Query with no polling, no automatic retry, no refetch on focus/reconnect                                                                                                                                                                                                                                                                                                                 |
| API access        | `src/api`: fetch client with 10 s timeout and typed errors (`configuration`, `network`, `timeout`, `http`, `invalid-response`); types generated from the API OpenAPI document into `src/api/generated/openapi.ts` (`npm run api:generate`), with runtime guards on responses                                                                                                                      |
| Localization      | i18next/react-i18next, English and Italian catalogs (`src/i18n/resources.ts`), device language detection with English fallback, explicit persisted language setting (expo-secure-store), locale-aware time formatting                                                                                                                                                                             |
| UI                | Design system in `src/theme/tokens.ts` and `src/components` (see [Design system](#design-system)): dark blue/violet tokens with AA contrast (checked by a unit test), shared controls with roles, states and 48 dp targets                                                                                                                                                                        |
| Screen            | `ApiStatusScreen` queries `GET /health/ready` once on entry and shows loading, connected / database-not-ready / pending-migration, or an error with an explicit retry; status is announced to screen readers                                                                                                                                                                                      |
| Tests             | Jest + jest-expo + React Native Testing Library 14 (unit and integration), Maestro installed-app smoke flow                                                                                                                                                                                                                                                                                       |
| CI                | GitHub Actions: standard Linux jobs, Android emulator E2E on Linux, iOS simulator E2E on macOS                                                                                                                                                                                                                                                                                                    |

Later sections describe sign-in (step 2), hosting (step 3), tab navigation and discovery (step 4).

## Prerequisites

- Node.js 24 LTS (`.nvmrc`) and npm 11+
- The API running locally (see the API README: `npm run db:up`, `npm run migration:run`, `npm run start:dev`)
- Android: Android Studio with SDK + an emulator (or a device with USB debugging), JDK 17
- iOS: macOS with Xcode and an iOS simulator (cannot run on Windows)
- E2E: [Maestro CLI](https://docs.maestro.dev) (needs Java 17+)

The app uses Expo development builds, not Expo Go (native sign-in and maps arrive later).

## Run locally

```bash
npm ci
cp .env.example .env    # optional: set EXPO_PUBLIC_API_BASE_URL
npm run android         # expo run:android (builds and installs a development build)
npm run ios             # expo run:ios (macOS only)
```

### API address per device

| Target                          | `EXPO_PUBLIC_API_BASE_URL`                                                                                        |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Android emulator                | unset (development default `http://10.0.2.2:3000`)                                                                |
| iOS simulator                   | unset (development default `http://localhost:3000`)                                                               |
| Physical device (same Wi-Fi)    | `http://<computer LAN IP>:3000`, e.g. `http://192.168.1.20:3000`; allow inbound TCP 3000 in the computer firewall |
| Staging API (Vercel, Frankfurt) | `https://msp-api-staging.vercel.app` (works from any network)                                                     |
| Release/test build              | always set explicitly; the screen shows a configuration error otherwise                                           |

`EXPO_PUBLIC_*` values are embedded in the bundle at build time: never put secrets there. Restart Metro after changing `.env`.

## Commands

| Command                                       | Purpose                                                                                                                                                                                                                                                                |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run lint` / `format:check` / `typecheck` | Static checks                                                                                                                                                                                                                                                          |
| `npm run api:generate`                        | Regenerates `src/api/generated/openapi.ts` from `OPENAPI_SOURCE` (default `../magic-session-planner-api/openapi/openapi.json`, produced there by `npm run openapi:export`; a URL such as `https://msp-api-staging.vercel.app/docs-json` also works). Commit the result |
| `npm run build:web`                           | Exports the web app to `dist/` with its Content-Security-Policy (needs `EXPO_PUBLIC_API_BASE_URL`)                                                                                                                                                                     |
| `npm run build:validate`                      | Exports the Android and iOS JavaScript bundles (no native SDK needed)                                                                                                                                                                                                  |
| `npm run format-art`                          | Rebuilds the bundled format artwork from `scripts/format-art/curation.json` (Scryfall, build time only)                                                                                                                                                                |
| `npm run test:unit`                           | `test/unit`: env resolution, HTTP client, readiness parsing, i18n catalogs/language selection, shared controls, query defaults                                                                                                                                         |
| `npm run test:integration`                    | `test/integration`: status screen with providers, query cache, i18n and a controlled `fetch` (loading, success, DB down, pending migrations, errors, explicit retry, no polling, language switch)                                                                      |
| `npm run test:coverage`                       | Unit + integration with the 80/75 gates                                                                                                                                                                                                                                |
| `npm run test:e2e:android`                    | Maestro flows in `.maestro` on the running Android emulator/device                                                                                                                                                                                                     |
| `npm run test:e2e:ios`                        | Maestro flows in `.maestro` on the booted iOS simulator                                                                                                                                                                                                                |

## Sign-in and sessions (roadmap step 2)

- **Google on Android** uses a local Expo module, `modules/google-credential-sign-in` (Kotlin, Android Credential Manager `androidx.credentials` 1.6.0 + `googleid` 1.1.1, the newest release readable by the Kotlin 2.2 toolchain of Expo SDK 58). It requests "Sign in with Google" with the API's transaction nonce and returns only the ID token. The free `@react-native-google-signin/google-signin` was not used: it relies on Google's deprecated legacy Android SDK without nonce support, and its Credential Manager version is paid. iOS reports `ERR_UNSUPPORTED_PLATFORM` until iOS distribution exists.
- **Flow** (`src/auth/auth-client.ts`): `POST /v1/auth/google/start` with the installation ID and an S256 code challenge → Credential Manager with the returned nonce → `POST /v1/auth/google/exchange` with the verifier and ID token → application tokens.
- **Apple (prepared, disabled)**: `src/auth/apple-sign-in.ts`. On iOS `expo-apple-authentication` (no scopes, transaction nonce) returns the ID token and the authorization code for `POST /v1/auth/apple/exchange`. On Android the start response carries Apple's authorization URL: `expo-web-browser` opens it in the system browser, the API callback returns to `extra.appleReturnUrl` (`<scheme>://auth/apple`, must equal the API's `APPLE_APP_RETURN_URL`) with only a one-time 60-second code, redeemed by `POST /v1/auth/complete` with the app-held verifier. The route `src/app/auth/apple.tsx` only redirects home. Builds without `APP_APPLE_SIGN_IN=true` use an adapter that reports Apple unavailable, and the button appears only when both the API and the build enable Apple.
- **Linking/unlinking** (settings, shown only when a second provider is enabled): `POST /v1/me/identities/{provider}/start` → fresh proofs bound to that nonce (link: current and new provider; unlink: the remaining one; Apple on Android via the browser code) → `POST …/link` or `DELETE /v1/me/identities/{provider}`. Unlinking asks for confirmation, explains that every device is signed out, and signs this device out afterwards. With one method the screen explains that losing it cannot be recovered in the app. While Apple is disabled none of this is offered.
  refresh token and installation ID in `expo-secure-store`; the access token only in memory. Refreshes are serialized (a consumed refresh token is never presented twice); an authorized call that gets `401` refreshes and retries once; a rejected refresh signs out. Logout and "sign out everywhere" always clear local state.
- **Screens**: sign-in (Google; Apple only when enabled; provider recovery guidance), onboarding (public display name, 18+ declaration, policy acknowledgement of the API's current version), home, settings (language, sign-in methods with link/unlink when available, signed-in devices with per-device sign-out, sign out / sign out everywhere). Server status stays reachable from sign-in and home.
- **Tests**: unit tests for the client (refresh serialization, retry rules, logout), device secrets (S256), error mapping and the API client; integration tests drive sign-in → onboarding → home and settings with controlled HTTP; the Maestro flow checks the signed-out start (Google only) and server status. Real Google consent cannot run in CI: verify it manually on the staging APK.
- **Config**: `extra.googleWebClientId` (public) from `GOOGLE_WEB_CLIENT_ID` or the provisioned default.

## Design system

- **Tokens** (`src/theme/tokens.ts`): the dark-only "night sky" theme from the [visual design](../magic-session-planner-docs/design.md): an indigo canvas (`#0B0A1A`), solid card surfaces with a thin light border and a brighter top edge, violet text accents (`primary`), the solid violet fill (`primarySolid`) for selected chips and checkboxes, and the violet-to-blue gradient (`gradientFill`) with a soft glow (`glow`) on the primary action only. The hero card has a soft violet light behind it. The app, splash and system UI use the dark background and light status bar icons; spacing on the 4/8-point grid (4, 8, 16, 24, 32, 48; a section heading opens a new group with twice the item gap), radii (16 fields, 24 cards, pills), a type scale of four sizes (28, 20, 16, 13) and two weights (400, 700) on the system font, and a platform shadow helper (`elevation`). Every text/background pair meets WCAG AA (4.5:1) and component boundaries such as input, chip and checkbox borders reach 3:1; `test/unit/theme-contrast.test.ts` checks every pair.
- **Primitives** (`src/components/ui.tsx`): `Screen` (safe area, scroll, optional back button, optional fixed `footer` action bar in the thumb zone; the screen testID stays on the ScrollView for Maestro), `ScreenTitle`, `SectionTitle`, `Card` (surface, primary, hero), `ListRow` (icon tile, title, subtitle, chevron; navigates with `href`), `Badge` (status by text and color), `SeatMeter` (seat dots plus the seats text, which alone carries the meaning; dots are hidden from screen readers), `StatusTimeline` (done, current and next steps with one accessible summary; the current label carries the testID), `InfoRow`, `Notice` (errors announced as alerts), `EmptyState`, `Loading`.
- **Controls**: `Button` (primary, secondary, ghost, danger; optional icon; pressed and busy feedback), `TextField` (focus and error borders), `Checkbox`, `Choice` pill chips (optionally `segmented`: equal widths on one row) and `Stepper`, and `DateTimeField` (native date and time selection through `@react-native-community/datetimepicker`: the Android system dialog, the iOS inline picker with "Done"; values stay wall-clock strings and the venue timezone is applied on creation), all with explicit accessible names.
- **Icons**: `@expo/vector-icons` (Material Community Icons, with `expo-font` and `expo-asset`); icons are decorative and never the only carrier of meaning.
- Press feedback uses `Pressable` styles; the one celebration (publishing a game) uses the built-in `Animated` spring, so no animation library or worklet setup is needed.
- **UI/UX rules** (roadmap step 4, from the `mobile-app-ui-design` and `react-native-design` guidelines): each screen's main action sits in the fixed bottom bar (Discover search, Host "Create draft" with the live seats summary, the draft's "Publish", "Save venue" once an address is chosen, onboarding "Continue"); no screen starts blank (Discover lists the player's next published games before any search); success has a visible moment ("Your game is live" after publishing); status is a timeline (Draft → Published → Played, or Cancelled) instead of a lone label; dates and times are picked, not typed; touch targets are at least 48 dp.

## Navigation and discovery (roadmap step 4)

- **Tabs** (`src/app/(tabs)`): Discover (`/discover`, the signed-in start screen), My games (`/hosted`), Host (`/host`) and Profile (`/settings`: My venues, language, sign-in methods, devices, sign out, server status). The tab group keeps the existing URLs. Venues, game detail and server status stay in the root stack above the tabs with a back action. Signed-out or unfinished profiles are sent back to `/` (sign-in or onboarding).
- **Discover** (`src/features/discovery`): the position is requested only when the player taps "Find games near me", with an explanation first; `expo-location` asks for foreground, approximate location (Android declares only `ACCESS_COARSE_LOCATION`; fine and background location are blocked; iOS has only the when-in-use text). One fix (15 s timeout) is sent in the body of `POST /v1/discovery/search` and kept in memory for paging; it is never stored. A refused permission shows the recovery (open the system settings, try again); a missing fix asks to retry; other tabs keep working.
- **Filters** (collapsed under "Filters", with the number of active ones): type of game (catalogue families: constructed, Commander, limited, cube, multiplayer), start window (7, 30 or 90 days; 30 is the API default), level (learning, casual, tuned, competitive) and language of play. Only chosen filters are sent (`families`, `playIntents`, `playLanguages`, `startsBefore`); "Clear filters" restores the defaults, and an empty filtered search says so.
- **Results**: radius 10/25/50/100 km, city-only cards (format and bracket, date and time in the game timezone, city, host, seats) sorted by the API, "Show more games" for the next page, an explicit "Search again here" (no polling), and an empty state that suggests hosting. A card opens the game detail, where visitors see the city only.
- **Tests**: unit tests for the location module (permission, timeout); integration tests for the explicit request, body-only position, radius, filters (only chosen ones sent, count, clear), pages, refused permission with settings and retry, missing fix, empty state in Italian and API errors.

## Hosting a game (roadmap step 3)

- **Venues** (`/venues`): address lookup through the API (`POST /v1/locations/search`, body only), pick a result, name it and choose public place or private home. The exact address stays owner-only; others see the city.
- **Host a game** (`/host`): venue, title, optional description, language of play, date and start time from the native pickers (venue local time) and duration (1-24 h), total players (1-16, the host included when playing), "I play too" (default on); the fixed bottom bar shows the live "open seats after creation" summary and "Create draft".
- **Format picker** (`src/features/hosting/format-setup.ts`): searches the catalogue from `GET /v1/formats` and asks only what the chosen profile needs (bracket, deck supply and proxies, packs per player, devices, required text such as cube name or rules source). It derives the game plan (single game, pods, duel rotation, team match) from the profile layout and the number of players and builds the typed `formatSelection`; the API remains authoritative. Profiles that need a base format or modifiers are not offered yet (10 of 62); every offered profile was checked against the API validator for 1-8 players.
- **Card-art tiles** (`src/features/hosting/FormatPicker.tsx`, roadmap step 6, [visual design](../magic-session-planner-docs/design.md#format-picker-with-card-art)): a search field, then family chips (Popular, Constructed, Commander, Limited, Cube, Multiplayer, Community, Digital, Custom) and a two-column grid of tiles (one column at large text sizes). Each tile shows the format's curated Magic artwork under a dark scrim, the name, a hint (deck size and table shape) and "Art: <artist>"; it is one radio named by format and hint, the art is hidden from screen readers. Tapping a tile selects it; a banner with the art, the format and the full credit (artist, card, set) replaces the grid. Custom formats use the violet/blue gradient tile. Profile → About shows the Wizards Fan Content notice and the art credits.
- **Format art** (`scripts/format-art`): `curation.json` picks one card printing per catalogue format; `npm run format-art [codes…]` asks Scryfall once per card (descriptive User-Agent, 250 ms between requests), saves the `art_crop` resized to 600 × 440 WebP in `assets/format-art/` (57 images, about 3.1 MB), records the credits in `credits.json` and writes `src/features/hosting/format-art.generated.ts`. It also prints the worst scrim contrast over the lightest pixel of each tile's text area (currently 13.2:1 for the name and 9.1:1 for hint and credit). The app makes no request to Scryfall or Wizards. Commit the images and generated files.
- **Creation** sends a UUIDv7 `Idempotency-Key` kept for retries of the same input, so a lost response never creates a second draft.
- **Game detail** (`/sessions/[id]`): status timeline, open seats (capacity − confirmed players), schedule in the venue timezone, city, format and bracket, tables; for the host: "I will (not) play" (`PATCH` with `expectedVersion`; a conflict reloads), publish (fixed bottom bar, then "Your game is live"), show the exact address (`GET …/location`), cancel. Visitors see the city only.
- **My games** (`/hosted`, tab "My games"): hosted games, then the games you play in and your requests waiting for approval; "Host a game" is the Host tab and "My venues" is in the Profile tab.
- **Tests**: unit tests for the format setup (plans, selections, search), the hosting client and helpers; integration tests for venue creation, draft creation (stable key on retry), host seat toggle, publication, address, cancellation, conflicts and lists. Hosting code has a 90% branch gate.

## Seat requests (roadmap step 5)

Rules: [product-scope.md](https://github.com/alessandroferraridev/magic-session-planner-docs/blob/dev/product-scope.md) and [delivery-and-recovery.md](https://github.com/alessandroferraridev/magic-session-planner-docs/blob/dev/delivery-and-recovery.md). Code in `src/features/participation`, client in `src/api/hosting-api.ts`.

- **Player** (game detail, "Your seat"): "Request a seat" (`POST …/requests` with `expectedVersion` and a UUIDv7 `Idempotency-Key`, reused only while the outcome is unknown after a network failure), waiting / approved / not accepted status, "Withdraw request" or "Leave the game" (`DELETE …/participation`). Approved players see the exact address and the table. When the game has several tables, teams or roles, the player can add an optional preference (`preferredGroupIndex`, `preferredTeamIndex`, `preferredRole`); a new preference is a new command (new key).
- **Host** (game detail): pending requests with "Place at" (table, team, role; defaults to the player's preference, sent as `assignment` only when chosen), "Approve" and "Reject" (`PATCH …/requests/:id`, `expectedVersion`, own key per decision), approved players with their table; approval is disabled when the game is full.
- **Accepted commands (HTTP 202)**: "In progress" with "Check result" (`GET /me/operations/:id`, only on tap). At the returned deadline a local timer changes the label to "Outcome unknown" without any request; a seat is never shown as confirmed before the result.
- **Tests**: `test/integration/participation-flow.test.tsx` (request, withdraw, key reuse, 202, deadline, expiry, approved player, host decisions, lists).

## Notifications, snapshot and push (roadmap step 5)

Rules: [delivery-and-recovery.md](https://github.com/alessandroferraridev/magic-session-planner-docs/blob/dev/delivery-and-recovery.md). Code in `src/notifications` and `src/features/inbox`, client in `src/api/sync-api.ts`.

- **Snapshot** (`GET /v1/me/snapshot`): loaded when the signed-in tabs open and when the app returns to the foreground, never on a timer. It fills "My games" (hosted, requested, confirmed) and settles accepted commands whose outcome is already known.
- **Inbox** (`/inbox`, from "My games"; unread count on the My games tab): the snapshot's newest entries, "Show older" (`GET /v1/me/notifications?before=`), opening an entry marks it read (`PATCH`) and opens the game, "Refresh".
- **Push** (Profile → Notifications): off until the user turns it on; then the system permission is asked and the Expo push token is registered for this installation (`PUT /v1/me/push-devices/:installationId`, `enabled` true or false). Granted registrations are refreshed on start. Received pushes are applied locally without any request (no per-push fetch): the versioned session projection updates the game and the lists, the entry is added to the inbox, older or repeated events (revision at or below the snapshot watermark) are ignored, and what a payload cannot carry is marked stale and reloads on the next explicit navigation; cancellations and ended seats drop the cached address; `operation.completed` settles an "In progress" command without a request; tapping a notification opens the game. Not available on the web (`push-device.web.ts`), where the inbox works the same way.
- **Build config**: `extra.eas.projectId` (Expo project, public) in `app.config.ts`; `GOOGLE_SERVICES_FILE` points to the Firebase config, which the APK workflow writes from the `GOOGLE_SERVICES_JSON_STAGING` secret (the file is never committed). Builds without it work but cannot receive push (E2E builds).
- **Tests**: `test/integration/inbox-flow.test.tsx` (inbox, read, older pages, push on/off/denied, snapshot, push events, command settled by push).

## Blocking, account deletion and the exact place (roadmap step 5)

Rules: [product-scope.md](https://github.com/alessandroferraridev/magic-session-planner-docs/blob/dev/product-scope.md) ("Blocking", account deletion). Code in `src/features/safety`, clients in `src/api/blocks-api.ts` and `src/auth`.

- **Block** (game detail, "Safety", for published games): the host, and for the host and approved players the other approved players; never the viewer. The confirmation explains the effect for the case (host blocks a player, player blocks the host, two players). `PUT /v1/me/blocks/:userId`; after blocking the host the app leaves the game, which is now hidden.
- **Blocked users** (Profile → Blocked users, `/blocks`): newest first, "Show older", "Unblock" with confirmation (`DELETE`); seats and addresses are not restored.
- **Delete account** (bottom of Profile): explains the effects, then proves a linked provider (`POST /v1/me/deletion/:provider/start`, fresh Google proof bound to the nonce) and calls `DELETE /v1/me`; access ends at once and the app returns to sign-in. On the web the Google proof is a full-page redirect: the pending proof carries `purpose: 'delete'` and `/auth/google` finishes the deletion.
- **Exact place**: the host and approved players see the address and "Open in maps" (Google Maps URL with the coordinates, opened in the maps app or browser; no map key, nothing stored).
- **Tests**: `test/integration/safety-flow.test.tsx`, deletion cases in `test/unit/auth-client.test.ts`, `test/unit/web-target.test.tsx` and `test/integration/google-redirect-screen.test.tsx`.

## Session games and scoreboard (roadmap step 5c)

Rules: [scoreboard.md](https://github.com/alessandroferraridev/magic-session-planner-docs/blob/dev/scoreboard.md). Code in `src/features/scoreboard`, client in `src/api/scoreboard-api.ts`, routes `/sessions/[id]/games/new` and `/sessions/[id]/games/[gameId]`.

- `score-batch.ts` merges taps into net deltas (at most 20 per request) and mirrors the server ranges; `adjustment-queue.ts` shows changes at once, sends them after 600 ms, keeps a failed batch with its operation ID for "Retry", lets unsent steps be undone and sends what is left when the screen closes (memory only).
- Commander damage is sent together with the matching life loss, as one undoable step.
- No polling: other devices see the score on open or "Refresh".

## Web version (roadmap step 5b)

The same Expo project runs in the browser ([web target](https://github.com/alessandroferraridev/magic-session-planner-docs/blob/dev/web.md)). `npm run start:web` serves it on http://localhost:8081 against the local API (whose `WEB_ALLOWED_ORIGINS` defaults to that origin); `EXPO_PUBLIC_API_BASE_URL=<api> npm run build:web` exports the single-page app to `dist/` and adds a Content-Security-Policy limited to that API origin (`scripts/web-csp.mjs`).

- Platform files: `*.web.ts(x)` next to the native ones — device storage (`localStorage`), Google sign-in (full-page redirect to Google with the API transaction nonce, returning to `/auth/google`), browser geolocation, native date/time inputs and browser confirmations. No push on the web.
- Hosting: Vercel project `msp-web-staging` builds `dev` with `vercel.json` (SPA rewrite, security headers, deployments from `main` disabled). Set `EXPO_PUBLIC_API_BASE_URL` there.
- **Web E2E** (`.github/workflows/e2e-web.yml`, check "Web E2E smoke"): Playwright with Chromium against the E2E export (`APP_E2E_AUTH=true`, API `http://localhost:3000`) served by `scripts/serve-web.mjs` on `http://localhost:4173`, and the API E2E server (`WEB_ALLOWED_ORIGINS=http://localhost:4173`). `test/web-e2e/smoke.spec.ts` signs in two fresh test accounts (the page sets `msp:e2e-subject` in localStorage; E2E builds only), creates a venue and publishes a game, finds it nearby with a mocked browser position, requests a seat, approves it, shows the exact address to the approved player and starts a scoreboard game. Locally: start the API with `npm run e2e:server` (APP_ENV=test, WEB_ALLOWED_ORIGINS above), then `APP_E2E_AUTH=true EXPO_PUBLIC_API_BASE_URL=http://localhost:3000 npm run build:web` (add `--clear` to `expo export` if a previous build was not an E2E build) and `npx playwright test`.
- Google Cloud Console, Web client: add the web origin to _Authorized JavaScript origins_ and `<origin>/auth/google` to _Authorized redirect URIs_ (also `http://localhost:8081` for local runs).

## Internal Android distribution (APK)

The app is not published on any store for now. Every push to `dev` runs **Android APK** (`.github/workflows/android-apk.yml`): a staging release APK pointing at `https://msp-api-staging.vercel.app`, `versionCode` = workflow run number, signed with the project release key and published as the only asset of the rolling pre-release **[staging-latest](https://github.com/alessandroferraridev/magic-session-planner-app/releases/tag/staging-latest)**. The job fails if the APK is not signed with the expected certificate.

Versioned releases get their own APK: publishing a GitHub Release `vX.Y.Z` runs the same job on the tagged commit and attaches `msp-X.Y.Z.apk` to that release (still against the staging API until the pilot enables production). To attach or rebuild it for an existing release, run **Android APK** manually from `dev` with the `tag` input (for example `v0.1.0`).

Testers: download the APK on the phone, allow installs from that source, install. Updates install over the previous build because the signing key stays the same.

| Release signing certificate         | Value                                                                                             |
| ----------------------------------- | ------------------------------------------------------------------------------------------------- |
| SHA-1 (Google OAuth Android client) | `6E:BF:A1:AF:A5:16:AB:FC:9B:7C:E4:BE:9B:D2:9A:4C:A4:77:03:18`                                     |
| SHA-256                             | `02:8D:45:3B:A9:78:70:A1:9B:E1:29:B6:83:61:60:FA:69:F0:25:41:3E:C3:58:EE:9A:9E:E5:CC:27:36:8C:9E` |
| Package                             | `com.alessandroferraridev.magicsessionplanner.staging`                                            |

The keystore and its password are held by the maintainer outside the repositories (back them up in a password manager) and exist in CI only as the `android-release` environment secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`. The config plugin `plugins/with-release-signing.js` reads them from environment variables at build time; without them, release builds keep the template's debug signing (local and E2E builds). Losing the key means testers must uninstall before installing builds signed with a new key.

## Device E2E (Maestro)

Flows run against the real API and database, not mocks:

- `.maestro/api-status.yaml` (tag `smoke`): signed-out start, real readiness result, explicit re-check, language switch.
- `.maestro/signed-in.yaml` (tag `signed-in`): first sign-in → onboarding → Discover tab → Profile tab (methods, this device) → sign out → returning sign-in resolves the same profile. It needs an **E2E build** (`APP_E2E_AUTH=true`, staging only; `app.config.ts` refuses it for production) and the API **E2E server** (`npm run e2e:server` in the API repository): the build replaces only the Google account picker with `src/auth/e2e-google-sign-in.ts`, which asks that server for an ID token bound to the transaction nonce; transaction, exchange, sessions and profile calls are the real ones. E2E builds are never distributed. Real Google consent stays a manual check on the staging APK.
- `.maestro/host-session.yaml` (tags `signed-in`, `hosting`): saves a venue through the E2E server's fixture geocoder, captures the card-art picker (`guide-07-format-picker`), creates a four-player Commander draft where the host plays (3 open seats), frees and retakes the host seat (4, then 3), publishes it and reads the exact address. `.maestro/config.yaml` fixes the order (all flows share the E2E server's test account, so onboarding runs first); the hosting flow also completes onboarding itself when run alone.
- `.maestro/discover.yaml` (tags `signed-in`, `discovery`): refuses the location permission (recovery card and settings shortcut), then allows it with the emulator at Milan and finds the game published by the hosting flow, city only, and opens its detail without the address.
- `.maestro/two-accounts.yaml` (tags `signed-in`, `participation`): a second test account (typed in the E2E-only `e2e-subject` field on the sign-in screen, `src/auth/E2eSubjectField.tsx`; empty means the default account) finds the hosted game, requests a seat and signs out; the host signs in and approves it; the player sees the seat and the exact address, then leaves the game. Screenshots `guide-13`…`guide-15` feed the user guide.
- Screenshots named `guide-*` are published by the Android CI job as the `guide-screenshots` artifact (30 days) and used for the user guide in the docs repository.

Android (Linux, macOS or Windows):

1. Start the database and the API E2E server (`npm run build && npm run migration:run && APP_ENV=test npm run e2e:server` in the API repository).
2. Build and install a release-mode staging E2E app that embeds the API address:
   ```bash
   APP_E2E_AUTH=true EXPO_PUBLIC_API_BASE_URL=http://10.0.2.2:3000 npx expo prebuild --platform android
   cd android && ./gradlew assembleRelease && adb install -r app/build/outputs/apk/release/app-release.apk
   ```
3. `npm run test:e2e:android`

iOS (macOS only):

1. Start the database and the API E2E server.
2. `APP_E2E_AUTH=true EXPO_PUBLIC_API_BASE_URL=http://localhost:3000 npx expo prebuild --platform ios`, build the `Release` configuration for `iphonesimulator` with `xcodebuild` (see `.github/workflows/e2e-ios.yml`), boot a simulator and `xcrun simctl install booted <App>.app`.
3. `npm run test:e2e:ios` (all flows; the E2E build replaces Google sign-in, which is not available on iOS yet). Build with `APP_E2E_AUTH=true` and sign ad-hoc as the workflow does: nested frameworks first, then the app with an `application-identifier`/`keychain-access-groups` entitlement (DER), because unsigned simulator apps cannot use the keychain. A single `codesign --deep` with entitlements is refused at launch on iOS 26 ("Codesigning issue"); the workflow launches the app once before Maestro and falls back to a plain ad-hoc signature if needed.

## CI

| Workflow / check                                         | Runner                                     | Content                                                                                                                                                                                                                                                                                                                                        |
| -------------------------------------------------------- | ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Android APK / `Build signed staging APK`                 | ubuntu-latest                              | On push to `dev`: signed staging APK published on the `staging-latest` pre-release; on a published `vX.Y.Z` release (or manual run with `tag`): `msp-X.Y.Z.apk` attached to that release                                                                                                                                                       |
| CI / `Lint, typecheck, bundle`                           | ubuntu-latest                              | `expo install --check`, Prettier, ESLint, `tsc`, Android+iOS bundle export                                                                                                                                                                                                                                                                     |
| CI / `Web export`                                        | ubuntu-latest                              | Web export with the staging API origin and CSP check                                                                                                                                                                                                                                                                                           |
| CI / `Unit tests`, `Integration tests`, `Coverage gates` | ubuntu-latest                              | Jest suites                                                                                                                                                                                                                                                                                                                                    |
| E2E Android / `Android E2E smoke`                        | ubuntu-latest (KVM emulator, API level 34) | Checks out the API (`dev` by default), runs it with PostGIS 18, fails if the committed generated client differs from that API's OpenAPI export, builds a release APK, runs Maestro; records app and API revisions in the job summary                                                                                                           |
| E2E iOS / `iOS E2E smoke`                                | macos-26-intel (Xcode 26)                  | Same with Homebrew PostGIS and the iOS simulator. About an hour, so it does not run on pull requests and is not required: it runs on `dev` when native configuration or dependencies change (`app.json`, `app.config.ts`, `package*.json`, `modules/`, `plugins/`) and on demand (`gh workflow run e2e-ios.yml --ref <branch> -f api_ref=dev`) |

Only standard runners and included artifact storage are used (diagnostics kept 3 days, only on failure).

## Not yet done for step 1

- Google OAuth clients (Web + Android with the SHA-1 above), FCM and Geoapify keys (provisioning). Apple registrations, APNs and store publication are deferred until the Apple Developer Program and store accounts are funded.
- Required status checks in the GitHub rulesets once the jobs above pass on `dev`.
