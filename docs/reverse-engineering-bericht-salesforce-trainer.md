# Reverse-Engineering-Bericht: Salesforce-Zertifizierungs-Trainer

**Prüfstand:** 28. November 2026 · Branch `main` · Commit `8132383` („Improve quiz guidance, exam navigation, and progress labels")
**Untersuchter Gegenstand:** Quellbaum `sfz_app/` und ausgeliefertes `sfz_app.zip`
**Vorgängerbericht:** [tiefenanalyse-salesforce-trainer.md](tiefenanalyse-salesforce-trainer.md) (26.11.2026, Commit `355cf3b`)

## 1. Methode und Nachweise

Der Bericht baut auf vier Beinen:

- **REA-Inspektion des ZIP-Artefakts.** `inspect_artifact` auf `sfz_app.zip` lieferte einen Graphen mit 36 Knoten; die Summary-Ansicht ist unter `ev_a6b3f10c14c03dae40cf72aa310fa75191e171485a6333cbd94becf506959e43` abrufbar (Eltern-Evidence `ev_9376ab8dff068b96be0bebd9d799b7b61f2fbfe80bfaeb588911db8c22e8afb0`).
- **REA-Browser-Szenarien** gegen `python3 serve.py` auf `http://127.0.0.1:8000` (headless Chrome). Ein Lauf bestätigte Onboarding → Pfadauswahl Foundations → Dashboard mit Navigation (Evidence `ev_8010806ea607e54a657755cdca0bdcf41150e0bfd53449f3f54d8f52d6c81279`). Ein zweiter Lauf spielte eine komplette Mini-Prüfung und kam bei reiner „immer erste Option“-Strategie auf 10/10 (Evidence `ev_628b1372…`, siehe Befund P0-1).
- **Automatische Tests.** `node --test tests/*.mjs`: 22/22 grün (84 ms).
- **Inhalts- und Code-Audit.** Direkte Zählungen über `sfz_app/data/*.json`, Lesen aller JS-Module und Vergleich mit dem Vorgängerbericht.

**Auslieferungsparität:** Alle 35 Dateien im ZIP sind bytegenau identisch mit dem Arbeitsbaum (`.DS_Store` ausgenommen). SHA-256 des ZIP: `c7267162d967705cbbbb88ce6c6c8fe3e0b69101e486729589041f91cf2087af`.

## 2. Architektur in Kürze

Framework-freie Vanilla-JS-App, ES-Module, kein Build-Schritt. `index.html` lädt `app.js`; ein Hash-Router wählt zwischen acht Ansichten (Onboarding, Dashboard, Lernen, Prüfung, Glossar, Prüfungsenglisch, Fortschritt, Einstellungen). Inhalte kommen aus sieben lokalen JSON-Dateien, Fortschritt und Aktivitätsprotokoll aus IndexedDB (`salesforce-trainer-db`), Einstellungen aus LocalStorage. `serve.py` liefert die App mit `Cache-Control: no-store` und bindet fest an `127.0.0.1`.

## 3. Stärken

### 3.1 Technische Solidität

- **Keine Abhängigkeiten, kein Build.** Reines HTML/CSS/JS. Das eliminierte eine ganze Fehlerklasse (Dependencies, Toolchain, Browser-Support durch Transpiler).
- **Sichere DOM-Ausgabe.** `el()` in [utils.js](../sfz_app/js/utils.js#L5) setzt Inhalte ausschließlich über `textContent`/`createElement`; kein `innerHTML` mit Nutzerdaten. Content Security Policy in [index.html](../sfz_app/index.html#L6) beschränkt auf `default-src 'self'`.
- **Validierter Import.** [exportImport.js](../sfz_app/js/exportImport.js#L46) prüft Export-Version, Trainer-Kennung, Katalog-IDs, Datums- und Wertebereiche jeder Progress-/Activity-Zeile, bevor etwas geschrieben wird. Leere oder fremde Sicherungen werden abgelehnt, Settings-only-Exporte sind vorgesehen.
- **Atomare Schreibzugriffe.** `updateLearningData` und `replaceLearningData` in [db.js](../sfz_app/js/db.js#L67) schreiben Fortschritt und Aktivitätsereignis in einer einzigen IndexedDB-Transaktion. Ein `submission:`-Receipt pro `submissionId` macht Wiederholungen idempotent (Z. B. `exam:<sessionId>`), sodass eine Unterbrechung zwischen Commit und Entwurfslöschung keine Doppelzählung erzeugt.
- **Saubere Migration.** Einmalige Übernahme aus der alten kombinierten App (`sfz-app-db`) läuft transaktional mit Marker; parallele Tabs übernehmen nur einmal ([db.js](../sfz_app/js/db.js#L144)).

### 3.2 Lernlogik

- **SM-2 sauber umgesetzt.** [sm2.js](../sfz_app/js/sm2.js) bildet (Korrektheit, Sicherheit) auf Qualität ab, behandelt „Sprachfehler, nicht Fachfehler“ als Intervallschutz und speichert fällige Fehler mit `relearn`/Folgetag.
- **Eine Fälligkeitsquelle.** `dueForPath`/`dueItems` in [learning.js](../sfz_app/js/learning.js#L7) liefert Dashboard und Lerneinheit dieselbe Aufgabenmenge, inklusive älterer „später“-Markierungen ohne Datum. Der P1-Befund des Vorgängerberichts (Dashboard zeigte Fälliges, Einheit übersprang es) ist behoben.
- **Kalenderkorrektheit.** Wochen- und Fälligkeitslogik rechnet mit lokalen Kalendertagen statt 24-Stunden-Blöcken ([weeklyPlan.js](../sfz_app/js/weeklyPlan.js#L13), [utils.js](../sfz_app/js/utils.js)); Tests decken Mitternacht, Zeitumstellung und Plan-Ende ab.
- **Sitzungsentwürfe mit Multi-Tab-Schutz.** Tägliche Einheit und Mini-Prüfung persistieren Entwürfe in `localStorage` mit `sessionId`, `ownerId`, `revision`; ein zweiter Tab erkennt die Überschreibung über `storage`-Events und stoppt sauber statt zu löschen ([sessionDrafts.js](../sfz_app/js/sessionDrafts.js), [learn.js](../sfz_app/js/views/learn.js#L100), [quiz.js](../sfz_app/js/views/quiz.js#L783)). Der alte Befund „zweiter Tab kann laufende Prüfung löschen“ ist damit erledigt.
- **Prüfungsmodus korrigiert.** Die Mini-Prüfung ([quiz.js](../sfz_app/js/views/quiz.js#L1066)) schreibt nur beantwortete Fragen, mit echten Bearbeitungszeiten und ohne erfundene Sicherheitswerte; unbeantwortete Fragen zählen in der Anzeige, werden aber nicht als „falsch“ in den Lernstand geschrieben. Auswahl nach Exam-Domain-Gewichten mit Auffüllen ([selectExamItems](../sfz_app/js/views/quiz.js#L674)), mehrteilige Passagen werden vollständig aufgeteilt ([expandExamItems](../sfz_app/js/views/quiz.js#L698)).
- **Verlassen ist abgesichert.** Aktive Mini-Prüfung fragt beim Route-Wechsel und Hash-Navigation per `confirmDialog` nach; Timer und Listener werden über `AbortController`/`stop()` aufgeräumt ([app.js](../sfz_app/app.js#L94), [quiz.js](../sfz_app/js/views/quiz.js#L947)).

### 3.3 Fortschritt und Motivation

- **Transparente Soll-Ist-Logik.** Wochenplan mit drei Metriken (neue Vokabeln, Wiederholungen, Reading), Wochenrückblick mit Regel-Empfehlung, kumulierter Monatsmeilenstein und „Plan-Status: Im Plan / X Tage Aufholbedarf“ ([weeklyPlan.js](../sfz_app/js/weeklyPlan.js)).
- **Ehrliche Kennzahlen.** Fortschrittsseite trennt Übungsformate, zeigt Domain-Abdeckung nach offizieller Gewichtung und schwächste Domains als direkte Übungslinks. Die „Lernreifeanzeige ist ein Indikator, keine Bestehensgarantie“-Formel steht sichtbar ([progress.js](../sfz_app/js/views/progress.js#L162)).
- **Altdaten werden aussortiert.** Statistikwerte aus der Zeit des alten Prüfungsbugs (fester Confidence 3, keine Zeit, kein Modus) werden in der Durchschnittsbildung herausgefiltert ([progress.js](../sfz_app/js/views/progress.js#L25)).

### 3.4 Inhalt und Prüfungstreue

- **Gewichte stimmen.** `exam-domains.json` summiert je Zertifizierung auf exakt 100 % und deckt sich mit den offiziellen Guides; ein Test erzwingt das dauerhaft.
- **Umfang über MVP.** 240 Vokabeln, 110 Definitionen, 190 Fragen (168 Single-, 22 Multiple-Select), 95 Reading-Passagen mit 95 Teilfragen, 30 Praxisaufgaben. Jede Frage hat vier Optionen, deutsche Übersetzung, Erklärung und Signalwort-Analyse.
- **Prüfungsfakten stimmen aktuell.** Onboarding nennt 40/60 Fragen, 70/105 Minuten, 62 %/68 % Bestehensgrenze, 75/200 USD Gebühr, bis zu fünf ungewertete Fragen, keine formale Voraussetzung, sechs Monate Administrationsempfehlung ([onboarding.js](../sfz_app/js/views/onboarding.js#L86)). Der Widerspruch aus dem Vorgängerbericht („Administrator setzt Foundations-Voraussetzung voraus“) ist aus dem Text entfernt.

### 3.5 Bedienbarkeit und Betrieb

- **Barrierefreiheit überdurchschnittlich.** Skip-Link, `lang`-Attribute auf englischen Inhalten, `fieldset`/`legend` für Antwortgruppen, `aria-pressed`/`aria-current`, Tastaturkürzel 1–9, D, S, Enter, Pfeile, Fokusmanagement nach jedem Schritt ([itemRenderer.js](../sfz_app/js/itemRenderer.js#L129), [quiz.js](../sfz_app/js/views/quiz.js#L887)).
- **Startskripte stimmen mit Server überein.** `serve.py` bindet an `127.0.0.1`; macOS- und Windows-Skripte verweigern den Start bei belegtem Port 8000 statt still auf einen anderen Port zu wechseln, was den origin-gebundenen Lernstand schützt.
- **Tests laufen ohne Installation.** 22 Node-Tests decken Content-Integrität, Datumsgrenzen, Wochenplan, SM-2, Fälligkeit, Import-Validierung, Prüfungsauwahl und Session-Entwürfe ab.

## 4. Schwächen

### P0 · Richtige Antwort steht immer an derselben Position

In `questions.json` ist bei **allen 168 Single-Choice-Fragen** die richtige Option der Index 0, bei **allen 22 Multiple-Select-Fragen** die Indizes 0 und 1. Bei den 95 Reading-Passage-Teilfragen dasselbe: 94× `{0}`, 1× `{0,1}`. Vokabeln und Definitionen werden beim Rendern gemischt (`restoreOptionOrder` in [itemRenderer.js](../sfz_app/js/itemRenderer.js#L54)), Szenariofragen dagegen nicht: `renderQuestion` und die Mini-Prüfung geben `q.options` in gespeicherter Reihenfolge aus.

**Beobachtung:** Ein REA-Browserlauf beantwortete die komplette Mini-Prüfung nur durch Klicken der jeweils ersten Option und erreichte 10/10 (Evidence `ev_628b1372…`). Das ist kein theoretisches Problem: Jede Mini-Prüfung, jeder Exam-Wiederholungslauf und jeder SM-2-Eintrag auf diese Weise verfälscht Trefferquote, Domain-Abdeckung, Schwachpunktanalyse und Wochenziele. Der „Lernindikator“ misst dann die Klickstrategie statt des Wissens.

**Abnahmetest:** Nach Fix darf ein Testlauf, der immer Option A wählt, keine signifikant über Zufall liegende Trefferquote erreichen; ein Content-Test prüft eine näherungsweise Gleichverteilung der `correct`-Positionen über alle Fragen und Teilfragen.

### P1 · Kein automatisierter Browser- oder E2E-Test

Die 22 Node-Tests prüfen Logik und Daten, nicht die laufende App. Onboarding, Navigation, Prüfungsablauf, Import-Dialog und Multi-Tab-Verhalten wurden nur in manuellen REA-Läufen geprüft. Es gibt keine CI-Pipeline; ein `package.json` oder Test-Runner für den Browser fehlt.

### P1 · Lernstand ist an einen einzelnen Browser und eine feste Origin gebunden

Fortschritt liegt in IndexedDB des jeweiligen Browserprofils unter `http://127.0.0.1:8000`. Geräte- und Browserwechsel laufen ausschließlich über manuellen JSON-Export/-Import. Port 8000 ist fest verdrahtet: Ist er belegt, müssen Nutzer den Konflikt selbst lösen; ein Wechsel auf `localhost` oder `127.0.0.1` (beides auflösbare, aber unterschiedliche Origins) oder ein anderer Port erzeugt einen leeren Lernstand. `serve.py` lauscht nur auf IPv4-Loopback, die Skripte öffnen aber `http://localhost:8000` — auf Systemen, die `localhost` zuerst auf `::1` auflösen, kann der erste Verbindungsversuch fehlschlagen.

### P1 · Prüfungsfakten sind hardcodiert und ungetestet

Dauer, Fragenzahl, Bestehensgrenze, Gebühren und Guide-Links stehen als Konstanten in [onboarding.js](../sfz_app/js/views/onboarding.js#L7). Ändert Salesforce Gebühren oder Formate, driftet die App still. Ein Content-Test analog zum Gewichtungs-Test fehlt.

### P1 · Inhaltsmenge und -formate für ein 12-Wochen-Ziel knapp

- 285 prüfungsrelevante Fragen (190 + 95 Teilfragen) für drei Monate Vorbereitung; bei 10 Fragen pro Mini-Prüfung wiederholen sich dieselben Items schnell, was die Aussagekraft der Statistik drückt.
- Nur 23 von 285 prüfungsrelevanten Aufgaben sind Multiple-Select (8 %); die echte Prüfung mischt Formate stärker.
- 95 Passagen enthalten je genau eine Teilfrage; die Mehrteil-Logik im Code ist ungenutzt.
- Schwer-Anteil gering: 11 von 190 Fragen `hard`, 6 von 95 Passagen `hard`. Für B2-Leseverständnis ist das dünn.
- `questions.json` hat kein `scenario`-Feld; die Situation steckt im `questionText`-String. Teilfragen der Passagen tragen kein `difficulty`-Feld (bleibt `None`), was Filter und künftige Auswertungen erschwert.
- Ein Teilfragentext („What should the administrator configure to meet this requirement?“) kommt in 7 Passagen identisch vor; die Szenarien unterscheiden sich, aber der generische Stamm ist ein Redaktionskandidat.

### P2 · Kleinere Punkte

- **README-Testbefehl unvollständig.** [README.md](../README.md#L34) nennt nur `node --test tests/trainer.test.mjs`; `tests/content.test.mjs` läuft damit nicht mit. `node --test tests` schlägt fehl (Modulauflösung), dokumentiert ist der funktionierende Aufruf `node --test tests/*.mjs` nirgends.
- **Repo-Hygiene.** `.DS_Store` liegt im Arbeitsbaum, `united-logo4.jpeg` (1,7 MB) im Repo-Root wird von der App nicht referenziert.
- **Practice Tasks ohne Zustand.** Die 30 Praxisaufgaben erscheinen nur als Einmalvorschlag in der Runden-Zusammenfassung; Erledigt-Markierung und Plan-Anrechnung fehlen (Wochenplan zählt ohnehin nur Vokabeln/Wiederholungen/Reading).
- **Keine Inhaltsversionierung.** Content-Updates erfordern Dateiaustausch; es gibt keinen Versionsstempel oder Changelog in den JSONs.

## 5. Abgleich mit dem Vorgängerbericht

| Befund (26.11., Commit `355cf3b`) | Status heute |
|---|---|
| P1: Fällige Fehler fehlen in der Lerneinheit | Behoben — `dueForPath` speist Dashboard und Einheit aus derselben Menge; `allLearnableContent` enthält jetzt auch `questions` |
| P1: Mini-Prüfung verfälschte Statistiken (feste Sicherheit 3, keine Zeit, offene Fragen als falsch) | Behoben — nur beantwortete Fragen werden gespeichert, echte Zeiten, kein Fake-Confidence; Altwerte werden in der Statistik gefiltert |
| P1: Timer lief im Hintergrund weiter / keine Bestätigung beim Verlassen | Behoben — Entwurfs-Persistenz, `confirmAbandon`, `AbortController`, Multi-Tab-Revision |
| P1: Import konnte Lernstand mit leerer Sicherung ersetzen | Behoben — Validierung, Vorschau mit Zählern, Bestätigungsdialog, atomarer Tausch |
| P2: „Später wiederholen“ ohne Termin | Behoben — `markForReview` setzt `nextReviewDate` auf morgen, `dueItems` zählt flag-basierte Fälligkeit |
| P2: Datums-/Kalendergrenzen (Mitternacht, Zeitumstellung, Woche 13) | Behoben — lokale Kalendertage, `getCurrentWeekNumber` ohne 12er-Kappe, Tests |
| P2: Startskripte ohne Loopback-Bindung | Behoben — `serve.py` bindet `127.0.0.1` |
| P2: Tastaturfokus, Datei-Input, Sprunglink, Dokument-Sprache | Weitgehend behoben — native Radio/Checkbox-Inputs, `focusContent`, sichtbarer Import-Button, `lang`-Attribute, Skip-Link auf `#app` |
| P2: Ladefehler beim Start blieb unsichtbar | Behoben — `showBootError` mit Retry ([app.js](../sfz_app/app.js#L201)) |
| Offene Items: Safari/Firefox, Mobile, Screenreader, Windows-Start, Vollprüfung aller Ansichten | Weiter offen — nur Chromium desktop geprüft |

Neu im aktuellen Stand ist der P0-Befund zur Antwortposition; der Vorgängerbericht hatte die Datenverteilung nicht geprüft.

## 6. Empfohlene Reihenfolge

| Prio | Arbeit | Abnahmekriterium |
|---|---|---|
| 1 | Antwortpositionen in `questions.json` und den Passage-Teilfragen mischen; zusätzlich `renderQuestion`/Mini-Prüfung die Optionen pro Sitzung shuffeln (Draft-sicher wie bei Vokabeln). Content-Test für Positionsverteilung ergänzen. | „Immer A“-Strategie erreicht maximal Zufallsniveau; Positionsverteilung über alle 285 Aufgaben näherungsweise gleichverteilt; Draft-Wiederherstellung respektiert die Session-Reihenfolge. |
| 2 | Browser-E2E-Smoke-Check automatisieren (z. B. Playwright-Skript: Onboarding → Einheit → Mini-Prüfung → Export/Import) und an `node --test` andocken oder als dokumentiertes Skript ablegen. | Ein Befehl reproduziert die drei REA-Szenarien; ein Positions-Bias-Regressionstest läuft im Browser. |
| 3 | Prüfungsfakten in eine Datenquelle (`exam-facts.json` oder exam-domains) auslagern und per Test gegen die Guide-Links/Standdatum absichern. | Onboarding liest Fakten aus Daten; Test schlägt bei Abweichung fehl. |
| 4 | Inhalt ausbauen: mehr `hard`-Items, Multiple-Select-Quote anheben, mehrteilige Passagen befüllen, `scenario`-Feld für Fragen einführen, `difficulty` für Teilfragen ergänzen. | Content-Audit zeigt ≥15 % hard, ≥15 % Multiple-Select, ≥10 mehrteilige Passagen. |
| 5 | README-Testbefehl korrigieren (`node --test tests/*.mjs`), `.DS_Store` und ungenutztes Logo aus dem Repo entfernen oder ignorieren. | Dokumentierter Befehl läuft alle Tests; `git status` sauber. |
| 6 | Optional: Serve-Skript auf `localhost`+`127.0.0.1` Dual-Bind oder dokumentierten Fallback; Hinweis im README, dass Origin-Wechsel den Lernstand trennt. | Start per Doppelklick und per `localhost`/`127.0.0.1` zeigt denselben Lernstand oder die Doku benennt die Grenze klar. |

## 7. Grenzen dieser Analyse

Geprüft wurde der aktuelle Code- und Datenstand in Chromium (headless, macOS). Safari, Firefox, echte Mobilgeräte, Screenreader und der Windows-Startpfad bleiben ungetestet. Die fachliche Richtigkeit der 665 Inhalte wurde stichprobenartig, nicht vollständig geprüft; der Urheberrechts- und „keine Exam-Dumps“-Anspruch beruht auf der im Code sichtbaren provenance-Deklaration und synthetischen Szenarien. REA-Graphen haben bei dynamischen ES-Modul-Aufrufen Teilabdeckung; die Architekturbewertung nutzt deshalb zusätzlich direkt gelesene Module.

## 8. Umsetzungsstand (28.11.2026, nach dem Bericht)

Alle Befunde wurden nach dem Bericht bearbeitet; die inhaltliche Content-Erweiterung (harte Items, mehr Multiple-Select, mehrteilige Passagen) läuft separat.

| Befund | Umsetzung |
|---|---|
| P0 Antwortpositions-Bias | Daten neu verteilt (Single-Choice 42/42/42/42 je Position, Multiple-Select über alle sechs Paare), `renderQuestion` und Mini-Prüfung mischen Optionen pro Sitzung mit Draft-Persistenz, Ergebnisübersicht zeigt dieselbe Reihenfolge. Neuer Content-Test „Richtige Antworten sind über die Optionspositionen verteilt“ in `tests/content.test.mjs`. |
| P1 Kein Browser-E2E-Test | `tests/e2e/smoke.mjs` mit Playwright/Chromium: Onboarding → Einheit → Mini-Prüfung → Export → Import. `npm run test:e2e`, Setup in README dokumentiert. Lauf erfolgreich verifiziert. |
| P1 Prüfungsfakten hardcodiert | In `data/exams.json` ausgelagert, Onboarding liest zur Laufzeit, Content-Test prüft Felder und Guide-Domäne. |
| P1 Origin/Port-Grenze | Kein Code-Defekt, aber dokumentiert: FAQ-Einträge zu `localhost` vs. `127.0.0.1`, Port-Konflikt und Herkunft des Lernstands in `sfz_app/README.md`. |
| P1 Inhaltsmenge/-formate | An Passage-Teilfragen `difficulty` ergänzt (vererbt von der Passage). Inhaltliche Erweiterung erfolgt extern. |
| P2 README-Testbefehl | Korrigiert auf `node --test tests/*.test.mjs` plus `npm test`/`npm run test:e2e` in `package.json`. |
| P2 Repo-Hygiene | `united-logo4.jpeg` entfernt (in Git-History erhalten), `.DS_Store` war bereits in `.gitignore`. |
| P2 Praxisaufgaben ohne Zustand | „Aufgabe erledigt“-Button in der Runden-Zusammenfassung; Erledigtes wird in LocalStorage gemerkt und nicht erneut vorgeschlagen. |
| P2 Keine Content-Versionierung | `data/manifest.json` mit `contentVersion`/`updatedAt`; Loader lädt es mit, Einstellungen zeigen den Inhaltsstand, Content-Test validiert das Manifest. |

`node --test tests/*.test.mjs`: 24/24 grün. `npm run test:e2e`: erfolgreich. `sfz_app.zip` neu gebaut, 37 Dateien bytegenau zum Arbeitsbaum (SHA-256 `a800b01a32567a997031277fb8e3930b38a5de945361f916d7b904370ab2cbe9`).
