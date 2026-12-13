---
status: accepted
date: 2026-12-13
---

# Firestore-native Aggregationen (live, modular pro Domäne) und Komplement-Zählung für Legacy-Felder

Ungecachte Zähl- und Kennzahlen-Abfragen laufen über native serverseitige Firestore-Aggregationen (`Query.count()` und `Query.aggregate({ ... })` mit `AggregateField.count()`, `sum()`, `average()`) direkt über das Firebase Admin SDK in den jeweiligen Feature-Services — ohne zwischengeschalteten Wrapper und ohne RAM-Caching, sodass Admin-Aktionen sofort konsistente Zahlen liefern. Neue Plattform-Statistiken für das Admin-FE (`GET /users/count`, `GET /businesses/stats`, `GET /curated-spots/stats`, `GET /events/stats`, `GET /news/stats`, alle `@Roles('super_admin')`) bleiben strikt innerhalb ihrer jeweiligen Domain-Module, sodass jedes Modul exklusiver Besitzer seiner Firestore-Collection bleibt. Für historisch nicht durchgängig gepflegte Status-Felder (`contact_requests.responded` für **Offene Kontaktanfrage** sowie `events.status` für **Event-Freigabe**) wird statt `where(field, '==', <default>)` das Komplement-Pattern (`totalCount - excludedCount` über zwei parallele `.count()`-Queries) verwendet, weil Firestore-Gleichheitsfilter Dokumente ohne das jeweilige Feld stillschweigend ausschließen. Gefilterte `sum()`/`average()`-Aggregationen auf aktiven, nicht gelöschten **Curated Spots** nutzen explizite Composite-Indexe in Dev und Prod, damit gelöschte oder ausstehende Spots keine Bewertungsdurchschnitte verfälschen.

## Verworfene Optionen

- **Direktes `where('responded', '==', false).count()` bzw. `where('status', '==', 'ACTIVE').count()`** — Verworfen, weil Bestandsdokumente ohne das Feld (`undefined`) bei Firestore-Gleichheitsfiltern unsichtbar wären und stille Unterzählungen erzeugen würden, solange kein garantierter Backfill existiert.
- **Gebündeltes `AdminStatsModule` mit einem einzigen `GET /admin/stats`-Endpoint** — Verworfen zugunsten modularer `/count`- und `/stats`-Endpoints pro Feature-Modul, um strikte Collection-Ownership und die bestehende Modul-Architektur (`CODING_STANDARDS.md`) ohne Querschnitts-Abhängigkeiten über 5+ Module zu wahren.
- **`collectionGroup('pass-scans')` für plattformweite City-Pass-Auswertungen** — Vorerst verworfen, da zusätzliche manuelle Collection-Group-Index-Ausnahmen nötig wären, historische Scans aus `businesses.customers[]` dort nicht enthalten sind und im Dev das Marker-Dokument `_dev-pass-stats-seed` Sonderbehandlung erfordert.
- **Migration von `GET /events/count` auf Firestore `.count()`** — Verworfen, weil `EventsService.countEvents()` bereits aus dem RAM-Cache (`events:list:all`) bedient wird und JS-only Filter (`q`-Teilstringsuche, `dailyTimeSlots`-Zeitraumlogik) unterstützt (siehe `docs/migrations/events-server-side-queries.md`).
- **RAM-Caching (z. B. 60 s TTL) für Admin-Statistik-Endpoints** — Verworfen, da Firestore-Aggregationen nur 1 Read pro 1.000 Index-Einträge kosten und ungecachte Live-Queries sofortige Read-after-Write-Konsistenz im Admin-FE ohne Invalidierungs-Komplexität bieten.
- **Ungefilterte `sum()`/`average()`-Aggregationen auf `curatedSpots` zur Vermeidung von Composite-Indexen** — Verworfen, da soft-deleted oder `PENDING`-Spots mit Bewertungen den Schnitt für **Redaktionsbewertung** und **Nutzerbewertung** verfälschen würden.

## Konsequenzen

- **Firestore-Composite-Indexe (Dev + Prod):** Für `GET /curated-spots/stats` müssen 4 Composite-Indexe auf `curatedSpots` in der Firebase Console (Dev und Prod) angelegt sein, bevor die Route produktiv aufgerufen wird: `(isDeleted, status, kidsProfile)`, `(isDeleted, status, userRatingCount)`, `(isDeleted, status, adminRating)` und `(isDeleted, status, userRatingAverage)`. Alle anderen migrierten und neuen Aggregations-Endpoints kommen ohne neue Composite-Indexe aus.
- **Fachliche Metrik-Semantik bei Curated Spots:** `kidsSpots` zählt aktive, nicht gelöschte **Kids Spots** mit gesetztem `kidsProfile` (unabhängig vom Foto-Upload, da Firestore keine Array-Längen-Queries unterstützt). `averageUserRating` berechnet über `average('userRatingAverage')` den ungewichteten Durchschnitt über alle bewerteten aktiven Spots (nicht gewichtet nach Einzelbewertungen); unbewertete Mengen liefern `null`.
- **Test-Adapter-Parität:** `InMemoryFirestoreQuery` (`src/firebase/testing/`) wird um `.count()`, `.aggregate(...)` (für `AggregateField.count()`, `sum()`, `average()` inkl. Firestore-Null-/Typ-Semantik) sowie den `'!='`-Operator erweitert, damit alle Services weiterhin ohne Live-Firestore-Abhängigkeit deterministisch getestet werden können.
