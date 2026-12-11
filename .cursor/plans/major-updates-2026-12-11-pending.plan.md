---
name: Major Dependency Updates 2026-12-11
overview: Schrittweise Major-Updates für backend npm-Abhängigkeiten
status: pending
created: 2026-12-11
updated: 2026-12-11
todos:
  - id: pkg-helmet
    content: "helmet ^8.3.1 → ^9.0.0 (Major)"
    package: "helmet"
    from: "^8.3.1"
    to: "^9.0.0"
    status: completed
  - id: pkg-typescript
    content: "typescript ^6.0.3 → ^7.0.2 (Major)"
    package: "typescript"
    from: "^6.0.3"
    to: "^7.0.2"
    status: pending
isProject: true
---

# Major Dependency Updates 2026-12-11

Scan 2026-12-11 (`npx --yes npm-check-updates --target latest --jsonUpgraded`): gefundene Major-Updates sind `helmet` und `typescript`.

## helmet ^8.3.1 → ^9.0.0

**Breaking Changes (CHANGELOG `9.0.0`, 2026-12-08):**
- Node.js 22+ erforderlich (`engines.node: >=22.0.0`) — erfüllt (lokal Node 26.12.1, CI & Dockerfile Node 26).
- `Content-Security-Policy`: Directive-Werte müssen `string`, `Array` oder `Set` sein (keine sonstigen Iterables, #557).
- `Strict-Transport-Security`: `max-age` muss kleiner als ~100 Jahre sein.
- `Referrer-Policy`: Leerer String `""` nicht mehr zulässig.
- Einige bisherige Warnungen für ungültige Eingaben werfen nun Fehler.

**Betroffene Projektbereiche:**
- Einzige Verwendung im Code: `src/main.ts` (CSP-Directives als String-Arrays, `crossOriginEmbedderPolicy: false`, HSTS/Referrer-Policy auf Default) — vollständig kompatibel mit v9.0.0.

**Notizen (2026-12-11, completed):**
- Keine Code-, Config- oder Test-Fixes erforderlich.
- Alle Validierungen grün: `npm run lint`, `npm run format:check`, `npx tsc --noEmit`, `npx tsc -p tsconfig.build.json --noEmit`, `npm run test` (82 Suites / 1000 Tests), `npm run build:dev`, `npm run build:prd`, `npm ci`, sowie `npm run lint && npm run test` nach `npm ci` und Runtime-Smoke-Check der `src/main.ts`-Konfiguration.

## typescript ^6.0.3 → ^7.0.2

_(Noch ausstehend – im nächsten Aufruf prüfen)_
