# Kids-Spots – Integration in der Flutter-App

**Stand:** 31.10.2026  
**Geltungsbereich:** Nürnbergspots Flutter-App (`app`: Riverpod, Freezed, go_router)  
**Ziel:** Die App bekommt einen Kids-Bereich, der per Feature-Flag den Community-Bereich in der Hauptnavigation ersetzt.

Grundlagen:

- Backend-Vertrag: `backend/CONSTITUTION.md` (Abschnitte „Kuratierte Spots“, „Kids-Profil“, „Feature-Flags (Produkt)“, Notification-Präferenzen)
- Architekturentscheidung: [ADR 0001 – Kids-Spots in CuratedSpot integrieren](./adr/0001-kids-spots-in-curated-spots-integrieren.md)
- Fachliche Definitionen: [`../CONTEXT.md`](../CONTEXT.md)
- Regeln der App: `app/AGENT_GUIDE.md` und `app/CONSTITUTION.md` (Riverpod, Freezed, Codegen, Gate-Tests)

> **Leitplanken:**
>
> 1. Das Backend blockiert auf Basis der Feature-Flags **nichts**. Die App entscheidet, ob Community oder Kids angezeigt wird.
> 2. Die Community-Routen (`/community/...`) bleiben **registriert**. Nur der Tab-Einstieg verschwindet. Deep-Links und Pushes (Direct Chat, Polls, Jobs …) müssen weiter funktionieren.
> 3. Fallback bei nicht erreichbarem Flag-Endpunkt: `community = true`, `kidsSpots = false` – also der heutige Zustand. Nie darf ein Netzwerkfehler die Kids-Ansicht „zufällig“ aktivieren oder die Community ausblenden.

---

## 1. API-Vertrag (Kurzfassung)

### 1.1 Kids-Spots lesen

```http
GET /curated-spots/kids
```

Optionale Query-Parameter (nur gesetzte Filter senden):

| Parameter | Werte | Semantik |
|---|---|---|
| `locationType` | `INDOOR` \| `OUTDOOR` \| `BOTH` | `INDOOR` liefert auch `BOTH`, `OUTDOOR` liefert auch `BOTH` |
| `ageGroup` | `TODDLER` \| `SCHOOL_CHILD` | jeweils nur eine Gruppe pro Request |
| `isFree` | `true` | `false` nicht senden; fehlt = kein Filter |
| `isBadWeatherTip` | `true` | `false` nicht senden; fehlt = kein Filter |

Alle Filter werden serverseitig mit UND kombiniert. Die Antwort ist nach Name A–Z sortiert und enthält nur kids-sichtbare Spots (aktiv, Kids-Profil gesetzt, mindestens ein Foto). Format: `data: CuratedSpot[]` wie bei `GET /curated-spots` – serverseitig 5 Minuten gecacht, kein serverseitiges Paging.

Jeder Spot liefert zusätzlich:

```json
{
  "websiteUrl": "https://beispiel.de",
  "isKidsSpot": true,
  "kidsProfile": {
    "locationType": "BOTH",
    "suitableForToddlers": true,
    "suitableForSchoolKids": true,
    "isFree": true,
    "isBadWeatherTip": false,
    "equipmentTags": ["STROLLER_FRIENDLY", "DIAPER_CHANGING_FACILITY"]
  }
}
```

**Wichtig:** Das Feld heißt `isKidsSpot`. Es gibt kein `isKidSpot` o. Ä.

### 1.2 Feature-Flags lesen

```http
GET /feature-flags
```

```json
{
  "community": { "id": "community_settings", "isEnabled": true, "updatedAt": "…", "updatedBy": "…" },
  "kidsSpots": { "id": "kids_spots_settings", "isEnabled": false, "updatedAt": "…" }
}
```

Es gibt auch `GET /feature-flags/:flag`; für den App-Start reicht der Sammel-Endpunkt.

### 1.3 Push `NEW_KIDS_SPOT`

```json
{
  "type": "NEW_KIDS_SPOT",
  "spotId": "Spot-ID",
  "spotName": "Anzeigename"
}
```

Die Push wird serverseitig **einmal pro Spot** gesendet, sobald er erstmals kids-sichtbar wird, und nur an Nutzer:innen mit `notificationPreferences.newKidsSpots === true` (Default aus).

---

## 2. Domain-Layer

### 2.1 `CuratedSpot` erweitern

Datei: `lib/domains/curated_spot/domain/entities/curated_spot.dart`

Neue Felder an der bestehenden Freezed-Entität:

```dart
String? websiteUrl,
KidsProfile? kidsProfile,
@Default(false) bool isKidsSpot,
```

`kidsNotificationSentAt` **nicht** modellieren (internes Backend-Feld; Freezed ignoriert unbekannte JSON-Felder, also einfach weglassen).

Neue Datei `lib/domains/curated_spot/domain/entities/kids_profile.dart` mit Enums und Labels:

```dart
enum KidsLocationType { indoor, outdoor, both } // INDOOR | OUTDOOR | BOTH
enum KidsAgeGroup { toddler, schoolChild }      // TODDLER | SCHOOL_CHILD

@freezed
abstract class KidsProfile with _$KidsProfile {
  const factory KidsProfile({
    required KidsLocationType locationType,
    @Default(false) bool suitableForToddlers,
    @Default(false) bool suitableForSchoolKids,
    @Default(false) bool isFree,
    @Default(false) bool isBadWeatherTip,
    @Default(<KidsEquipmentTag>[]) List<KidsEquipmentTag> equipmentTags,
  }) = _KidsProfile;
}

enum KidsEquipmentTag {
  diaperChangingFacility, // DIAPER_CHANGING_FACILITY – Wickelmöglichkeit vorhanden
  strollerFriendly,       // STROLLER_FRIENDLY – Kinderwagenfreundlich
  nursingFriendly,        // NURSING_FRIENDLY – Stillmöglichkeit vorhanden
  playArea,               // PLAY_AREA – Spielecke / Spielmöglichkeit
  childSeats,             // CHILD_SEATS – Kinderstühle vorhanden
  stepFreeAccess,         // STEP_FREE_ACCESS – Stufenloser Zugang
}
```

Auf SCREAMING_SNAKE_CASE-Werte aus der API mit `@JsonValue('…')` mappen (bestehendes Muster im Projekt verwenden). Unbekannte Tag-Werte dürfen das Parsen eines Spots nicht abbrechen – im Adapter wie bei Keywords defensiv bleiben: Ausfall eines einzelnen Spots loggen, Rest weiterverarbeiten (siehe `_mapSpots` in `api_curated_spot_adapter.dart`).

Gerätegenerierung wie immer danach:

```bash
dart run build_runner build --delete-conflicting-outputs
```

### 2.2 Adapter: Kids-Endpunkt

In `ApiCuratedSpotAdapter` (`api_curated_spot_adapter.dart`) eine neue Methode `getKidsSpots({KidsSpotsFilter? filter})` ergänzen. Ein einfaches Filter-Objekt (Freezed mit nullable Feldern) in der Domain ablegen:

```dart
class KidsSpotsFilter {
  final KidsLocationType? locationType; // null = egal
  final KidsAgeGroup? ageGroup;         // null = egal
  final bool onlyFree;
  final bool onlyBadWeatherTips;
}
```

Query-Aufbau:

```dart
final query = <String, dynamic>{};
if (filter.locationType != null) query['locationType'] = apiValueOf(filter.locationType!);
if (filter.ageGroup != null) query['ageGroup'] = apiValueOf(filter.ageGroup!);
if (filter.onlyFree) query['isFree'] = 'true';
if (filter.onlyBadWeatherTips) query['isBadWeatherTip'] = 'true';
```

Fehlerverhalten wie bei `getActiveSpots` / `searchSpots`: Fehler loggen und `[]` zurückliefern, keine Exception in die UI durchreichen.

### 2.3 Service/Provider

`DomainCuratedSpotService` bekommt eine Methode `getKidsSpots(filter)`. Für den Screen zusätzlich einen eigenen keepAlive-Provider für den Kids-Listen-State anlegen (getrennt vom allgemeinen Spot-State, damit die Karten-Liste nicht mit der gefilterten Kids-Liste kollidiert). Der Filter gehört als Provider-Parameter (family) oder Screen-State, der bei Änderung den Kids-Provider invalidiert.

### 2.4 Feature-Flags als eigene Domain

Neues, kleines Domain-Paket `lib/domains/feature_flags/` nach bestehendem Muster (wie `domains/curated_spot`):

- Entität `FeatureFlags` (Freezed) mit `communityEnabled` und `kidsSpotsEnabled`, `fromJson` mappt die verschachtelten Objekte (`community.isEnabled`, `kidsSpots.isEnabled`).
- Adapter `GET /feature-flags` über `ApiService`.
- Riverpod-Service (`keepAlive: true`), der die Flags einmal lädt und cached.

**Fallback-Regel (verbindlich):** Bei jedem Fehler (kein Netz, 5xx, Parse-Fehler) liefert der Service

```dart
const FeatureFlags(communityEnabled: true, kidsSpotsEnabled: false)
```

zurück und loggt den Fehler. Keine Exception in den Widget-Baum.

---

## 3. Navigation: Community-Tab durch Kids ersetzen

### 3.1 Wo entschieden wird

In `lib/presentation/app/app.dart` erzeugt `_getNavigationItems(...)` die Ziele, `_onItemTapped(...)` die Routen. Aktuell endet die Navigation bei allen Nutzergruppen auf `/community` (Business-User Index 3; eingeschränkte Nutzer Index 3; normale Nutzer Index 4).

Vorgehen:

1. In `build()` zusätzlich `ref.watch(featureFlagsProvider)` lesen.
2. Den letzten Tab bedingt austauschen:
   - `kidsSpotsEnabled == true` → Ziel mit Kids-Label (`l10n.navKids`, z. B. Emoji 🧒) und Tipp → `/kids`.
   - sonst → Community wie bisher → `/community`.
3. Serverseitig sind beide Flags unabhängig. Regel für die App (Ersatz-Verhalten): **Kids gewinnt.** Wenn die Redaktion Kids aktiviert, zeigt die App den Kids-Tab, auch falls `community` noch an ist. Die Community ist erst dann „ersetzt“, wenn die Redaktion `community` zusätzlich deaktiviert; die App muss dafür nicht erneut geändert werden.
4. Solange das Flag-Payload lädt oder fehlschlägt: Community-Tab anzeigen (Fallback, kein Flackern zu einem falschen Ziel beim Start).

### 3.2 Index-Fallen

`_onItemTapped` arbeitet mit harten Indizes, die sich je nach Nutzergruppe unterscheiden (Business/eingeschränkt: Tab 3; normal: Tab 4). Beim Austausch unbedingt den **letzten** Tab der jeweiligen Gruppe ändern und sonst nichts an der Indizierung verschieben. Empfehlenswert ist ein kleiner Zwischenschritt im bestehenden Code: das Ziel nicht an `index`, sondern an eine Ziel-ID binden (`sealed`/Enum für die Ziele). Wenn das zu invasiv ist, mindestens den Tausch an genau den drei Stellen (`_getNavigationItems` je Gruppe und `_onItemTapped` je Gruppe) konsistent durchführen und per Widget-Test absichern.

Business-User: Ob sie den Kids- statt des Community-Tabs bekommen, ist Produktentscheidung und **nicht** Bestandteil dieses Vertrags. Empfehlung: Gleiche Regel für alle Gruppen, damit es nur ein Navigationsverhalten gibt; abweichend nur, wenn bewusst entschieden.

### 3.3 Routen

Neue Datei `lib/presentation/app/router/kids_routes.dart`:

- `/kids` – Kids-Startscreen (Liste, siehe Abschnitt 4).
- `/kids/spot/:spotId` – Detailziel für Push-Deep-Link (Abschnitt 6): Lädt den Spot per `getSpotById(spotId)` und zeigt die Detailansicht.

In `shell_routes.dart` neben `communityRoute` zusätzlich `kidsRoute` eintragen. Die `communityRoute` bleibt unverändert registriert (siehe Leitplanke 2) – auch der Floating-Bar-Overlay (`floating_bar_overlay_routes.dart`, Präfix `/community/`) bleibt, wie er ist; für `/kids`-Unterseiten entsprechend ergänzen, falls dort Overlay-Verhalten nötig ist.

**Wichtig:** Die Detailroute `/kids/spot/:spotId` muss auch bei deaktiviertem Kids-Flag funktionieren (Push-Tap darf nicht ins Leere laufen). Nur Tab und Listen-Einstieg hängen am Flag, nicht die Detailroute.

---

## 4. Kids-Startscreen

Neues Feature-Verzeichnis `lib/presentation/features/kids/` mit:

- `kids_spots_screen.dart` – lädt per Provider die gefilterte Liste.
- Liste als Karten (Foto = erstes Bild, Name, Adresse, Kurzbeschreibung) – visuell an bestehenden Spot-Karten orientieren.
- Tap auf eine Karte öffnet den vorhandenen `showCuratedSpotPreviewBottomSheet(...)` (Map-Feature) bzw. zeigt die wiederverwendete `CuratedSpotPreviewContent`. Es ist **kein** neuer Detailscreen zu bauen; die Push-Route `/kids/spot/:spotId` nutzt dieselbe Content-Komponente in einem Scaffold.
- Pull-to-Refresh invalidiert den Kids-Provider.
- Leerzustände über neue l10n-Keys (kein Treffer für Filter, keine Kids-Spots vorhanden, Ladefehler mit Retry analog `NetworkErrorWidget`).

### Filterleiste

| UI-Element | Bindung |
|---|---|
| Segmentauswahl „Alle / Drinnen / Draußen“ | `locationType` = null / `INDOOR` / `OUTDOOR`. Kein eigenes `BOTH`-Segment – `BOTH`-Spots tauchen bei beiden auf. |
| Altersauswahl „Alle / 0–5 / 6+“ | `ageGroup` = null / `TODDLER` / `SCHOOL_CHILD` (API erlaubt nur eine Gruppe pro Aufruf; darum Segmentauswahl statt zwei unabhängiger Schalter) |
| Schalter „Nur kostenlos“ | `isFree=true` |
| Schalter „Schlechtwetter-Tipps“ | `isBadWeatherTip=true` |

Filteränderungen invalidieren den Kids-Provider und laden neu (keine Client-Filterung über die allgemeine Spot-Liste – die Sichtbarkeits- und Sortierregeln macht der Server).

Optional als Erweiterung: „Auf Karte zeigen“ je Spot über den bestehenden `mapCuratedSpotFocusProvider` analog zur Discover-Ansicht. Nicht erforderlich für den MVP.

### Anzeige der Kids-Daten im Detail

In der Spot-Detailansicht (`curated_spot_preview_bottom_sheet.dart`, `CuratedSpotPreviewContent`):

- Badge „Kids-Spot“, wenn `spot.isKidsSpot` ist.
- Chips für die Altersgruppen, die zutreffen („0–5 Jahre“, „ab 6 Jahren“).
- Markierungen „Kostenlos“ (`isFree`) und „Schlechtwetter-Tipp“ (`isBadWeatherTip`).
- Ausstattungs-Chips aus `kidsProfile.equipmentTags` mit lokalisierten Labels (Abschnitt 7). Rohe Enum-Werte niemals anzeigen.
- Die Beschreibung kommt weiterhin aus `descriptionMarkdown` – es gibt keinen eigenen Kids-Text.

### Website-Button

Im Detail zusätzlich die `websiteUrl` anbieten:

1. Wenn `spot.websiteUrl` gesetzt ist: Button „Website“ (beschriftet wie bisherige Link-Zeilen im Sheet), der die URL über das vorhandene `url_launcher`-Util öffnet.
2. Instagram bleibt bestehen; die Priorität der App: Website zuerst, Instagram danach.
3. Nur anzeigen, wenn Domain parsen und URL nicht leer – wie beim bestehenden Instagram-/Video-Zweig im Sheet.

---

## 5. Notification-Präferenz `newKidsSpots`

Der Versand erfolgt bereits serverseitig an Profile mit `newKidsSpots === true`; die App muss den Schalter anbieten und den Foreground-Empfang freischalten.

1. **Entität** `NotificationPreferences` (`domains/notification/domain/entities/notification_preferences.dart`): Feld `newKidsSpots` mit `@Default(false)` ergänzen, danach build_runner.
2. **Repository/Adapter** sind unverändert: Die Präferenzen laufen weiterhin über `PATCH /users/:id/profile` mit `{ "notificationPreferences": { … } }` (`api_notification_preferences_adapter.dart`). Keine neue Route.
3. **UI** `NotificationPreferencesField` (`presentation/shared/widgets/notification_preferences_field.dart`): neuer `SwitchListTile` „Neue Kids-Spots“ in einer eigenen Gruppe (z. B. „Spots“). Wichtig – die Schalter-Logik synchron halten:
   - `_updateGlobalToggle()`: `newKidsSpots` in die UND-Verknüpfung aufnehmen.
   - Globaler Toggle (an/aus): `newKidsSpots` mitschalten.
   - Die `backendChanged`/`needsUpdate`-Vergleiche in `didUpdateWidget` um `newKidsSpots` erweitern, sonst überschreibt der Screen den frisch geladenen Wert.
4. **Foreground-Freischaltung** in `DomainNotificationService.isNotificationTypeEnabled` (`domains/notification/application/notification_service.dart`):

```dart
case 'NEW_KIDS_SPOT':
  return preferences.newKidsSpots;
```

Sonst wird die Push im Vordergrund unterdrückt, obwohl der Nutzer sie aktiviert hat.

5. **Business-User** haben eigene Präferenzen (`BusinessUserNotificationPreferences`): Dort **kein** neues Feld, denn `NEW_KIDS_SPOT` geht nur an Nutzer-Profile.
6. Der bestehende Präferenz-Screen verlangt einen nicht-anonymen Login; das bleibt so und ist in Ordnung, weil Backend-Empfänger ohne gesetzten Toggle ohnehin nichts erhalten.

---

## 6. Push-Tap: Deep-Link in die Kids-Details

1. **Entität** `NotificationData` (`domains/notification/domain/entities/notification_data.dart`): Felder `spotId` und `spotName` ergänzen, danach build_runner.
2. **Navigator** `NotificationNavigator.handleNotificationTap` (`presentation/navigation/notification_navigator.dart`):

```dart
case 'NEW_KIDS_SPOT':
  _navigateToKidsSpot(data.spotId);
```

mit `_navigateToKidsSpot` analog `_navigateToEvent`:

```dart
void _navigateToKidsSpot(String? spotId) {
  if (!_hasRequiredId(spotId, 'spotId')) return;
  _safePush('/kids/spot/$spotId', 'kids spot');
}
```

Gilt für alle drei Eingangswege, die schon in `DomainNotificationService` verdrahtet sind: Foreground (`onMessage`), Öffnen aus dem Hintergrund (`onMessageOpenedApp`) und Kaltstart (`getInitialMessage`). Es ist dafür keine neue Infrastruktur zu bauen.
3. **Zielroute** `/kids/spot/:spotId` (Abschnitt 3.3): Spot über `DomainCuratedSpotService.getSpotById(id)` laden und die bestehende Detail-Komponente anzeigen. Fehler/404 → Fehlermeldung mit Zurück-Button, kein Absturz (der Spot kann inzwischen deaktiviert oder gelöscht worden sein).

---

## 7. Lokalisierung

Neue Keys in `lib/l10n/app_de.arb` und `lib/l10n/app_en.arb` anlegen und generieren:

```bash
flutter gen-l10n
```

Vorschläge (Namen an bestehende Konventionen anlehnen):

| Key | Deutsch | Englisch |
|---|---|---|
| `navKids` | Kids-Spots | Kids Spots |
| `kidsTitle` | Für Kinder | For kids |
| `kidsFilterIndoor` | Drinnen | Indoor |
| `kidsFilterOutdoor` | Draußen | Outdoor |
| `kidsFilterAll` | Alle | All |
| `kidsFilterToddler` | 0–5 Jahre | Ages 0–5 |
| `kidsFilterSchoolChild` | Ab 6 Jahren | Ages 6+ |
| `kidsFilterOnlyFree` | Nur kostenlos | Free only |
| `kidsFilterBadWeather` | Schlechtwetter-Tipps | Bad-weather tips |
| `kidsBadgeFree` | Kostenlos | Free |
| `kidsBadgeBadWeather` | Schlechtwetter-Tipp | Bad-weather tip |
| `kidsAgeToddlerBadge` | 0–5 Jahre | Ages 0–5 |
| `kidsAgeSchoolBadge` | Ab 6 Jahren | Ages 6+ |
| `kidsEquipmentDiaperChanging` | Wickelmöglichkeit | Changing facilities |
| `kidsEquipmentStrollerFriendly` | Kinderwagenfreundlich | Stroller friendly |
| `kidsEquipmentNursingFriendly` | Stillmöglichkeit | Nursing friendly |
| `kidsEquipmentPlayArea` | Spielecke | Play area |
| `kidsEquipmentChildSeats` | Kinderstühle | Child seats |
| `kidsEquipmentStepFreeAccess` | Stufenloser Zugang | Step-free access |
| `kidsEmptyNoSpots` | Noch keine Kids-Spots verfügbar | No kids spots yet |
| `kidsEmptyNoFilterMatch` | Keine Spots für diese Filter | No spots match these filters |
| `kidsSpotWebsite` | Website | Website |
| `notificationPrefKidsSpotsTitle` | Neue Kids-Spots | New kids spots |
| `notificationPrefKidsSpotsSubtitle` | Push, wenn ein neuer Spot für Kinder erscheint | Push when a new spot for kids appears |

Generated Dateien (`app_localizations*.dart`) nicht von Hand ändern.

---

## 8. Tests und Gate-Checks

Bestehende Teststrukturen erweitern (keine BDD-Quarantäne-Dateien anfassen, siehe `AGENT_GUIDE.md`):

| Testdatei | Fälle |
|---|---|
| `test/domains/curated_spot/curated_spot_entity_test.dart` | `fromJson` mit `kidsProfile` (Werte und Tag-Mapping), ohne Kids-Felder (Defaults: Profil `null`, `isKidsSpot` false), unbekannter Tag-Wert |
| Adapter-Tests (analog zu bestehenden Adapter-Tests) | Kids-Query wird korrekt gebaut (nur gesetzte Filter, `true`-Strings), Fehler → leere Liste |
| Provider-Test Feature-Flags | Fehlerpfad liefert Fallback (Community an, Kids aus) |
| Widget-Test Hauptnavigation | Flag Kids an → Kids-Tab und Route `/kids`; aus → Community-Tab; Ladezustand → Community |
| Kids-Screen-Test | Filterwechsel löst neue Anfrage mit den richtigen Parametern aus; Leerzustände |
| `test/presentation/navigation/notification_navigator_test.dart` | `NEW_KIDS_SPOT` mit ID navigiert zu `/kids/spot/<id>`; ohne ID keine Navigation, kein Crash |
| NotificationPreferencesField-Test | `newKidsSpots` rendert, schaltet, ist im Global-Toggle enthalten |

Abschluss wie im App-Repo üblich:

```bash
dart run build_runner build --delete-conflicting-outputs
flutter gen-l10n
flutter analyze --no-fatal-warnings --no-fatal-infos
dart format --set-exit-if-changed lib test
./scripts/run_gate_tests.sh
```

---

## 9. Einführungsreihenfolge (Rollout)

1. Backend ist bereits live-tauglich: Flags existieren mit `community = true`, `kids-spots = false`; Kids-Endpunkt und Push sind aktiv, solange keine Spots kids-sichtbar sind, passiert nichts.
2. App-Release **mit** Flag-Auswertung, Kids-Screen, Präferenz-Schalter und Deep-Link ausrollen. Verhalten für alle Nutzer unverändert (Community-Tab), weil Kids noch aus ist.
3. Redaktion qualifiziert erste Spots im Admin-FE (Kids-Profil + Foto + Aktivieren).
4. Umschalten im Admin-FE: `kids-spots = true` setzen. App zeigt den Kids-Tab (Kids gewinnt, siehe 3.1.3).
5. Wenn die Community endgültig ersetzt werden soll: `community = false` setzen. Community-Routen und Push-Ziele in der App bleiben erreichbar.

Ein App-Release ohne Flag-Auswertung darf nach Schritt 4 nicht mehr die einzige installierte Version sein, sonst sehen alte Clients weiter die Community (erwartbar und unkritisch) – das Kids-Feature ist für sie schlicht nicht vorhanden.

---

## 10. Abnahmecheckliste

- [ ] Mit `kids-spots = false` sieht die App aus wie bisher (Community-Tab).
- [ ] Mit `kids-spots = true` erscheint der Kids-Tab an derselben Position, bei allen Nutzergruppen korrekt indiziert.
- [ ] Kids-Liste lädt, Filter wirken serverseitig (Stichprobe: `INDOOR` zeigt einen `BOTH`-Spot).
- [ ] Spot-Details zeigen Alters-, Kostenlos-, Schlechtwetter- und Ausstattungs-Angaben sowie Website vor Instagram.
- [ ] Push mit aktivierter `newKidsSpots`-Präferenz kommt im Vordergrund an und öffnet per Tap die Spot-Details (alle drei Wege: Vordergrund, Hintergrund, Kaltstart).
- [ ] Bei deaktivierter Präferenz wird die Push im Vordergrund unterdrückt.
- [ ] Direct-Chat- und Poll-Pushes funktionieren weiterhin (Community-Routen intakt).
- [ ] Bei abgeschaltetem Backend (Flugmodus-Test des Flag-Endpunkts) startet die App mit Community-Tab.
- [ ] `flutter analyze`, Format-Check und `./scripts/run_gate_tests.sh` sind grün.

---

## 11. Nicht Teil dieser Integration

- Keine Änderung an den Community-Screens oder deren Routen.
- Kein Entfernen der Community-Features (Chatrooms, Direct Chats, Polls, Jobs, Kalender) – sie werden nur nicht mehr über den Haupttab verlinkt, solange Kids ersetzt.
- Keine eigene Filter-Logik für Ausstattungs-Tags im Client (Backend liefert sie nur zur Anzeige).
- Kein App-seitiges Caching der Flags über den Provider hinaus. Das Backend invalidiert seinen Cache beim PATCH, ein Umschalten ist also serverseitig sofort wirksam; bis es in einer laufenden App sichtbar wird, hängt allein am sitzungsweiten Provider – bei Bedarf Provider beim App-Resume invalidieren.

