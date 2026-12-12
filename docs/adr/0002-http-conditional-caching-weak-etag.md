---
status: accepted
date: 2026-12-12
---

# Bedingtes HTTP-Caching mit schwachen ETags (`W/"..."`) und `private, no-cache`

Leseintensive `GET`-Endpoints nutzen Opt-in-HTTP-Caching per `@HttpCache()`-Decorator und globalem `HttpCacheInterceptor`, der ein deterministisches **schwaches ETag (`W/"..."`)** ausschließlich über die Controller-Nutzdaten (`data`, vor `ResponseInterceptor.timestamp`) berechnet und bei Treffer `304 Not Modified` ohne Body ausliefert. Alle annotierten Endpoints senden `Cache-Control: private, no-cache` sowie `Vary: Authorization`; Express' eingebauter ETag-Generator wird per `app.set('etag', false)` deaktiviert, CORS um `If-None-Match` (erlaubt) und `ETag` (exponiert) erweitert und HTTP-Kompression bleibt vollständig bei nginx.

## Verworfene Optionen

- **Express-Default-ETag über den fertigen JSON-Body** — Verworfen, weil `ResponseInterceptor` jedes Response-Objekt mit einem aktuellen `timestamp` (`DateTimeUtils.getBerlinTime()`) umschließt, wodurch Express-ETags bei fast jedem Request verfehlen.
- **Starke ETags (`"..."`) statt schwacher ETags (`W/"..."`)** — Verworfen, weil nginx (`nuernbergspots.de.nginx`) bei dynamischer `gzip`-Kompression starke ETags verwirft, schwache ETags hingegen beibehält — und weil das Ignorieren von `timestamp` semantisch exakt RFC-9110-Weak-ETags entspricht.
- **Gestufte `private, max-age=<N>`-TTLs statt `private, no-cache`** — Verworfen, weil sofortige Sichtbarkeit von Admin-Änderungen (z. B. Downtime, Feature Flags, neue Curated Spots / Events) wichtiger ist als das Einsparen des kleinen Revalidierungs-Roundtrips.
- **Globales ETag für alle `GET`-Routen (Opt-out)** — Verworfen zugunsten explizitem Opt-in (`@HttpCache()`), um sensible, nutzerspezifische oder binäre Routen (`/wallet`, `/direct-chats`, `/pass-stats`, `/health`, `/events/export`, Admin-Routen) sicher auszuschließen.
- **Express-`compression`-Middleware** — Verworfen, da nginx auf `dev` und `prd` bereits `gzip` (Level 6) inkl. `application/json` und `gzip_vary on` übernimmt.

## Konsequenzen

- **Interceptor-Reihenfolge ist vertragskritisch:** `HttpCacheInterceptor` muss vor `ResponseInterceptor` auf den Rückgabewert des Controllers greifen (in `CoreModule` nach `ResponseInterceptor` registriert), damit `ETag` über `data` ohne `timestamp` berechnet wird und `304` ohne Body beendet.
- **Deterministisch über Container-Neustarts:** Das schwache ETag basiert auf einem SHA-256-Hash von `JSON.stringify(data)` und bleibt nach Deploys stabil, sodass Clients weiterhin `304 Not Modified` erhalten.
- **Cross-Stack-Vertrag:** Browser-Clients (`admin-fe` via `fetch()`) nutzen `ETag`/`304` nach der CORS-Erweiterung automatisch; Flutter implementiert das Gegenstück im eigenen Transport-Seam (`../app/docs/adr/0007-api-http-conditional-caching-seam.md`).
