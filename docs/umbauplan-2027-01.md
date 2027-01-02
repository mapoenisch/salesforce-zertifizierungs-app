# Umbauplan Salesforce-Zertifizierungs-Trainer, Januar 2027

> **Für Agenten:** Pflicht-Skill für die Umsetzung: `superpowers:executing-plans` oder `superpowers:subagent-driven-development`. Jeder Agent liest „Regeln für alle“ und seinen eigenen Teilauftrag. Schritte mit `- [ ]` abhaken.

**Ziel:** Die Ansicht „Heute“ führt bis zur Prüfungsreife: mit neuen Prüfungsfragen, ehrlichem Rückstand, Prüfungstermin und Meilensteinen aus echten Prüfungsergebnissen.

**Vorgehen:** Vier Teilaufträge plus Abschluss, nacheinander, weil sie teils dieselben Dateien ändern. Die Planlogik bleibt in `weeklyPlan.js`. Prüfungsergebnisse bekommen ein eigenes kleines Modul.

**Technik:** Vanilla JavaScript (ES-Module), JSON, IndexedDB, LocalStorage, `node --test`, Playwright 1.65.1.

**Grundlage:** Produkt-Audit vom 01.01.2027. Das Audit lief auf v1.1. Alle Befunde unten wurden danach am Stand `a7a7cf0` (v2.0) im Code nachgeprüft und gelten weiter.

## Übersicht

| Nr. | Teilauftrag | Befund | Priorität | Aufwand | Braucht |
|---|---|---|---|---|---|
| 1 | Prüfungsfragen in die Tageseinheit | S3 | Als Nächstes | M | – |
| 2 | Rückstand richtig berechnen | S5 | Als Nächstes | S | – |
| 3 | Prüfungstermin mit gestauchtem Plan | S4 | Als Nächstes | M | 1, 2 |
| 4 | Meilensteine an Prüfungsergebnisse koppeln | S6 | Als Nächstes | M | 3 |
| 5 | Version, Offline-Dateien, Download-Paket | – | Abschluss | S | 1–4 |

S1 (nach dem Neuladen weiterlernen) und S2 (Vollprüfung) waren im Audit in Ordnung. Sie dürfen sich nicht verschlechtern.

## Regeln für alle

- Texte und Kommentare auf Deutsch mit echten Umlauten, Anrede „du“. Salesforce-Begriffe bleiben englisch.
- Kein Framework, kein Build-Schritt, keine neuen Pakete.
- Lernstand, laufende Entwürfe und Sicherungen aus v2.0 müssen weiter funktionieren. `EXPORT_VERSION` und `DB_VERSION` bleiben 1.
- Alle drei Lernpfade prüfen: `foundations`, `administrator`, `administrator-full`.
- Anzeigen sind Lernindikatoren, keine Bestehensgarantie.
- Erst der fehlschlagende Test, dann die Änderung.
- Tests: `npm test` und `npm run test:e2e`

## Fälle, auf die wir besonders achten

1. Nur 20 Minuten Tagesziel: Vokabeln, Definitionen und Lesetexte dürfen nicht ganz von Fragen verdrängt werden. → Teilauftrag 1
2. Woche ohne Vokabel-Soll (ab Woche 5): Der Rückstand darf nicht springen. → Teilauftrag 2
3. Prüfung in weniger als 7 Tagen oder Termin schon vorbei: verständlicher Hinweis statt leerem Plan. → Teilauftrag 3
4. Sicherung aus v2.0 ohne Termin und ohne Prüfungsergebnisse: Import klappt, vorhandene Ergebnisse gehen nicht verloren. → Teilaufträge 3 und 4
5. Dieselbe Prüfung wird nach einem Abbruch zweimal ausgewertet: Sie zählt nur einmal. → Teilauftrag 4

---

## Teilauftrag 1: Prüfungsfragen in die Tageseinheit

**Befund S3:** `dailyQueue.js:38` holt neue Inhalte nur aus Vokabeln, Definitionen und Lesetexten. Eine Simulation über 84 Tage mit 80 % richtigen Antworten ergab **0 von 260** neuen Foundations-Fragen, bei 20, 30 und 45 Minuten Tagesziel. Ausnahme bleiben Ersatzfragen nach „sicher, aber falsch“.

**Dateien:** `sfz_app/js/dailyQueue.js`, `tests/daily-queue.test.mjs`, neu `tests/daily-intake.test.mjs`

**Schnittstelle:**

```js
/** Tagesgrenzen für neue Inhalte. basicsLeft: Es gibt noch neue Vokabeln oder Definitionen. */
export function freshLimits(basicsLeft) // → { question: basicsLeft ? 2 : 6, vocabulary: 5, definition: 3, readingPassage: 1 }

/** Mischt neue Inhalte reihum, damit kein Format das Zeitbudget allein verbraucht. */
export function mixFresh(fresh, limits) // → Liste im Format { content, contentType, introMode }
```

**Reihenfolge je Runde:** Frage, Vokabel, Vokabel, Lesetext, Vokabel, Definition. Runden wiederholen, bis alle Grenzen erreicht oder alle Töpfe leer sind. Innerhalb eines Formats bleibt die heutige Sortierung nach Wochenthema und Prüfungsgewicht. Ersatzfragen (`findVariants`) stehen weiter davor.

**Warum so:** Diese Mischung wurde gegen zwei andere simuliert. Ergebnis nach 84 Tagen für Foundations (Fragen/Vokabeln/Definitionen/Lesetexte; vorhanden sind 260/84/42/39):

| Tagesziel | heute | geplant |
|---|---|---|
| 20 Minuten | 0/84/42/39 | 95/84/42/39 |
| 30 Minuten | 0/84/42/39 | 215/84/42/39 |
| 45 Minuten | 0/84/42/39 | 260/84/42/39 (ab etwa Tag 56) |

Stellt man die Fragen einfach vor die anderen Formate, kommen bei 30 Minuten nur noch 5 von 39 Lesetexten dran. Deshalb reihum.

- [x] Test `mixFresh`: je 10 Inhalte pro Format, Grenzen `freshLimits(true)` → 11 Inhalte, die ersten sechs Formate sind `question, vocabulary, vocabulary, readingPassage, vocabulary, definition`; nur Vokabeln haben `introMode: true`.
- [x] Test: ohne neue Vokabeln und Definitionen bis zu 6 Fragen; leere Töpfe führen nicht zu einer Endlosschleife.
- [x] Simulationstest `daily-intake.test.mjs` mit echten Daten, fester Zufallsfolge, 84 Tagen und 80 % richtig: bei 30 Minuten mindestens 200 Fragen und alle Vokabeln, Definitionen und Lesetexte; bei 45 Minuten alle 260 Fragen; bei 20 Minuten alle Vokabeln, Definitionen und Lesetexte und mindestens 80 Fragen.
- [x] Umsetzen. `selectSessionItems` bleibt unverändert.
- [x] Im Browser: neuer Lernstand, erste Einheit enthält eine Prüfungsfrage, die Vorschau nennt sie, Neuladen setzt an derselben Stelle fort.
- [x] Commit: `feat(app): Tageseinheit führt neue Prüfungsfragen ein`

**Fertig, wenn:** „Heute“ laut Simulationstest nach und nach alle 260 Foundations-Fragen bringt und kein anderes Format zurückfällt.

---

## Teilauftrag 2: Rückstand richtig berechnen

**Befund S5:** Nach 28 Tagen ohne Lernen zeigt die App „84 Tage Aufholbedarf“. Ursache in `computePlanStatus` (`weeklyPlan.js:239-247`): Der Rückstand wird durch das Tagestempo der **aktuellen** Woche geteilt. Ab Woche 5 ist das Vokabel-Soll 0, das Tempo also der Mindestwert 1. Im Kombi-Pfad entstehen so bis zu 240 Tage.

**Abweichung vom Audit:** Dort stand als kleinster Schritt „Plan-Durchschnitt nutzen“. Das hilft nicht: 84 Vokabeln in 84 Tagen sind ebenfalls 1 pro Tag.

**Dateien:** `sfz_app/js/weeklyPlan.js`, `tests/trainer.test.mjs`

**Regel je Teilziel:** `Rückstand in Tagen = fehlende Menge ÷ bisheriges Soll × bisherige Plantage mit Soll`. Plantage mit Soll sind nur Tage aus Wochen, in denen dieses Teilziel größer als 0 ist. Es zählt das Teilziel mit dem größten Rückstand, mindestens 1 Tag. Damit kann der Wert nie größer sein als die Tage seit dem Start.

- [x] Tests mit `weekly-plan.json`, Pfad `foundations`, ohne Aktivität:

| Tage seit Start | 1 | 3 | 7 | 14 | 28 | 36 | 50 | 84 |
|---|---|---|---|---|---|---|---|---|
| heute | 1 | 3 | 7 | 14 | 84 | 84 | 84 | 84 |
| erwartet | 1 | 3 | 7 | 14 | 28 | 29 | 43 | 77 |

- [x] Test: Tag 63, 70 von 84 Vokabeln, alle anderen Ziele erfüllt → 5 Tage.
- [x] Test für alle drei Pfade und jeden Tag von 1 bis 120: `daysBehind` ist höchstens so groß wie die Tage seit Start.
- [x] Umsetzen. Die Zustände „start“, „on-track“ und „completed“ bleiben unverändert.
- [x] Commit: `fix(app): Aufholbedarf springt ab Woche 5 nicht mehr auf 84 Tage`

**Fertig, wenn:** Der Rückstand in allen Pfaden nie größer ist als die Tage seit Start.

---

## Teilauftrag 3: Prüfungstermin mit gestauchtem Plan

**Befund S4:** Einstellbar ist nur ein Startdatum. Der Plan dauert immer 12 Wochen, auch wenn die Prüfung in 5 Wochen ist.

**Dateien:** `sfz_app/js/weeklyPlan.js`, `sfz_app/js/state.js`, `sfz_app/js/exportImport.js`, `sfz_app/js/dailyQueue.js`, `sfz_app/js/views/settings.js`, `sfz_app/js/views/dashboard.js`, `sfz_app/js/views/progress.js`, neu `tests/exam-date.test.mjs`, neu `tests/e2e/termin.mjs`, `package.json` (nur `test:e2e` ergänzen)

**Schnittstelle:**
- Einstellung `examDate: string | null` (JJJJ-MM-TT), Standard `null`
- `fitPlan(weeklyPlan, path, startDate, examDate)` → Wochen im bisherigen Format, nummeriert ab 1
- `planLength(weeklyPlan, path)` → höchste Wochennummer; ersetzt die fest eingebaute 12 in `computePlanStatus` und der Anzeige „Woche x/12“
- `getMonthForWeek(weekNumber, planWeeks = 12)` → `Math.min(3, Math.ceil(weekNumber * 3 / planWeeks))`
- `activePlan()` in `state.js` → `fitPlan` mit den aktuellen Einstellungen. Startseite, Fortschritt und Tageseinheit lesen nur noch darüber.
- `freshLimits(basicsLeft, weekTarget)`: `vocabulary` wird `Math.max(5, Math.ceil(weekTarget.newVocabTarget / 7))`

**Regel für `fitPlan`:**
1. Ohne Termin oder ab 12 vollen Wochen bis zur Prüfung bleibt der Plan unverändert.
2. Sonst gilt `N = max(1, volle Wochen zwischen Start und Prüfung)`. Planwoche `w` kommt in die neue Woche `floor((w − 1) × N ÷ 12) + 1`.
3. Vokabel- und Lesetext-Soll werden addiert. Das Wiederholungs-Soll wird addiert, mit `N ÷ 12` multipliziert und gerundet, damit die Last pro Woche gleich bleibt.
4. `focusDomains` werden vereinigt, `focus`-Texte mit „ + “ verbunden. `phase`: Kommt in der Gruppe „foundations“ vor, gilt „foundations“. `milestone` ist der letzte vorhandene der Gruppe.

- [x] Test Foundations, Start 2027-01-04, Prüfung 2027-02-08: 5 Wochen, Vokabel-Soll zusammen 84, Lesetexte zusammen 35, Wiederholungen je Woche 21/40/70/48/48, alle vier Themen spätestens in Woche 2.
- [x] Tests: Prüfung in 3 Tagen → 1 Woche mit allen Themen; Prüfung in 100 Tagen → unveränderter Plan; alle drei Pfade behalten ihre Vokabelsumme.
- [x] Test Kombi-Pfad mit 5 Wochen: Sind in einer gemischten Woche alle Foundations-Inhalte bekannt, zieht die Tageseinheit Administrator-Inhalte nach.
- [x] Test Einstellungen: ungültiger oder vor dem Startdatum liegender Termin wird abgelehnt; Sicherung mit und ohne `examDate` lässt sich importieren.
- [x] Einstellungen: Feld „Prüfungstermin (optional)“ und Knopf „Termin entfernen“ neben dem Startdatum. Darunter der Bedarf: „Dafür brauchst du etwa X Minuten pro Tag. Dein Tagesziel sind Y Minuten.“ X = Minuten aus `MINUTES_PER_GOAL` plus 3 Minuten je noch nie beantworteter Prüfungsfrage, geteilt durch die Resttage.
- [x] „Heute“: „Woche 2/5 · noch 24 Tage bis zur Prüfung“. Am Prüfungstag „Heute ist deine Prüfung“. Danach „Dein Prüfungstermin war am …“ mit Link zu den Einstellungen.
- [x] Fortschritt: Bei gestauchtem Plan „Abschnitt 1 von 3“ statt „Monat 1“, auch im Meilensteintext.
- [x] E2E-Test: Termin setzen, neu laden, Anzeige auf „Heute“ und „Fortschritt“ prüfen, bei 390 px ohne seitliches Scrollen.
- [x] Commit: `feat(app): Lernplan richtet sich nach dem Prüfungstermin`

**Fertig, wenn:** Bei 5 Wochen Restzeit alle Themen eingeplant sind und ohne Termin alles wie bisher aussieht.

---

## Teilauftrag 4: Meilensteine an Prüfungsergebnisse koppeln

**Befund S6:** Der Meilenstein „mindestens 80 % im Tempotraining“ zeigt Vokabeln, Wiederholungen und Lesetexte, aber kein Prüfungsergebnis. Die App speichert das Ergebnis einer Prüfung nirgends als Ganzes. Außerdem wird das Ziel „85 % in Simulationen“ nie angezeigt, weil im selben Monat der spätere Text „Foundations-Prüfung ablegen“ gewinnt.

**Dateien:** neu `sfz_app/js/examResults.js`, `sfz_app/data/weekly-plan.json`, `sfz_app/js/weeklyPlan.js`, `sfz_app/js/views/quiz/examRun.js`, `sfz_app/js/views/progress.js`, `sfz_app/js/exportImport.js`, `sfz_app/js/views/quiz/setup.js`, neu `tests/exam-results.test.mjs`, `tests/e2e/smoke.mjs`

**Schnittstelle:**

```js
// examResults.js, LocalStorage-Schlüssel "salesforce-trainer-exam-results"
// Eintrag: { sessionId, type: "mini"|"foundations"|"administrator", path, ts, correct, total, percent }
export function readExamResults()
export function recordExamResult(entry)   // gleiche sessionId ersetzt, statt doppelt zu zählen
export function importExamResults(list)   // führt nach sessionId zusammen
export function clearExamResults()
```

- `weekly-plan.json`, neues Feld `goal: { type: "practice"|"mini"|"foundations"|"administrator", percent }`
- `getMonthGoal(plan, month, path)` → letztes `goal` des Monats
- `fitPlan` behält je Gruppe das letzte `goal`

| Pfad | Woche | `goal` |
|---|---|---|
| foundations | 4 / 6 / 11 | practice 70 / mini 80 / foundations 85 |
| administrator | 4 / 8 / 11 | practice 65 / mini 65 / mini 75 |
| administrator-full | 4 / 8 / 12 | practice 65 (Foundations) / practice 65 (Administrator) / mini 75 |

`practice` ist die Trefferquote aller beantworteten Prüfungsfragen außerhalb von Prüfungen im Zeitraum. Bei `mini` und den Vollprüfungen zählt das letzte Ergebnis dieses Typs im aktiven Pfad.

- [x] Tests: speichern und lesen; gleiche `sessionId` zweimal → ein Eintrag; beschädigter Speicher → leere Liste; Import aus v2.0 ohne Feld lässt vorhandene Ergebnisse stehen; „Lernstand löschen“ entfernt sie.
- [x] Test `getMonthGoal`: Foundations Monat 3 liefert `foundations 85`.
- [x] `examRun.js`: nach der Auswertung speichern. Offene gewertete Fragen zählen als nicht richtig, ungewertete zählen nicht. Genauso rechnet `results.js`, deshalb die Zahlen von dort übernehmen und nicht doppelt berechnen. Abgebrochene Prüfungen werden nicht gespeichert.
- [x] Sicherung: Feld `examResults` ergänzen und beim Import prüfen.
- [x] Meilensteinkarte: zuerst „Ziel: 80 % im Tempotraining · zuletzt 70 % am 12.01.2027“, darunter die bisherigen Mengen als „Aktivität“. Ohne Ergebnis: „Noch kein Ergebnis“ mit Knopf „Tempotraining öffnen“ → `#/quiz?mode=mini`. Der Knopf setzt den Fokus auf die passende Karte und startet keine Prüfung.
- [x] Neue Karte „Deine Prüfungen“ mit den letzten zehn Ergebnissen: Datum, Art, Prozent, bei Vollprüfungen die Bestehensgrenze aus `exams.json`.
- [x] E2E-Test: Tempotraining abgeben → Ergebnis steht unter „Fortschritt“, auch nach dem Neuladen.
- [x] Commit: `feat(app): Meilensteine zeigen echte Prüfungsergebnisse`

Ältere Prüfungen lassen sich nicht nachtragen, weil ihr Gesamtergebnis nie gespeichert wurde.

**Fertig, wenn:** Dein letztes Ergebnis neben dem Ziel steht und eine Sicherung es mitnimmt.

---

## Teilauftrag 5: Abschluss

**Dateien:** `sfz_app/sw.js`, `sfz_app/data/manifest.json`, `package.json`, `README.md`, `sfz_app/README.md`, `sfz_app.zip`

- [x] `examResults.js` in die Offline-Dateiliste von `sw.js` aufnehmen, Inhaltsversion in `manifest.json` und `sw.js` gleich anheben.
- [x] README: Tageseinheit, Prüfungstermin und Meilensteine beschreiben.
- [x] Update prüfen: Lernstand, offene Prüfung und Sicherung aus v2.0 in der neuen Version fortsetzen, danach offline laden.
- [x] `npm test` und `npm run test:e2e` grün, dann Download-Paket neu bauen.
- [x] Commit: `chore(release): v2.1`
- [ ] Push, Pull Request und Veröffentlichung entscheidet Marc. Ein Merge nach `main` aktualisiert die öffentliche Seite.

## Bewusst nicht enthalten

- **Weitere Administrator-Inhalte:** Das Audit empfahl, die Administrator-Pfade bis nach der Foundations-Prüfung wegzulassen. Sie sind seit v2.0 fertig und bleiben. Neue kommen vorerst nicht dazu.
- **Mehr Fragen:** Der Bestand reicht, er muss nur in der Tageseinheit ankommen.

## Umsetzungsprotokoll (1. Januar 2027)

Alle fünf Teilaufträge sind auf dem Branch `umbau/produkt-audit-2027-01` umgesetzt. Push, Pull Request und Veröffentlichung stehen noch aus.

| Teilauftrag | Commit | Ergebnis |
|---|---|---|
| 1 | `ebde9dc` | Die Tageseinheit führt neue Prüfungsfragen ein. |
| 2 | `485222a` | Der Rückstand springt ab Woche 5 nicht mehr auf 84 Tage. |
| 3 | `450a84f` | Der Lernplan richtet sich nach dem Prüfungstermin. |
| 4 | `c093bfc` | Meilensteine zeigen echte Prüfungsergebnisse. |
| 5 | `cf4d4ba` | Version 2.1 mit README, Offline-Dateien und Download-Paket. |

### Prüfstand

- `npm test`: 201 von 201 grün. `npm run test:e2e`: 7 von 7 grün, ausgeführt mit `E2E_CHANNEL=chrome`, weil der passende Playwright-Browser fehlt.
- Update von v2.0 im Browser geprüft: offene Einheit, offene Vollprüfung, alte Sicherung und Offline-Start.
- `tabs.mjs` fällt selten aus („Umzug hat eine laufende Prüfung ersetzt“). Ursache: Chrome gibt LocalStorage-Änderungen leicht verzögert an andere Tabs weiter, in einer Messung las ein Tab trotz Sperre in 9 von 400 Fällen den alten Wert. Der betroffene Code in `sessionDrafts.js` stammt aus v2.0 und ist hier nicht geändert.
- Nach der Selbstprüfung hat Codex den Pull Request geprüft. Fünf Befunde zu Speicherung, Sicherung und Übungsziel sind behoben, ebenso zwei ähnliche Stellen beim Löschen und in der Import-Vorschau.

### Entscheidungen während der Umsetzung

- Die Vorschau nennt nur die Zahl der Prüfungsfragen, der Hinweis auf Ersatzfragen entfällt.
- Der Tutorialschritt „Neue Vokabel“ entfällt beim ersten Durchlauf, weil die Einheit mit einer Frage beginnt.
- Der Zeitbedarf pro Tag zählt nur das noch offene Planpensum.
- Die gemischte Kombi-Woche gibt es erst bei vier statt fünf Wochen.
- Liegt der Prüfungstermin nach Import oder Löschen vor dem neuen Startdatum, wird er entfernt.
- Das Übungsziel misst den aktuellen Monat oder Abschnitt, nicht alles seit Planstart.
- Im Kombi-Pfad zählt das Übungsziel in Monat 1 nur Foundations- und in Monat 2 nur Administrator-Fragen (`goal.certification`). Monat 1 verlangte vorher ein Foundations-Tempotraining, das es in diesem Pfad nicht gibt (Entscheidung von Marc).
- „Deine Prüfungen“ zeigt nur den aktiven Lernpfad.
- Ein Prüfungsergebnis bleibt auch erhalten, wenn das Speichern der Antworten scheitert. Die Wiederholung ersetzt es.
- Eine abgelaufene, unbeantwortete Prüfung zählt als 0 %.
- Bei einem Plan von nur einer Woche ist der Fokustext auf „Heute“ lang.
