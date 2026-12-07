# Feature & Platform Backlog

Brainstormed on 2026-12-07 based on the current Citylife Backend codebase. Pick any item and take it into `/grill-with-docs` (or directly into `/implement` for small fixes).

---

## 1. Fix First (Real Gaps Spotted)

- [x] **Wallet ownership check (IDOR fix)** — `src/wallet/wallet.controller.ts` (`POST /wallet/personalized/:userId`) has no `@Roles()` and does not verify `req.user.uid === userId`. Any authenticated (even anonymous) user can pass another user's ID, mutate their `customerId`/`memberSince`, and download their `.pkpass`. Violates `CODING_STANDARDS.md`.
- [x] **Resolve orphaned `blog-posts` module** — `src/blog-posts/` exists and is listed in `CONSTITUTION.md`, but is not imported in `src/app.module.ts`. Decide whether to delete it as dead code or wire it up.
- [ ] **Audit legacy mutation routes without `@Roles(...)`** — `src/app.module.spec.ts` (`ALLOWLISTED_MUTATION_ROUTES_WITHOUT_ROLES`) surfaced 76 existing mutation routes without `@Roles(...)` (e.g. `DELETE /business-categories/:id`, `POST /keywords`, `DELETE /news/:id`, `POST /events/import/csv`). Verify which ones need `@Roles(...)` vs. self-ownership checks and shrink the allowlist.

---

## 2. Obvious / Already Half-Built

- [ ] **Server-Driven Personalization & DSGVO Profile Controls** — Full concept already exists in `docs/personalization-backend-concept.md` (`recentViews`, backend "Für dich" ranking for 3,900+ paginated events, bulk favorites reset). Not implemented yet.
- [ ] **Include `featureFlags` in `GET /bootstrap` + cache invalidation** — `src/bootstrap/bootstrap.service.ts` omits the unified `FeatureFlagsService` (`src/feature-flags/`), forcing an extra round-trip on every cold app start. Also add cache invalidation for `bootstrap:public*` when settings, categories, downtime, or flags change (currently relies only on 5 min TTL).
- [ ] **Wire up dormant business notification preferences** — `src/notifications/application/services/notification.service.ts` already defines `eventInteractions`, `businessReviews`, and `businessPerformanceSummary` in DTOs/interfaces/defaults, but none of the three are triggered anywhere.
- [ ] **Paginate & filter `GET /businesses`** — Align `src/businesses/application/controllers/businesses.controller.ts` with `GET /events` (pagination, search, sorting, facets) instead of returning the full unfiltered collection on every request.

---

## 3. New Product Features (Data Already Exists)

- [ ] **"In meiner Nähe" & "Jetzt geöffnet" filtering** — Businesses, Curated Spots, Events, Taxi Stands, and Christmas Markets already store coordinates (`LocationModule`) and `openingHours` (with Berlin timezone helpers), enabling `lat`/`lng`/`radius` distance sorting and `openNow=true` filtering.
- [ ] **Unified Global Search (`GET /search?q=...`)** — Single cross-domain search returning grouped hits across Curated Spots, Businesses, Events, and Christmas Markets (today search is fragmented across `curated-spots/search`, `events?q=`, and missing elsewhere).
- [ ] **Google Wallet Pass + Apple Wallet Dynamic Updates** — `src/wallet/` only generates static Apple `.pkpass` files. Add Google Wallet passes for Android Flutter users and PassKit Web Service callbacks so Apple passes can auto-update (e.g. live benefits / scan count).
- [ ] **Event Reminders & Calendar Export (`.ics`)** — Automated "Event starts tomorrow" push notifications for `favoriteEventIds` via `NotificationService`, plus `GET /events/:id/calendar.ics` for native calendar import.
- [ ] **Partner Business Analytics** — Aggregate existing City Pass scan records (timestamp, price, person count) and favorites into a partner-facing endpoint (scans over time, peak times, repeat visitors), complementing user-facing `PassStats`.
- [ ] **DSGVO Self-Service Data Export (`GET /users/:id/export`)** — Complement anonymous-account cleanup in `src/account-management/` with a user-triggered JSON export (profile, favorites, Pass Scans, ratings, chats) for DSGVO Art. 15/20.

---

## 4. NestJS 12 & Platform Capabilities Not Yet Used

- [ ] **`@nestjs/schedule` (Cron / Background Jobs)** — Automate anonymous-account cleanup (currently a manual admin endpoint), scheduled event reminders, and weekly/monthly `businessPerformanceSummary` pushes. *(Guard with a Firestore lock or Cloud Scheduler if scaling beyond 1 container.)*
- [ ] **`@nestjs/event-emitter` (In-Process Domain Events)** — Emit domain events (`pass.scanned`, `event.approved`, `settings.updated`) to decouple notifications, `bootstrap` cache invalidation, and analytics, and remove `forwardRef` module cycles.
- [ ] **Real-Time Transport via built-in `@Sse()` (or WebSockets)** — Replace REST polling in `direct-chats` and `chatrooms` (or power live downtime banners) using NestJS's built-in `@Sse()` with zero new dependencies.
- [ ] **HTTP Compression (`compression`) + ETags (`304 Not Modified`)** — Enable gzip/brotli in `src/main.ts` (cuts large JSON list payloads like `events`, `businesses`, `bootstrap` by ~70–85%) and ETags on cached read endpoints.
- [ ] **NestJS API Versioning (`app.enableVersioning()`)** — Use URI or header versioning (`/v1`, `/v2`) to evolve contracts cleanly for slower-updating mobile clients instead of overloading routes (like `GET /events` legacy vs. paginated).
- [ ] **Startup Env Validation (`ConfigModule.forRoot({ validate })`)** — Validate `.env.*` at boot using `class-validator` (already installed) so missing/malformed env vars fail fast on startup.
- [ ] **Swagger CLI Plugin + OpenAPI Client Generation** — Enable `@nestjs/swagger` in `nest-cli.json` to auto-document DTOs/enums, and export `openapi.json` in CI to generate typed Flutter/Admin API clients.
- [ ] **Structured JSON Logging + Request Correlation IDs** — Enable NestJS 12's built-in `ConsoleLogger({ json: true })` in production and attach a per-request `requestId` via Node's `AsyncLocalStorage`.
- [ ] **Per-Route `@Throttle()` Tuning + Firebase App Check** — Add stricter rate limits on expensive routes (HERE geocoding in `LocationModule`, media uploads, CSV import, wallet generation) and verify `X-Firebase-AppCheck` tokens via `firebase-admin` v14's `getAppCheck()`.
