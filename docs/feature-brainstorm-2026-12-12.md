# Backend & Cross-Stack Feature Brainstorm (Backend ↔ Nürnbergspots-Flutter)

**Date:** 2026-12-12  
**Baseline:** NestJS 12.6 / TypeScript 6 / Node 26 / Firebase Admin 14.6 (`backend/`) ↔ Flutter 3.47.8 / Riverpod 3–4 / GoRouter 18 / Freezed 3–4 (`../app/`)  
**Related Backlogs:**
- Backend-only backlog (2026-12-07): [`.scratch/feature-backlog/ideas.md`](../.scratch/feature-backlog/ideas.md)
- Flutter-side backlog (2026-12-07): `../app/docs/feature-brainstorm-2026-12-07.md` (already shipped: `PD-033` Offline City Pass, `ADR-0005` Map & Image Disk Cache, `ADR-0006` Local Event Reminders, plus `feat/flutter-polish` Isolate JSON decoding & Riverpod 3 retry/branch-pause)
- Ready specs & research: [`docs/personalization-backend-concept.md`](personalization-backend-concept.md), `../app/docs/vgn-oepnv-integration-research-2026-12-12.md`

**Purpose:** Working cross-stack backlog designed to pick one initiative at a time and feed it directly into interactive scoping/grilling (`/grill-me` / `grilling`), then graduate approved specs into `.scratch/<feature-slug>/spec.md` and ADRs.

---

## Quick Triage Overview

| Status | Initiative | Category | Effort | Cross-Stack Scope | Impact |
|---|---|---|---|---|---|
| [ ] | Wire `GET /bootstrap` into Flutter + fold `featureFlags` & cache invalidation | Obvious / Half-Wired | S | Backend + Flutter | High |
| [ ] | Apple Wallet (Flutter integration + Partner Geofences + Live Updates) & Google Wallet | Obvious / Half-Wired | M–L | Backend + Flutter | High |
| [ ] | Server-Driven Personalization Phase 2 (`forYou`, `favoritesOnly`, `recentViews`, GDPR reset) | Obvious / Half-Wired | M–L | Backend + Flutter | High |
| [ ] | Push Notification (FCM) Modernization + In-App Notification Inbox | Obvious / Half-Wired | M | Backend + Flutter | High |
| [ ] | Deep Links (`.well-known` AASA/AssetLinks) + OpenGraph Share Previews | Obvious / Half-Wired | S–M | Backend + Flutter + Web | High |
| [ ] | Unified Global Search (`GET /search`) | New Product Feature | M | Backend + Flutter | High |
| [ ] | Partner B2B Upgrades (`businessPerformanceSummary`, Offline Batch Scans, Stamp Cards, Flash Deals) | New Product Feature | M–L | Backend + Flutter + Admin | High (B2B) |
| [ ] | Server-Side Event & Business Query Presets (`freeOnly`, `today`/`weekend`, `openNow`, geo-radius) | New Product Feature | S–M | Backend + Flutter | Medium–High |
| [ ] | Subscribable Personal Calendar Feed (`.ics`) for Favorited Events | New Product Feature | S | Backend + Flutter | Medium |
| [ ] | Curated Routes / Day Guides ("Ein Tag in Nürnberg") | New Product Feature | L | Backend + Flutter + Admin | High |
| [x] | HTTP Caching (`ETag` / `304 Not Modified`, `Cache-Control`, Compression) | Framework / Platform | S | Backend (boosts Flutter `ADR-0005`) | High |
| [ ] | Image Optimization Pipeline on Upload (`sharp`, WebP, Thumbnails, Immutable Cache, BlurHash) | Framework / Platform | M | Backend + Flutter | High |
| [x] | `@nestjs/event-emitter` (Domain Events to decouple side effects & remove `forwardRef`) | Framework / Platform | M | Backend | Medium–High |
| [ ] | `@nestjs/schedule` (`@Cron` Jobs for digests, cleanup, cache warm-up) | Framework / Platform | S–M | Backend | Medium–High |
| [ ] | NestJS `@Sse()` (Server-Sent Events for live polls, chat badges, admin scan feed) | Framework / Platform | M | Backend + Flutter / Admin | Medium |
| [ ] | Firebase App Check Guard (`firebase-admin/app-check`) + Per-Route `@Throttle()` | Framework / Security | S–M | Backend + Flutter | High |
| [ ] | Firestore Native Aggregation Queries (`count()`, `sum()`, `average()`) | Framework / Platform | S | Backend | Medium |
| [ ] | NestJS `StreamableFile` & Built-in API Versioning (`app.enableVersioning()`) | Framework / Platform | S | Backend | Medium |
| [ ] | OpenAPI Contract Sync (CI export) + End-to-End Request Correlation IDs (`X-Request-Id` + JSON logs) | Framework / DX | S–M | Backend + Flutter + Admin | Medium–High |
| [ ] | Optional Backend Proxy/Cache for VGN / ÖPNV Live Departures (Phase 2b) | Nürnberg-Specific | S | Backend + Flutter | Medium |

---

## Recommended Top 4 Next Bets

1. **Performance Multiplier:** `GET /bootstrap` (with Feature Flags) + `ETag`/`Cache-Control` + Upload Image Pipeline — builds directly on Flutter's new `dio_cache_interceptor` (`ADR-0005`).
2. **Flagship User Value:** Apple Wallet (with Partner Geofences) + Google Wallet — backend signing is already built and secured.
3. **Core Discovery Scale:** Personalization Phase 2 + Event/Business Query Presets (`forYou`, `favoritesOnly`, `freeOnly`, `today`/`weekend`, geo) — spec is ready and solves pagination limits across 3,900+ events.
4. **Retention & Reliability:** FCM Modernization + `@nestjs/schedule` + `businessPerformanceSummary` + In-App Notification Inbox — fixes real push tech debt while unlocking B2B partner ROI digests.

---

## 1. Obvious & Already Half-Wired (Backend ↔ Flutter)

### - [ ] 1.1 Wire `GET /bootstrap` into Flutter + Fold `featureFlags` & Cache Invalidation
- **Where:** `src/bootstrap/bootstrap.service.ts`, `src/bootstrap/bootstrap.controller.ts`, `src/feature-flags/`, Flutter startup flow (`../app/lib/domains/`)
- **Current state:** `GET /bootstrap` already aggregates `appSettings`, `eventCategories`, `businessCategories`, `keywords`, `downtime`, `appVersion`, and `userProfile` in a cached bundle (5 min TTL). However:
  1. Flutter never calls `/bootstrap` yet and instead fires separate requests on cold start.
  2. `BootstrapService` does not include the unified `FeatureFlagsService` map, forcing extra calls such as `GET /feature-flags/christmas-markets`.
  3. `bootstrap:public*` cache entries rely solely on TTL rather than invalidating when settings/flags/categories change.
- **Opportunity:** Add `featureFlags` to `BootstrapPublicPayload`, invalidate `bootstrap:public*` on admin mutations (ideally via domain events), and migrate Flutter startup to consume `/bootstrap` in one round-trip.
- **Decisions to grill:**
  - Should `/bootstrap` support anonymous/guest startup cleanly without failing on missing `userProfile`?
  - Which additional lightweight reference payloads belong in `/bootstrap` vs. staying lazy-loaded?
  - How should Flutter handle offline/cached fallback when `/bootstrap` fails on cold start?

### - [ ] 1.2 Ship Apple Wallet (with Partner Geofences & Live Updates) + Google Wallet
- **Where:** `src/wallet/wallet.controller.ts`, `src/wallet/wallet.service.ts`, `pass-templates/nuernbergspots.pass/`, Flutter City Pass (`../app/lib/domains/city_pass/`, `../app/ios/Runner/Runner.entitlements`)
- **Current state:** Backend already generates signed Apple `.pkpass` files via `passkit-generator` with self-only ownership enforcement (`POST /wallet/personalized/:userId`). Flutter has zero `/wallet` integration today. The generated pass is static (no `locations`, no `webServiceURL`, no Android equivalent).
- **Opportunity:**
  - Add *"Zu Apple Wallet hinzufügen"* in Flutter's City Pass screen.
  - Embed up to 10 partner GPS `locations` inside the `.pkpass` so iOS automatically surfaces the pass on the Lock Screen near partner venues (zero battery drain, no `Always` location permission).
  - Implement Apple's PassKit Web Service protocol (`webServiceURL` + `authenticationToken` + APNs pass push) so installed passes update silently when partner lists, benefits, or loyalty stamp counts change.
  - Add a **Google Wallet** JWT save-link endpoint for Android parity.
- **Decisions to grill:**
  - Which 10 partner locations go into a pass (top partners, user's favorited businesses, or dynamically rotated)?
  - Do we ship static `.pkpass` + Flutter button first (Phase 1) and PassKit Web Service + Google Wallet in Phase 2?
  - Should the Apple Wallet barcode encode the exact JSON payload or stay `customerId`-only (matching the scanner's offline/fallback behavior)?

### - [ ] 1.3 Server-Driven Personalization Phase 2 (`forYou`, `favoritesOnly`, `recentViews`, GDPR Controls)
- **Where:** [`docs/personalization-backend-concept.md`](personalization-backend-concept.md), `src/users/`, `src/events/dto/events-list-query.dto.ts`, `src/businesses/`, Flutter `../app/lib/domains/personalization/`
- **Current state:** Full backend specification is written, including `recentViews` (max 50), `POST/GET/DELETE /users/:id/views`, bulk favorites/personalization reset endpoints, `PersonalizationScorerService`, and `forYou=true` / `favoritesOnly=true` query flags. None of it is implemented yet; Flutter still computes personalization locally in memory.
- **Opportunity:** Move scoring and favorites filtering server-side so *"Für dich"* and *"Nur Favoriten"* work across all ~3,900+ paginated events and sync seamlessly across devices, backed by a transparent GDPR profile screen.
- **Decisions to grill:**
  - Should `recentViews` also include `curated-spots` and `christmas-markets` (not only `event` and `business`)?
  - How should anonymous users transition their local `recentViews` when signing into an account?
  - Should scoring incorporate recency decay (older views weighted less) and optional distance boost?

### - [ ] 1.4 Push Notification (FCM) Modernization + In-App Notification Inbox
- **Where:** `src/notifications/application/services/notification.service.ts`, `src/notifications/infrastructure/fcm/`
- **Current state:**
  - `broadcastToUsers` loads all user profiles and sends notifications one token at a time via `fcmClient.send(...)` instead of `sendEachForMulticast` (up to 500 tokens/call) or FCM Topics.
  - Android `channelId` is hardcoded to `'direct_messages'` for **every** notification category (`newEvents`, `newNews`, `newKidsSpots`, polls, etc.).
  - iOS `badge` is hardcoded to `1`; neither `imageUrl` (rich hero cover image) nor `collapseKey` / `apns-collapse-id` is used.
  - There is no persisted notification history for users.
- **Opportunity:**
  - Switch fan-out to `sendEachForMulticast` (or topic subscriptions synced with user preferences).
  - Map notification types to distinct Android notification channels (matching Flutter's channel setup), attach `imageUrl` for visual events/spots, and set `collapseKey` for deduplication.
  - Add a lightweight **In-App Notification Inbox** (`GET /users/:id/notifications`, mark-as-read, real unread badge count).
- **Decisions to grill:**
  - Topic-based broadcasts vs. `sendEachForMulticast` (topics are cheaper/faster, while per-user multicast supports custom filters like geo/favorites)?
  - Retention & storage model for the In-App Inbox (e.g., last 30–50 items per user in a subcollection with TTL)?
  - Quiet hours / digest bundling so users don't get spammed when multiple events are approved at once?

### - [ ] 1.5 Deep-Link Infrastructure (`.well-known`) + OpenGraph Share Previews
- **Where:** New lightweight public module/controller (or nginx + backend route), Flutter `../app/lib/presentation/app/deep_link_mapper.dart`, `AndroidManifest.xml`, iOS AASA
- **Current state:** Flutter's `DeepLinkMapper` already handles 8 entity routes (`/event/:id`, `/business/:id`, `/kids/spot/:id`, `/christmas-markets/:id`, `/community/jobs/:id`, `/community/feature-requests/:id`, `/community/polls/:id`), but Universal Links / App Links are only partially configured and shared URLs lack rich preview cards.
- **Opportunity:** Serve `/.well-known/apple-app-site-association`, `/.well-known/assetlinks.json`, and minimal SSR HTML preview pages with OpenGraph (`og:title`, `og:description`, `og:image`) + App Store / Play Store fallback for non-users. Unlocks viral WhatsApp/iMessage sharing and physical partner QR table tents.
- **Decisions to grill:**
  - Should share URLs live on `nuernbergspots.de` (nginx proxying to NestJS) or a dedicated subdomain (e.g. `go.nuernbergspots.de`)?
  - Which entities are safe to expose publicly in OG previews without auth (active events, approved businesses, active curated spots, christmas markets)?
  - Should OG preview responses be cached aggressively (e.g. 5–15 min) to prevent link-crawler spikes?

---

## 2. Technically Possible Product Features (Not Built Yet)

### - [ ] 2.1 Unified Global Search (`GET /search`)
- **Where:** New `src/search/` module aggregating cached datasets from `events`, `businesses`, `curated-spots`, `christmas-markets`, `news`
- **Current state:** Search is fragmented (`events?q=`, `curated-spots/search`, missing on businesses/christmas markets) and siloed per tab in Flutter.
- **Opportunity:** Single `GET /search?q=...&types=...&lat=...&lng=...&limit=...` endpoint running fast in-memory matching over cached collections, returning grouped results with optional distance.
- **Decisions to grill:**
  - Pure in-memory substring/token scoring over cached collections (zero new infra, fits current single-container architecture) vs. dedicated search index later?
  - Ranking weights across entity types (exact title match vs. keyword/category match vs. upcoming date vs. proximity)?
  - Should `GET /search` also power autocomplete/typeahead suggestions?

### - [ ] 2.2 Partner B2B Upgrades (Digest, Offline Batch Scans, Stamp Cards, Flash Deals)
- **Where:** `src/businesses/`, `src/pass-stats/pass-stats.service.ts`, `src/notifications/`
- **Current state:**
  - `businessPerformanceSummary` is already defined in `DEFAULT_BUSINESS_NOTIFICATION_PREFERENCES` (`src/notifications/application/services/notification.service.ts:38`) and DTOs, yet never sent.
  - `PassStatsService.buildScanId` already hashes `businessId:customerId:scannedAt` into a deterministic 32-char SHA-256 ID—ideal for idempotent retries.
  - Partner businesses have no loyalty mechanics or time-limited promotions.
- **Opportunity:**
  - **Weekly/Monthly Partner Performance Digest** (scans, people count, trend vs. prior period) + partner analytics endpoint.
  - **Offline Batch Scan Endpoint (`POST /businesses/:id/scans/batch`)** so partner staff in crowded bars/basements can queue QR scans offline in Flutter and sync idempotently later.
  - **Digital Stamp Cards** built on `pass-scans` (*"5× mit City Pass besucht → Bonus"*).
  - **Flash Deals** (*"Heute 17–20 Uhr: 2-für-1"*) with start/end timestamps, auto-expiry, and map/discover highlight.
- **Decisions to grill:**
  - Which B2B feature creates the strongest immediate pitch to Nürnberg partner businesses (analytics digest vs. stamp cards vs. flash deals)?
  - Anti-abuse rules for offline batch scans (max clock skew / max age, e.g., 24h, duplicate window per customer per venue)?
  - Moderation requirements for partner-created Flash Deals (auto-live for verified partners vs. admin approval)?

### - [ ] 2.3 Server-Side Event & Business Query Presets (`freeOnly`, `today`/`weekend`, `openNow`, Geo-Radius)
- **Where:** `src/events/dto/events-list-query.dto.ts`, `src/businesses/application/controllers/businesses.controller.ts`
- **Current state:** `GET /events` supports `status`, `category`, `week`, `month`, `q`, `facets`, but lacks `freeOnly`, `preset=today|weekend`, and `lat`/`lng`/`radiusKm`. `GET /businesses` still returns the full unfiltered array with no pagination, `openNow`, or geo-sorting.
- **Opportunity:** Add consistent query/filter/geo capabilities on both endpoints so Flutter's quick-filter chips and *"In meiner Nähe"* sorting work accurately across the entire dataset (especially 3,900+ paginated events).
- **Decisions to grill:**
  - How should `GET /businesses` adopt pagination/filtering without breaking existing Flutter builds (opt-in query params or API versioning)?
  - Exact definition of `freeOnly` on `Event` (`price === 0` vs. `isTicketRequired === false` vs. `priceString` parsing)?
  - Timezone handling (`Europe/Berlin` via existing `luxon`) for `today`, `weekend`, and `openNow`.

### - [ ] 2.4 Subscribable Personal Calendar Feed (`.ics`) for Favorited Events
- **Where:** `src/events/` or `src/users/`
- **Current state:** Flutter supports single-event export via `device_calendar_plus`, but changes or newly favorited events don't stay synced.
- **Opportunity:** Expose a tokenized, revocable `GET /users/:id/favorites/events.ics?token=...` (plus public single-event `GET /events/:id/calendar.ics`) using RFC 5545 iCalendar format via NestJS `StreamableFile`.
- **Decisions to grill:**
  - How should the calendar subscription token be stored and rotated/revoked on user profile?
  - Should the feed include past events (e.g., last 30 days) or only upcoming favorited events?

### - [ ] 2.5 Curated Routes & Collections ("Ein Tag in Nürnberg")
- **Where:** New `src/collections/` (or `src/routes/`) module referencing `curated-spots`, `businesses`, `christmas-markets`
- **Current state:** Curated Spots, Kids Spots, Partners, and Christmas Markets exist as standalone items.
- **Opportunity:** Group existing entities into ordered editorial day guides/walking trails (*"Regentag mit Kindern"*, *"Kaffee-Tour Gostenhof"*, *"Christkindlesmarkt + Geheimtipps"*) with estimated duration, tags, optional polyline, and deep-link sharing.
- **Decisions to grill:**
  - Should routes be purely editorial (Admin-managed) initially, or also allow users to build/share custom lists (*"Mein Plan"*)?
  - How should broken references (deactivated/deleted spot or business) degrade gracefully in a route?

### - [ ] 2.6 Optional Backend Proxy/Cache for VGN / ÖPNV Live Departures (Phase 2b)
- **Where:** New `src/transit/` module (optional complement to Flutter's direct VAG PULS plan in `../app/docs/vgn-oepnv-integration-research-2026-12-12.md`)
- **Current state:** Research confirmed Flutter can call VAG PULS (`start.vag.de/dm/api/v1/`) directly with zero backend.
- **Opportunity:** If VAG rate-limits mobile clients, changes casing/quirks, or if `admin-fe` / Web / PassKit also need transit info, a tiny NestJS proxy with 20–30 s in-memory caching normalizes the PascalCase/missing-`Produkte` quirks once for all clients.
- **Decisions to grill:**
  - Stay zero-backend for VGN Phase 1–2 and only introduce a backend proxy if rate limits, outages, or multi-client reuse demand it?

---

## 3. Unused Framework & Platform Specifics (NestJS 12 / Node 26 / Firebase / HTTP)

### - [x] 3.1 HTTP Conditional Caching (`ETag` / `304 Not Modified`), `Cache-Control` & Compression
- **Where:** `src/core/interceptors/`, `src/main.ts`
- **Current state:** Zero `ETag`, `If-None-Match`, or `Cache-Control` headers are emitted by the backend, even though Flutter just added `dio_cache_interceptor` + `http_cache_file_store` (`ADR-0005`). Also verify whether nginx already handles gzip/brotli or if Express `compression` is needed locally/in container.
- **Opportunity:** Add an `ETagInterceptor` + declarative `@CacheHeaders(...)` decorator for read-heavy endpoints (`/bootstrap`, `/businesses`, `/curated-spots`, `/christmas-markets`, `/taxi-stands`, `/events`) so Flutter revalidates via `304 Not Modified` with minimal payload.
- **Decisions to grill:**
  - Which endpoints are safe for `private, max-age=...` vs. `no-cache` (always revalidate via `ETag`) so user-specific responses are never cross-cached?
  - Does nginx already compress JSON responses in prod/dev, and does nginx strip weak ETags unless configured properly?

### - [ ] 3.2 Image Optimization Pipeline on Upload (`sharp` → WebP + Thumbnails + Immutable Cache + BlurHash)
- **Where:** `src/firebase/firebase-storage.service.ts` + upload controllers (`businesses`, `curated-spots`, `events`, `news`, `users`)
- **Current state:** `FirebaseStorageService.uploadFile` saves raw `file.buffer` as-is with only `contentType` metadata—no resizing, no WebP compression, no thumbnail variant, and no `cacheControl` header.
- **Opportunity:** Process uploaded images with `sharp` (auto-orient EXIF, strip GPS/EXIF PII, encode WebP, generate `thumb` + `full` sizes, set `cacheControl: 'public, max-age=31536000, immutable'`, optionally compute a tiny BlurHash/ThumbHash string for instant placeholders in Flutter).
- **Decisions to grill:**
  - Store thumbnail URLs as explicit fields on Firestore documents vs. deterministic naming convention (`_thumb.webp`)?
  - How to handle existing already-uploaded images (lazy backfill script vs. only new uploads + graceful fallback in Flutter)?
  - Docker image impact of `sharp` (prebuilt Linux/amd64 binaries on `node:26-slim`).

### - [x] 3.3 `@nestjs/event-emitter` (Internal Domain Events)
- **Where:** `src/app.module.ts`, `src/pass-stats/`, `src/notifications/`, `src/bootstrap/`, `src/events/`, `src/businesses/`
- **Current state:** Multiple modules use `@Inject(forwardRef(() => UsersService))` and imperative cross-service calls to trigger notifications and side effects.
- **Opportunity:** Introduce `EventEmitterModule.forRoot()` and emit typed domain events (`pass.scanned`, `event.approved`, `spot.kidsVisible`, `settings.updated`, `business.reviewed`) to decouple cache invalidation, push notifications, PassStats, Wallet updates, and future badges—and eliminate `forwardRef` cycles.
- **Decisions to grill:**
  - Sync vs. async listeners and error-isolation policy (ensuring a failed push or analytics listener never fails the primary HTTP write)?
  - Which first 2–3 flows give the cleanest pilot refactor (`pass.scanned` and `bootstrap` cache invalidation)?

### - [ ] 3.4 `@nestjs/schedule` (`@Cron` Background Jobs)
- **Where:** `src/app.module.ts` + feature modules (`account-management`, `notifications`, `events`, `bootstrap`)
- **Current state:** Zero scheduled jobs exist; tasks like anonymous account cleanup are manual admin endpoints and `businessPerformanceSummary` never runs.
- **Opportunity:** Automate weekly/monthly partner summaries, optional weekend event digests, expired flash-deal / stale-event cleanup, anonymous account pruning, and cache warm-up.
- **Decisions to grill:**
  - Single-container VPS deployment today vs. future multi-replica safety (Firestore lease/lock doc or external cron calling protected internal endpoint)?
  - Timezone discipline (`Europe/Berlin`) and dry-run/feature-flag safety for broadcast cron jobs.

### - [ ] 3.5 NestJS `@Sse()` (Server-Sent Events)
- **Where:** `src/special-polls/`, `src/direct-chats/`, `src/downtime/`, or admin scan feed
- **Current state:** No `@Sse()` endpoints exist despite `rxjs` already being installed. Community chat currently couples Flutter directly to Firestore `.snapshots()` (`firebase_chat_message_adapter.dart`), while direct chats/polls rely on REST fetches.
- **Opportunity:** Lightweight uni-directional real-time streams over plain HTTPS (live poll results, direct-chat unread indicators, maintenance banners, live partner scan feed) without WebSocket infrastructure or exposing raw Firestore reads.
- **Decisions to grill:**
  - How does nginx proxy config need to be tuned (`proxy_buffering off`, timeouts) for SSE on `nuernbergspots.de`?
  - Which single use case benefits most from SSE vs. staying on REST + FCM?

### - [ ] 3.6 Firebase App Check (`firebase-admin/app-check`) + Per-Route `@Throttle()`
- **Where:** `src/core/guards/`, `src/firebase/firebase.service.ts`, `src/location/`, `src/wallet/`
- **Current state:** `firebase-admin` 14 already ships `getAppCheck()`, and Flutter supports anonymous auth (`_bootstrapAnonymousSession`). Expensive routes like HERE geocoding (`/location`), media uploads, CSV import, and `.pkpass` generation share the same global `ThrottlerModule` limit (60 req/min in prod).
- **Opportunity:** Add an `AppCheckGuard` (starting in monitor/log-only mode before enforcing) and tighten per-route `@Throttle()` on expensive endpoints to protect HERE Maps quota, Firestore reads, and CPU.
- **Decisions to grill:**
  - How should `admin-fe` (web) and local Swagger/test requests authenticate with App Check (reCAPTCHA Enterprise / debug tokens / bypass for authenticated `super_admin`)?
  - Rollout plan: monitor-only metrics for 2–4 weeks until old Flutter builds without App Check age out.

### - [x] 3.7 Firestore Native Aggregation Queries (`count()`, `sum()`, `average()`)
- **Where:** `src/events/`, `src/pass-stats/`, `src/direct-chats/`, `src/special-polls/`
- **Current state:** 0 usages of Firestore server-side aggregations; counts and sums read full document snapshots.
- **Opportunity:** Replace full-read counts/summaries with `.count()` / `.aggregate(...)` to reduce Firestore read billing and latency (while ensuring the in-memory test adapter in `src/firebase/testing/` supports them cleanly).
- **Decisions to grill:**
  - Which endpoints are actually Firestore-read-bound vs. already served from RAM cache (`CacheModule`)?

### - [ ] 3.8 NestJS `StreamableFile` & Built-in API Versioning (`app.enableVersioning()`)
- **Where:** `src/wallet/wallet.controller.ts`, `src/main.ts`
- **Current state:** `WalletController` injects raw Express `@Res()` (bypassing Nest's `ResponseInterceptor` and exception handling); there is no API versioning so contract changes risk breaking older App Store / Play Store installs.
- **Opportunity:** Migrate binary/file downloads to `StreamableFile` and enable header or URI API versioning (`v1`/`v2`) before introducing breaking DTO improvements (e.g. paginated `GET /businesses`).
- **Decisions to grill:**
  - URI versioning (`/v1/...`) vs. Header versioning (`X-API-Version: 2`) given nginx `BASE_URL=/prd` and `/dev`?

### - [ ] 3.9 OpenAPI Contract Sync (CI) + Structured JSON Logs & Correlation IDs (`X-Request-Id`)
- **Where:** `src/main.ts`, `src/core/interceptors/`, `.github/workflows/`, Flutter `../app/lib/core/network/dio_wire_adapter.dart`
- **Current state:** Swagger (`@nestjs/swagger`) is configured for non-prod, DTOs are duplicated manually across `backend`, `app`, and `admin-fe`, and production logging uses default Nest `Logger` without request correlation IDs.
- **Opportunity:**
  - Enable `@nestjs/swagger` CLI plugin in `nest-cli.json` + export `openapi.json` in CI to detect breaking contract drift across repos.
  - Enable NestJS 12's built-in structured JSON logging (`ConsoleLogger({ json: true })`) + `AsyncLocalStorage` `X-Request-Id` middleware, echoed back to Flutter `DioWireAdapter` and attached to Crashlytics on failed requests.
- **Decisions to grill:**
  - Contract-diff check in CI only, or full generated Dart/TypeScript client SDKs?
  - PII scrubbing rules for structured production logs (emails, FCM tokens, auth headers).

---

## Notes & Decisions Log

> Record chosen priorities, linked `.scratch/<feature-slug>/spec.md` paths, or ADR numbers here after grilling sessions.

- **2026-12-12 — `3.1` HTTP Conditional Caching (`ETag` / `304 Not Modified`, Cross-Stack Backend ↔ Flutter):** Gegrillt & spezifiziert in [`.scratch/http-conditional-caching/spec.md`](../.scratch/http-conditional-caching/spec.md), Backend-ADR [`docs/adr/0002-http-conditional-caching-weak-etag.md`](adr/0002-http-conditional-caching-weak-etag.md), Flutter-ADR `../app/docs/adr/0007-api-http-conditional-caching-seam.md`. **2026-12-13:** Implementiert und auf `main` gemergt (`backend` PR #30 / `a0d2f52`, `../app` `44cd5ec5`).
- **2026-12-13 — `3.3` Internal Domain Events (`@nestjs/event-emitter`):** Gegrillt & spezifiziert in [`.scratch/internal-domain-events/spec.md`](../.scratch/internal-domain-events/spec.md), Backend-ADR [`docs/adr/0003-internal-domain-events-in-process.md`](adr/0003-internal-domain-events-in-process.md) (Pilot: Pass-Scan `businesses → pass-stats` + Bootstrap-Cache-Invalidierung über 6 Referenzdaten-Module; `NotificationService`-Migration folgt mit `1.4`). Implementiert und auf `main` gemergt (`df07ce1`).
- **2026-12-13 — `3.7` Firestore Native Aggregation Queries (`count()`, `sum()`, `average()`, Cross-Stack Backend ↔ Admin-FE):** Gegrillt & spezifiziert in [`.scratch/firestore-native-aggregations/spec.md`](../.scratch/firestore-native-aggregations/spec.md), Backend-ADR [`docs/adr/0004-firestore-native-aggregations.md`](adr/0004-firestore-native-aggregations.md), Glossar-Eintrag **Offene Kontaktanfrage** in [`GLOSSARY.md`](../GLOSSARY.md) (4 Bestands-Migrationen auf `.count()`, 5 neue modulare `@Roles('super_admin')`-Statistik-Endpoints, `InMemoryFirestore`-Aggregations-Support, Admin-Dashboard-Integration inkl. Ablösung des `GET /users`-Full-Scans). Implementiert und auf `main` gemergt (`backend` `6a11598`, `../admin-fe` `e8ee796`).

