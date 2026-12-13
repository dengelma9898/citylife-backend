# Citylife / Nürnbergspots

Kuratierte Orte und Angebote in Nürnberg für die App. Dieses Glossar hält die fachlichen Begriffe fest — keine Implementierungsdetails.

## Language

**Curated Spot**:
Ein von der Redaktion gepflegter, dauerhafter Ort mit fester Adresse. Keine datierte Veranstaltung.
_Avoid_: Location, Place, POI

**Kids Spot**:
Ein Curated Spot, der für den Besuch mit Kindern geeignet ist und ein Kids-Profil mit den vier Eltern-Filtern trägt. Kein eigener Ort-Typ, sondern eine Qualifizierung eines Curated Spot.
_Avoid_: Kinderort, Familienerlebnis (als Entitätsname)

**Kleinkind**:
Altersgruppe 0 bis einschließlich 5 Jahre für die Eignung eines Kids Spot.
_Avoid_: Baby, Vorschulkind

**Schulkind**:
Altersgruppe ab 6 Jahren (nach oben offen) für die Eignung eines Kids Spot. Ein Kids Spot kann gleichzeitig für Kleinkind und Schulkind geeignet sein.
_Avoid_: Kind (alleinstehend, zu ungenau)

**Kostenlos**:
Ein Kids Spot ist kostenlos, wenn der Eintritt für alle Parteien (Kinder und Begleitpersonen) frei ist. Vor Ort erwarteter Konsum (z. B. im Kindercafé) wird dabei nicht betrachtet.
_Avoid_: Gratis (als Feldname), kostenfrei

**Schlechtwetter-Tipp**:
Ein redaktionelles Siegel für Kids Spots, die sich bei schlechtem Wetter besonders lohnen. Unabhängig von Indoor/Outdoor — auch ein überdachter Outdoor-Spot kann ein Schlechtwetter-Tipp sein.
_Avoid_: Regentipp, Indoor (als Synonym)

**Neuer Kids Spot**:
Ein Kids Spot, der erstmals in der Kids-Ansicht sichtbar wird — unabhängig davon, ob das durch Anlegen, Aktivieren, nachträgliches Kids-Profil oder das erste Foto geschieht. Gilt pro Spot nur einmal; ein erneut sichtbar werdender Spot ist kein neuer Kids Spot.
_Avoid_: Reaktivierter Kids Spot (als „neu")

**Kids-Ausstattung**:
Ein aus einer kontrollierten, festen Liste vergebenes Merkmal eines Kids Spot (z. B. Wickelmöglichkeit, kinderwagenfreundlich, Stillmöglichkeit, Spielecke, Kinderstühle, stufenloser Zugang). Dient der Anzeige, nicht der Filterung.
_Avoid_: Ausstattungsfilter, freies Schlagwort

**Location Type (Indoor / Outdoor)**:
Physische Beschaffenheit eines Kids Spot mit genau einem der Werte Indoor, Outdoor oder Both (beides, z. B. Tiergarten mit Tropenhaus).
_Avoid_: Venue Type

**Redaktionsbewertung**:
Eine von der Redaktion vergebene Bewertung eines Curated Spot auf der Skala von 1 bis 5, die jederzeit geändert oder entfernt werden kann.
_Avoid_: Editorial Review, Admin-Review

**Nutzerbewertung**:
Eine einmalige Bewertung eines aktiven Curated Spot durch eine Nutzerin oder einen Nutzer auf der Skala von 1 bis 5, getrennt von Business-Reviews; auf dem Spot werden Durchschnitt und Anzahl aggregiert.
_Avoid_: Review, Spot-Review, Bewertung (alleinstehend, da mehrdeutig mit Redaktionsbewertung)

**Feature Flag**:
Ein schaltbares Produkt-Feature, über das Clients steuern, welche Funktionen sichtbar sind, und das bei Bedarf zusätzlich serverseitig durchgesetzt oder ab einem Startdatum freigeschaltet wird.
_Avoid_: Feature Status, Feature Settings, Feature Gate

**Event**:
Eine zeitlich begrenzte Veranstaltung in Nürnberg (mit konkreten Zeitfenstern oder Monatsangabe), im Gegensatz zum dauerhaften Curated Spot.
_Avoid_: Veranstaltung (als Entitätsname), Termin, Spot

**Event-Freigabe**:
Der Moderationsstatus eines Events — entweder aktiv (öffentlich sichtbar, inkl. direkt von Admins angelegter Events und Altbeständen ohne expliziten Status) oder ausstehend (eingereicht und erst nach redaktioneller Freigabe sichtbar).
_Avoid_: Event-Status (alleinstehend, da mehrdeutig mit dem zeitlichen Verlauf vergangen/laufend/zukünftig)

**City Pass**:
Der digitale Vorteilspass der App, mit dem Nutzerinnen und Nutzer bei teilnehmenden Partnerbetrieben Vorteile einlösen können.
_Avoid_: Nürnberg-Pass, Kundenkarte, Gutschein

**Pass-Scan**:
Ein bei einem Partnerbetrieb erfasster Scan eines City Pass mit eingelöstem Vorteil, Zeitpunkt sowie optional Preis und Personenzahl; doppelte Erfassungen desselben Scans werden nicht mehrfach gezählt.
_Avoid_: Customer Scan (als Nutzer-Historie), Check-in, Einlösung

**Pass-Statistik**:
Die zeitraumbezogene Nutzungsauswertung der Pass-Scans einer Nutzerin oder eines Nutzers (aktueller Monat oder aktuelles Jahr) inklusive Nutzungsanzahl und der jüngsten Scans.
_Avoid_: Pass-Report, Scan-Statistik, Benefit-Historie

**Offene Kontaktanfrage**:
Eine Kontaktanfrage, auf die noch keine Admin-Antwort erfolgt ist (einschließlich Altbeständen ohne explizite Antwort-Markierung) — unabhängig davon, ob sie separat als bearbeitet markiert wurde.
_Avoid_: Unbearbeitete Anfrage (alleinstehend, da mehrdeutig mit dem Bearbeitet-Status)
