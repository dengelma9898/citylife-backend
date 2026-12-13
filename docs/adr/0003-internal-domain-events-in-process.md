---
status: accepted
date: 2026-12-13
---

# Interne Domain Events in-process mit abgewartetem `publish` und Best-Effort-Isolation

Modulübergreifende Seiteneffekte (z. B. Fortschreibung der **Pass-Statistik** nach einem **Pass-Scan** oder Invalidierung des `BootstrapService`-Caches nach Referenzdaten-Änderungen) laufen über `@nestjs/event-emitter` (`wildcard: false`), gekapselt in einem eigenständigen, abhängigkeitsfreien `@Global() DomainEventsModule` unter `src/core/events/`. Producer publizieren ausschließlich über die typisierte Fassade `DomainEventBus.publish(event, payload)`; Listener sitzen als dünne, dedizierte `*.listener.ts`-Adapter mit `@OnEvent(..., { suppressErrors: false })` im jeweiligen Konsumenten-Modul, sodass `DomainEventBus` Fehler zentral mit Event-Name und Stacktrace protokolliert. `publish(...)` wartet alle Listener per `Promise.allSettled` ab und isoliert jeden Listener einzeln gegen synchrone Throws wie asynchrone Rejections, sodass ein fehlgeschlagener Listener niemals den primären HTTP-Write oder Geschwister-Listener abbricht.

## Verworfene Optionen

- **Direkte `EventEmitter2`-Injektion mit losen String-Namen** — Verworfen, da Tippfehler und Payload-Drift zwischen Producer und Listener erst zur Laufzeit auffallen und `eventemitter2.emitAsync()` bei synchronen Throws weitere Listener abbrechen bzw. per `Promise.all` den Aufrufer abweisen kann.
- **Fire-and-Forget (`emit`) als Standard** — Verworfen, da schnelle In-Process-Listener wie Cache-Invalidierung (< 1 ms) und **Pass-Statistik**-Fortschreibung vor Rückkehr der HTTP-Antwort abgeschlossen sein sollen (deterministische Read-after-Write-Konsistenz und stabile Jest-Tests). Eine opt-in Hintergrund-Variante (`publishBackground`) wird erst ergänzt, wenn langsame Fan-out-Listener (z. B. FCM-Broadcasts in `1.4`) sie tatsächlich benötigen.
- **Persistenter Message-Broker / Transactional Outbox** — Verworfen wegen Single-Container-VPS-Architektur (`CONSTITUTION.md` §3); zusätzlicher Betrieb von Queue/Outbox-Worker steht in keinem Verhältnis zum Nutzen für Best-Effort-Seiteneffekte.
- **`DomainEventBus` in `CoreModule` statt eigenem `@Global() DomainEventsModule`** — Verworfen, weil `CoreModule` `UsersModule` importiert und das Einbinden von `CoreModule` in Feature-Module neue zyklische Abhängigkeiten schaffen würde.
- **Wildcard-Subscriptions (`wildcard: true`) + feingranulare `*.created`/`*.updated`/`*.deleted`-Events** — Verworfen zugunsten typisierter `<entity>.changed`-Events mit `action`-Feld bei `wildcard: false`, da `eventEmitter.listeners(event)` exakt alle Listener liefert und so per-Listener-Isolation sowie vollständige Compile-Time-Prüfung garantiert.

## Konsequenzen

- **Kein Ersatz für atomare Invarianten:** In-Process-Domain-Events sind bewusst weder transaktional noch persistent oder retry-fähig (bei Prozess-Absturz während der Verarbeitung gehen noch offene Listener verloren). Zwingend atomare Geschäftsregeln bleiben direkt im Use-Case; Listener müssen idempotent sein (wie `PassStatsService.buildScanId`).
- **Zweiseitige Entkopplung:** Producer kennen ihre Konsumenten nicht, und Payloads sind flache, selbsttragende Snapshots (z. B. `PassScannedEvent`), sodass Konsumenten weder DTOs/Entities des Producers importieren noch zusätzliche Firestore-Reads ausführen müssen.
- **Schrittweise Migration:** Bestehende `NotificationService`-Aufrufe in 9 Modulen bleiben vorerst unverändert und migrieren erst gezielt im Zuge von `1.4` (Push-Modernisierung & In-App-Inbox); synchrone Lese-`forwardRef`s (`UsersModule ↔ BusinessesModule ↔ EventsModule`, `RolesGuard`) sind keine Events.
