# Coding Standards — Citylife Backend

Read during `/code-review`. Mechanical checks (formatting, unused-vars, return types, `max-lines-per-function`, no blank lines in functions, Firestore write wrapping) live in `eslint.config.js` and `.husky/pre-commit`.

## Architecture & NestJS

- **Module boundaries**: One module per domain; keep controllers thin (routing, DTOs, parameter extraction) and delegate transformations/business logic to services or mappers.
- **Single-purpose functions**, **complete words over abbreviations**, and **one primary export per file** for classes/services/controllers (co-located helper types/parsers in `*.interface.ts` and metadata key + decorator pairs in `*.decorator.ts` are fine).
- **JSDoc** on public classes and methods.

## Auth & Security

- **All endpoints require Firebase Auth** (at minimum anonymous).
- **`RolesGuard` requires `UsersModule`**: Any module using `@UseGuards(RolesGuard)` must import `UsersModule` so `UsersService` resolves.
- **Explicit guards on mutations**: `POST`/`PUT`/`PATCH`/`DELETE` endpoints must specify `@UseGuards(RolesGuard)` + `@Roles(...)` unless intended for all authenticated users (in which case verify ownership via `req.user.uid`, never trust `:userId` URL params).
- **Mass assignment**: Use `class-validator` DTOs (global `ValidationPipe` with `whitelist: true` is active).

## Feature Flags

- All product **Feature Flags** are managed in `src/feature-flags/` (`FeatureFlagsService`, `GET /feature-flags`, `GET/PATCH /feature-flags/:flag`).
- Server-side route enforcement uses `@RequireFeatureFlag(FeatureFlag.X)` + `@UseGuards(FeatureFlagGuard)` (throws `503 ServiceUnavailableException`). Do not create standalone per-feature `*SettingsService` or `*EnabledGuard` classes.
- Client-only visibility flags (e.g. `community`, `kids-spots`, `christmas-markets`) are not guarded server-side.

## Notifications

- Route all push notifications through `NotificationService` (`src/notifications/`), which owns preference defaults, single-pass token delivery, error isolation, and invalid-token cleanup. Do not inject `UsersService` into callers solely to fetch `fcmTokens`.

## Domain Events

- Publish cross-module side effects through `DomainEventBus.publish(...)` (`src/core/events/`, backed by `@Global() DomainEventsModule`), never by injecting `EventEmitter2` directly into feature services.
- Keep listeners as thin, dedicated `*.listener.ts` adapters using `@OnEvent(DomainEvent.X, { suppressErrors: false })` so `DomainEventBus` owns error isolation and structured logging with event name/stack; listeners must be idempotent and best-effort (never put atomic invariants in a listener — see `docs/adr/0003-internal-domain-events-in-process.md`).
- Event payloads must be flat, self-contained snapshots defined in `DomainEventMap` so consumers do not import producer DTOs/entities.

## Caching & Persistence

- Shared/public read-heavy endpoints (lists, catalogs, settings) must use `CACHE_MANAGER` (`@nestjs/cache-manager`), invalidate on writes, log cache hit/miss at debug level, and test hit/miss/invalidation.
- Convert Firestore `Timestamp`s on read.
- List enrichment: batch user lookups via `UsersService.getUserProfilesByIds()` rather than N+1 `getUserProfile()` calls.

## Testing & Docs

- Follow Arrange-Act-Assert; mock external dependencies; test success, error, and edge cases.
- **Firestore unit tests**: Use `InMemoryFirestore` + `createFirebaseServiceMock(db)` from `src/firebase/testing/` instead of hand-rolling inline `jest.fn()` Firestore chains in new or touched specs.
- Update `README.md` when changing env vars, npm scripts, setup/Docker/CI, or public API endpoints.
