> [!CAUTION]
> **ARCHIVED — MOVED TO MONOREPO**
>
> This standalone repository is obsolete and read-only. Active development has moved to **`https://github.com/dengelma9898/nuernbergspots`** under **`backend/`**.
> Do not make changes here.

---

# citylife-backend

## Voraussetzungen

- **Node.js 26.x (LTS)** (NestJS 12 liefert ESM-Pakete aus; Jest lädt diese per `require(esm)`, was ab Node 24.9 unterstützt wird). `@nestjs/schematics` 12 erlaubt `^22.22.3 || ^24.15.0 || >=26.0.0`. Die CI-Pipeline (`deployment.yml`) und das `Dockerfile` verwenden `node:26` bzw. `node:26-slim`. Lokale Version per nvm: `.nvmrc` → `26`.
- Tests laufen über `npm test` (startet Jest mit `--experimental-vm-modules`); Lint, Format-Check und Typecheck gebündelt über `npm run check`.

## Agent-Skills (Cursor)

- Projekt-Skill `nestjs-best-practices` (40 Regeln zu Architektur, DI, Security, Performance, Testing) liegt in `.agents/skills/nestjs-best-practices/`, Quelle (`kadajett/agent-nestjs-skills`) ist in `skills-lock.json` gepinnt. Wiederherstellen/Aktualisieren: `npx skills experimental_install` bzw. `npx skills update` (erfordert arm64-Node per `nvm use`, siehe `.nvmrc`, und ein lauffähiges `git`).
- **Vorrang:** Bei Widersprüchen gelten `CODING_STANDARDS.md` und `CONSTITUTION.md` vor den generischen Skill-Regeln (z. B. Firebase Auth/Firestore statt JWT/ORM-Migrationen, `CACHE_MANAGER` laut `CONSTITUTION.md` §3).

## Umgebungsvariablen

Die Anwendung verwendet verschiedene Umgebungsvariablen, die in der `.env` Datei konfiguriert werden müssen:

### Firebase Konfiguration

```
FIREBASE_API_KEY=...
FIREBASE_AUTH_DOMAIN=...
FIREBASE_PROJECT_ID=...
FIREBASE_STORAGE_BUCKET=...
FIREBASE_MESSAGING_SENDER_ID=...
FIREBASE_APP_ID=...
```

### HERE Maps API Credentials

```
HERE_APP_ID=...
HERE_API_KEY=...
```

### Wallet Pass Zertifikate (base64 kodiert)

```
WALLET_WWDR_CERT=...
WALLET_SIGNER_CERT=...
WALLET_KEY_PASSPHRASE=...
```

### Umgebungskonfiguration

```
NODE_ENV=development|test|production
PORT=3000  # Test-Umgebung
PORT=3100  # Produktionsumgebung
BASE_URL=/dev  # Test-Umgebung
BASE_URL=/prd  # Produktionsumgebung
```

## Start-Skripte

Die Anwendung kann in verschiedenen Umgebungen gestartet werden:

```bash
# Entwicklungsumgebung
npm run start:dev

# Testumgebung
npm run start:test

# Produktionsumgebung
npm run start:prod
```

## Testdaten: Kids-Spots (nur Dev `citylife-fe75a`)

`scripts/seed-kids-spots-citylife.js` legt 22 Curated Spots mit Kids-Profil als Testdaten an (20 kids-sichtbar, 1× `PENDING`, 1× ohne Foto; Namen mit `TEST –`-Präfix, Marker `createdByUserId: kids-spots-test-seed`). Das Skript schreibt direkt nach Firestore (keine `NEW_KIDS_SPOT`-Pushs), bricht bei falschem Firebase-Projekt ab und ist idempotent:

```bash
npm run seed:kids-spots:citylife            # Dry-Run (Standard)
npm run seed:kids-spots:citylife -- --write # Daten anlegen
npm run seed:kids-spots:citylife -- --delete # Testdaten wieder entfernen
```

## Testdaten: Weihnachtsmärkte (nur Dev `citylife-fe75a`)

`scripts/seed-christmas-markets-citylife.js` schreibt die 10 Prototyp-Weihnachtsmärkte (Saison 2026) in die Firestore-Collection `christmasMarkets` (Doc-IDs = Slugs, idempotent per Merge) und legt bei `--write` das Feature-Flag-Dokument `settings/christmas_markets_settings` mit `isEnabled: false` an, falls es fehlt. Die API (`GET/POST/PATCH/DELETE /christmas-markets`, Schreibrechte nur `admin`/`super_admin`) und das Flag `christmas-markets` sind in [CONSTITUTION.md](CONSTITUTION.md) §5.9 beschrieben, der Client-Vertrag in [docs/flutter-christmas-markets-integration.md](docs/flutter-christmas-markets-integration.md). Zeiträume/Öffnungszeiten sind Beispielwerte des Prototyps und vor Livegang redaktionell zu prüfen:

```bash
npm run seed:christmas-markets:citylife            # Dry-Run (Standard, ohne Firebase-Zugriff)
npm run seed:christmas-markets:citylife -- --write # Daten anlegen/aktualisieren
npm run seed:christmas-markets:citylife -- --delete # Seed-Dokumente wieder entfernen
```

## API-Dokumentation

- Swagger UI: `GET /api` (lokal z. B. `http://localhost:3000/api`; in `NODE_ENV=prd` deaktiviert)
- Health: `GET /health` ohne Auth (Liveness); Details unter `GET /health/detailed` (Auth erforderlich)
- **Cold-Start-Bundle:** `GET /bootstrap` – aggregiert App-Settings, Kategorien, Keywords, Downtime und optional App-Version-Check; Details in [CONSTITUTION.md](CONSTITUTION.md) §5.1
- Architektur, API-Verträge, Konfiguration: [CONSTITUTION.md](CONSTITUTION.md)
- Audits, Roadmap, Integrations-Checklisten: [docs/app_review.html](docs/app_review.html)

## Docker Konfiguration

### Lokale Entwicklung mit Docker Compose

Die Anwendung kann mit Docker Compose in verschiedenen Umgebungen gestartet werden:

```bash
# Test-Umgebung
ENV_FILE=.env PORT=3000 NODE_ENV=dev BASE_URL=/dev docker-compose up

# Produktionsumgebung
ENV_FILE=.env.prod PORT=3100 NODE_ENV=prd BASE_URL=/prd docker-compose up
```

### Docker Build

Das Image nutzt einen **Multi-Stage-Build**: Stage 1 kompiliert TypeScript (inkl. Dev-Dependencies), Stage 2 enthält nur `dist/`, Prod-`node_modules` und Runtime-Assets. Chromium/Puppeteer sind nicht mehr enthalten.

#### Test-Umgebung

```bash
docker buildx build --platform linux/amd64 \
  --build-arg NODE_ENV=dev \
  --build-arg PORT=3000 \
  --build-arg BASE_URL=/dev \
  -t dengelma/nuernbergspots-test \
  --push .
```

#### Produktionsumgebung

```bash
docker buildx build --platform linux/amd64 \
  --build-arg NODE_ENV=prd \
  --build-arg PORT=3100 \
  --build-arg BASE_URL=/prd \
  -t dengelma/nuernbergspots \
  --push .
```

## Tests & Checks

```bash
npm run check          # Lint (inkl. Warning-Ratchet via lint:changed), Prettier, TypeScript (inkl. tsconfig.build.json)
npm run check:fix      # Prettier-Autofix + anschließendes npm run check
npm test               # Jest-Suite (NestJS-Logger standardmäßig stummgeschaltet)
TEST_LOGS=1 npm test   # Jest-Suite inkl. NestJS-Logger-Ausgaben
```

## CI/CD (GitHub Actions)

`.github/workflows/deployment.yml` läuft bei jedem Push, Pull Request und manuell per `workflow_dispatch` (der `test`-Job führt `npm run check` und `npm run test` aus). Per `concurrency` (`group: ${{ github.workflow }}-${{ github.ref }}`, `cancel-in-progress: true` – wie im Admin-FE) bricht ein neuer Run ältere laufende/ wartende Runs desselben Branches bzw. Pull Requests sofort ab; Runs anderer Branches bleiben unberührt. Bereits vor dieser Änderung gestartete, hängende Runs ggf. einmalig manuell im Actions-Tab abbrechen.

## VPS & Security

Produktions-Hosting auf IONOS VPS (`nuernbergspots.de`). Inventar, Hardening-Status und Verifikation: [docs/app_review.html](docs/app_review.html) (Tab „VPS Inventar“). Backend-Container binden auf `127.0.0.1` — öffentlicher Zugriff nur via nginx (`/dev/`, `/prd/`).

## Docker Deployment

### Test-Umgebung (nuernbergspots.de/dev)

1. `ssh root@87.106.208.51`
2. `docker stop nuernbergspots-test`
3. `docker rm nuernbergspots-test`
4. `docker pull dengelma/nuernbergspots-test`
5. `docker run -d --name nuernbergspots-test -p 127.0.0.1:3000:3000 --restart unless-stopped \
 -e PORT=3000 \
 -e NODE_ENV=dev \
 -e BASE_URL=/dev \
 dengelma/nuernbergspots-test`

### Produktionsumgebung (nuernbergspots.de/prd)

1. `ssh root@87.106.208.51`
2. `docker stop nuernbergspots`
3. `docker rm nuernbergspots`
4. `docker pull dengelma/nuernbergspots`
5. `docker run -d --name nuernbergspots -p 127.0.0.1:3100:3100 --restart unless-stopped \
 -e PORT=3100 \
 -e NODE_ENV=prd \
 -e BASE_URL=/prd \
 dengelma/nuernbergspots`

## Umgebungsvariablen in Docker

Die folgenden Umgebungsvariablen können beim Start des Containers übergeben werden:

- `NODE_ENV`: Die Umgebung (development|test|production)
- `PORT`: Der Port, auf dem die Anwendung läuft (3000 für Test, 3100 für Produktion)
- `ENV_FILE`: Die zu verwendende .env-Datei (.env für Test, .env.prod für Produktion)
- `BASE_URL`: Der Base-Path der API (/dev für Test, /prd für Produktion)

Alle anderen Umgebungsvariablen werden aus der angegebenen .env-Datei geladen.

## Check container logs

```bash
docker logs nuernbergspots-test
```
