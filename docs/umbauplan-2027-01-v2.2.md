# Umbauplan v2.2: Prüfungsfragen lesen lernen

> **Für Agenten:** Nutze `superpowers:executing-plans` oder `superpowers:subagent-driven-development` und arbeite Auftrag für Auftrag. Die Kästchen (`- [ ]`) halten den Stand fest.

**Ziel:** Die App bringt dir bei, wie Salesforce-Prüfungsfragen gebaut sind, auch mit schwachem Englisch. Wiederholungen stauen sich nicht mehr endlos, und Fehler kommen am nächsten Tag zurück.

**Maßstab (Marc, 02.01.2027):** Nicht „alle Fragen gesehen“, denn die Fragen sind selbst erfunden. Es zählen das Gefühl für den Aufbau der Fragen und die Hilfe für Menschen, die nicht stark in Englisch sind.

**Vorgehen:** Sechs Teilaufträge plus Abschluss, nacheinander. Die App erkennt fünf Fragearten am englischen Text. Damit wählt sie neue Aufgaben aus, zeigt eine Lesehilfe und misst den Fortschritt. Drei kleine neue Module, kein Umbau der vorhandenen Struktur.

**Technik:** Vanilla JavaScript (ES-Module), JSON, IndexedDB, LocalStorage, `node --test`, Playwright 1.65.1.

**Grundlage:** Produkt-Audit vom 02.01.2027 auf v2.1 (`630e9e6`). Die Teilaufträge 2 und 3 stammen nicht aus dem Audit, sondern aus Marcs Zielkorrektur.

## Übersicht

| Nr. | Teilauftrag | Herkunft | Aufwand | Braucht |
|---|---|---|---|---|
| 1 | Fehler zuerst, Neues nach Rückstand dosieren | Audit 1 und 2 | M | – |
| 2 | Fragearten erkennen und gleichmäßig üben | Zielkorrektur | M | 1 |
| 3 | Lesehilfe, Auswertung und Filter je Frageart | Zielkorrektur | M | 2 |
| 4 | Ehrlicher Plan-Status und Zeitbedarf | Audit 2 und 4 | M | 1, 2 |
| 5 | Vollprüfung mit ungesehenen Fragen zuerst | Audit 3 | M | – |
| 6 | Glossar findet Begriffe aus deinen Fragen | Audit 5 | S | – |
| 7 | Version, Offline-Dateien, Download-Paket | Abschluss | S | 1–6 |

## Was sich dadurch ändert

Simulation über 84 Tage mit den echten Inhalten. „Stau“ heißt: Wie viele Tageseinheiten an Wiederholungen liegen höchstens offen?

| Lernpfad, Tagesziel, richtige Antworten | Stau heute | Stau geplant | Fehler kommt zurück, heute → geplant (Median) |
|---|---|---|---|
| Foundations, 20 Min., 80 % | 25,0 | 4,2 | 12 → 1 Tag |
| Foundations, 30 Min., 80 % | 26,7 | 3,5 | 16 → 1 Tag |
| Foundations, 45 Min., 80 % | 22,2 | 1,8 | 20 → 1 Tag |
| Administrator, 30 Min., 80 % | 30,0 | 3,7 | 17 → 1 Tag |
| Foundations, 30 Min., 65 % | 29,7 | 3,9 | 17 → 1 Tag |

**Der Preis:** Bei 30 Minuten und 80 % siehst du in zwölf Wochen 26 statt 212 neue Foundations-Fragen, dazu 26 statt 39 Lesetexte und 27 statt 42 Definitionen. Alle 84 Vokabeln bleiben drin. Jede Frageart kommt mindestens zehnmal vor. Die übrigen Fragen bleiben für Vollprüfungen und freies Üben frisch.

## Regeln für alle

- Texte und Kommentare auf Deutsch mit echten Umlauten, Anrede „du“. Salesforce-Begriffe bleiben englisch.
- Kein Framework, kein Build-Schritt, keine neuen Pakete.
- Lernstand, laufende Entwürfe und Sicherungen aus v2.1 und älter müssen weiter funktionieren. `EXPORT_VERSION` und `DB_VERSION` bleiben 1.
- Alle drei Lernpfade prüfen: `foundations`, `administrator`, `administrator-full`.
- Anzeigen sind Lernindikatoren, keine Bestehensgarantie.
- In Prüfungen gibt es vor der Abgabe keine Hilfe.
- Erst der fehlschlagende Test, dann die Änderung.
- Tests: `npm test` und `E2E_CHANNEL=chrome npm run test:e2e`. Vor dem Umbau sind 201 und 7 Tests grün.

## Fälle, auf die wir besonders achten

1. Viele Fehler und wenig Zeit (65 % richtig): Neue Aufgaben im Prüfungsstil dürfen nicht ganz ausfallen. → Teilauftrag 1
2. Im Kombi-Pfad sind die Foundations-Vokabeln durch, aber Fragen offen: Administrator-Vokabeln müssen nachrücken. → Teilauftrag 1
3. Typografische Apostrophe („don’t“) und Zitate im Fragentext: Frageart und Fragesatz werden trotzdem erkannt. → Teilaufträge 2 und 3
4. Eine Vollprüfung aus v2.1 läuft noch, während die App aktualisiert wird: Sie lässt sich fortsetzen und auswerten, ohne falsche Angabe zu bekannten Fragen. → Teilauftrag 5
5. Ein Lesetext wurde in einer Prüfung nur teilweise beantwortet und hat deshalb keinen Lernstand: Er gilt trotzdem als bekannt. → Teilauftrag 5

---

## Teilauftrag 1: Fehler zuerst, Neues nach Rückstand dosieren

**Befund:** `prioritizeDue` (`sm2.js:146`) sortiert zuerst nach Alter. Bei 183 überfälligen Aufgaben standen vier „sicher, aber falsch“ von gestern auf Platz 184 bis 187. Zusätzlich lässt `SESSION_LIMITS.due = 10` höchstens zehn Wiederholungen zu, egal wie hoch das Tagesziel ist.

**Dateien:** `sfz_app/js/sm2.js`, `sfz_app/js/dailyQueue.js`, `tests/trainer.test.mjs`, `tests/daily-queue.test.mjs`, `tests/exam-date.test.mjs`, `tests/daily-intake.test.mjs`. Regeltext in `AGENTS.md` (Phase 4, Z. 185), `sfz_app/README.md` (Z. 141 und Abschnitt 6, Z. 238), `docs/recherche_kontext/02_Produkt_und_Datenkonzept.md` (Z. 332 und 379).

**Schnittstelle:**

```js
// sm2.js, Signatur unverändert
export function prioritizeDue(items, today)

// dailyQueue.js
export function minutesFor(items) // → Summe der geschätzten Minuten
export function freshLimits(basicsLeft, weekTarget, { load = 0, day = 0, readingNext = false } = {})
// → { question, vocabulary, definition, readingPassage }
```

**Neue Reihenfolge:** 1. Fehler und „erneut lernen“, 2. alles andere. In beiden Gruppen gilt: ältestes Datum zuerst, bei gleichem Datum „später wiederholen“ vor dem Rest.

**Dosierung:** `load` = Minuten aller fälligen Wiederholungen ÷ Tagesziel aus den Einstellungen. `day` = volle Tage seit dem Startdatum. `soll` = `ceil(newVocabTarget / 7)`, ohne Wochenziel 0.

| Rückstand | Fragen | Lesetexte | Vokabeln | Definitionen |
|---|---|---|---|---|
| `load` ≤ 0,65 | 2, ohne offene Grundlagen 4 | 1 | max(5, soll) | 2 |
| `load` ≤ 1,5 | zusammen 1 | | max(2, soll) | 1 |
| `load` > 1,5, `day` durch 3 teilbar | zusammen 1 | | max(1, soll) | 0 |
| `load` > 1,5, sonst | 0 | 0 | max(1, soll) | 0 |

Bei „zusammen 1“ entscheidet `readingNext`: Lesetext, wenn noch einer offen ist und bisher höchstens so viele Lesetexte wie Fragen bekannt sind, sonst Frage. Die Grenze von zehn Wiederholungen entfällt. Der Anteil von 65 % für Wiederholungen in `selectSessionItems` und die zwei Ersatzaufgaben nach „sicher, aber falsch“ bleiben.

**Nach der Gesamtprüfung geändert:** Mindestens eine neue Vokabel pro Tag, sonst blieben nach Pausen oder bei 15 Minuten am Tag Vokabeln für immer offen. Für die Aufgabe im Prüfungsstil bleibt in der Einheit außerdem immer Platz. Sonst kamen bei Tageszielen bis 14 Minuten wochenlang keine neuen Aufgaben.

**Warum jeden dritten Tag:** Ohne Mindestmenge bekämen Lernende mit 65 % richtigen Antworten in zwölf Wochen nur 18 neue Aufgaben im Prüfungsstil. Mit ihr sind es 37, der Stau bleibt unter vier Tageseinheiten.

- [x] Test in `trainer.test.mjs`: „Fehler von gestern kommen vor älteren Wiederholungen“. Einträge `alt` (fällig 2027-01-01, richtig), `fehler` (2027-01-09, `lastResult: "incorrect"`), `spaeter` und `rest` (beide 2027-01-05, `spaeter` mit `flag: "later"`), heute 2027-01-10. Erwartet: `["fehler", "alt", "spaeter", "rest"]`.
- [x] Tests in `daily-queue.test.mjs` für `freshLimits`:

```js
const limits = (load, extra) => freshLimits(true, { newVocabTarget: 21 }, { load, day: 1, ...extra });
assert.deepEqual(limits(0.65), { question: 2, vocabulary: 5, definition: 2, readingPassage: 1 });
assert.deepEqual(limits(0.66), { question: 1, vocabulary: 3, definition: 1, readingPassage: 0 });
assert.deepEqual(limits(1.5, { readingNext: true }), { question: 0, vocabulary: 3, definition: 1, readingPassage: 1 });
assert.deepEqual(limits(1.51), { question: 0, vocabulary: 3, definition: 0, readingPassage: 0 });
assert.deepEqual(limits(1.51, { day: 3 }), { question: 1, vocabulary: 3, definition: 0, readingPassage: 0 });
assert.equal(freshLimits(false, null).question, 4);
assert.equal(freshLimits(true, null, { load: 2, day: 1 }).vocabulary, 0);
```

- [x] `daily-intake.test.mjs` umbauen. Die Erwartung „80/200/260 Fragen“ entfällt, sie stand für das alte Ziel. `simulate(t, path, minutes, { days = 84, accuracy = 0.8 })` liefert `{ seen, maxLoad, medianErrorDelay }`. Geprüft wird:

| Pfad, Minuten, Trefferquote | `maxLoad` höchstens | Fragen + Lesetexte mindestens |
|---|---|---|
| foundations, 20, 0,8 | 5 | 30 |
| foundations, 30, 0,8 | 4 | 45 |
| foundations, 45, 0,8 | 2,5 | 80 |
| foundations, 30, 0,65 | 5 | 30 |
| administrator, 30, 0,8 | 4,5 | 40 |
| administrator-full, 45, 0,8 | 4 | 50 |

  In jeder Zeile zusätzlich: alle Vokabeln des Pfads gesehen und `medianErrorDelay === 1`.
- [x] Test für den Kombi-Pfad in `exam-date.test.mjs`: Alle Foundations-Vokabeln sind bekannt, Foundations-Fragen offen. In der Foundations-Phase enthält `buildQueue()` Administrator-Vokabeln.
- [x] `npm test`: Die neuen Tests schlagen fehl.
- [x] `prioritizeDue`, `minutesFor`, `freshLimits` und `buildQueue` anpassen. Im Kombi-Pfad kommen die übrigen Inhalte dazu, sobald in der Phase keine neue **Vokabel** mehr offen ist (bisher: gar kein neuer Inhalt).
- [x] Die Tests „bis zu sechs Fragen“ und „reihum gemischt“ in `daily-queue.test.mjs` auf 4 Fragen und 2 Definitionen umstellen.
- [x] Regeltext in den drei Dokumenten ändern: „1. Fehler, 2. überfällige Wiederholungen, 3. unsichere Antworten, 4. Neues nach Gewicht und Wochenplan“.
- [x] `npm test` grün, Commit: `feat(app): Fehler zuerst, neue Inhalte nach Rückstand dosieren`

**Fertig, wenn:** Ein Fehler von gestern steht heute vorn, auch bei 190 überfälligen Aufgaben.

---

## Teilauftrag 2: Fragearten erkennen und gleichmäßig üben

**Befund:** Die App kennt Themen, aber keine Fragearten. Mit der neuen Dosierung und der heutigen Sortierung käme in zwölf Wochen (30 Min.) nur **eine** Aufgabe mit Mehrfachauswahl vor, aber 27 ohne besonderes Signalwort. Nach Frageart sortiert sind es je Art zehn bis zwölf.

**Dateien:** neu `sfz_app/js/questionPatterns.js`, neu `tests/question-patterns.test.mjs`, `sfz_app/js/dailyQueue.js`, `tests/daily-intake.test.mjs`

**Schnittstelle:**

```js
export const PATTERN_GOAL = 6; // so oft soll jede Frageart bis zur Prüfung vorkommen
export const PATTERNS // → [{ id, label, tip }] in der Reihenfolge der Tabelle
export function patternOf({ type, text, scenario = "" }) // → id
export function itemPatterns({ content, contentType }) // → id je Frage, [] bei Vokabeln und Definitionen
export function patternCounts(items, isKnown) // → Map id → Anzahl; isKnown(contentId) → boolean
export function patternGap(counts) // → Summe aus max(0, PATTERN_GOAL − Anzahl)
```

Jede Frage bekommt genau eine Art. Die erste passende Zeile gewinnt. Gesucht wird ohne Rücksicht auf Groß- und Kleinschreibung in Szenario und Frage, nach ganzen Wörtern. Vorher wird `’` zu `'`.

| `id` | `label` | Erkennung | `tip` |
|---|---|---|---|
| `multi` | Mehrere Antworten | `type` ist nicht `single-choice` | Zähle zuerst, wie viele Antworten verlangt sind. Prüfe dann jede Option einzeln: Erfüllt sie die Anforderung, ja oder nein? |
| `negation` | Verneinung | not, cannot, can't, don't, doesn't, isn't, aren't, never, except, no longer, unable | Suche das Wort, das verneint, und sag den Satz in eigenen Worten: Was soll nicht passieren oder was fehlt? |
| `constraint` | Vorgabe oder Einschränkung | without, only, must, ensure, at least, at most, no more than, up to, exactly, instead of, rather than | Markiere die Bedingung. Streiche zuerst jede Option, die sie verletzt, auch wenn sie sonst funktioniert. |
| `best` | Beste Lösung | best, most appropriate, most efficient, recommend…, easiest, simplest, fastest | Oft funktionieren mehrere Optionen. Gesucht ist die, die mit dem geringsten Aufwand genau passt. |
| `plain` | Situation und Funktion | alles andere | Lies zuerst den letzten Satz. Suche dann im Szenario nur, was diese Frage beantwortet. |

Aufgaben je Art heute, Foundations / Administrator: `multi` 61/62, `negation` 30/52, `constraint` 74/113, `best` 10/13, `plain` 132/84.

**Auswahl:** `buildQueue` sortiert neue Fragen und Lesetexte nach 1. Wochenthema, 2. Anzahl der bisher geübten Aufgaben ihrer seltensten Frageart (wenigste zuerst), 3. Prüfungsgewicht wie bisher. Vokabeln und Definitionen behalten ihre Reihenfolge.

- [x] Tests für `patternOf`:

```js
const one = (text, type = "single-choice") => patternOf({ type, text });
assert.equal(one("Which two features should they use?", "multiple-select"), "multi");
assert.equal(one("Which report shows Accounts that don’t have Cases?"), "negation");
assert.equal(one("The admin must not use code. What should they do?"), "negation");
assert.equal(one("They need this without code. What should they use?"), "constraint");
assert.equal(one("Which tool is most appropriate?"), "best");
assert.equal(one("Which feature supports this?"), "plain");
assert.equal(one("Where can they add a note?"), "plain"); // „note“ ist kein „not“
assert.equal(patternOf({ type: "single-choice", scenario: "Users cannot log in.", text: "What is the cause?" }), "negation");
```

- [x] Test mit echten Inhalten: Jede Art hat je Zertifizierung mindestens zehn Aufgaben, jede Frage genau eine Art.
- [x] Test für `patternGap`: leere Zählung ergibt 30; je sechs oder mehr ergibt 0.
- [x] `daily-intake.test.mjs` erweitern: In jeder Zeile aus Teilauftrag 1 kommt jede Frageart mindestens sechsmal vor.
- [x] Modul und Sortierung schreiben, `npm test` grün.
- [x] Stichprobe: je Art 20 zufällige Aufgaben lesen. Sind mehr als drei falsch zugeordnet, Wortliste anpassen und das Beispiel als Test aufnehmen.
- [x] Commit: `feat(app): Fragearten erkennen und gleichmäßig üben`

---

## Teilauftrag 3: Lesehilfe, Auswertung und Filter je Frageart

**Befund:** Der Leitfaden „Prüfungsenglisch“ ist reiner Lesestoff ohne Verbindung zu den Aufgaben. „Am Englisch gescheitert“ wird nur je Thema gezählt, nicht je Frageart.

**Dateien:** neu `sfz_app/js/readingHelp.js`, neu `tests/reading-help.test.mjs`, `sfz_app/js/itemRenderer.js`, `sfz_app/js/learning.js`, `sfz_app/js/quizPools.js`, `sfz_app/js/views/progress.js`, `sfz_app/js/views/quiz/setup.js`, `sfz_app/styles.css`, `tests/learning-insight.test.mjs`, `tests/e2e/smoke.mjs`

**Schnittstelle:**

```js
// readingHelp.js
export function askSentence(text) // → letzter Satz mit Fragezeichen samt allem, was danach kommt; sonst letzter Satz
export function readingHelp({ type, text, scenario }, openGuide) // → <details>

// learning.js
export function computePatternStats(activity, items, keyChanges = new Map())
// → [{ id, practised, rated, firstCorrect, languageSlips }] in der Reihenfolge von PATTERNS

// quizPools.js: filterPool kennt zusätzlich filters.pattern (fehlt oder "all" = kein Filter)
```

**Lesehilfe:** Zugeklappt unter „Deutsch anzeigen“, in Tageseinheit und freiem Üben, schon vor der Antwort. Inhalt:

1. „Die eigentliche Frage:“ und der englische Fragesatz (`lang="en"`)
2. „Frageart: Verneinung“ und der Tipp aus `PATTERNS`
3. Knopf „Leitfaden Prüfungsenglisch öffnen“ (vorhandenes Fenster)

**Karte „Fragearten“ im Fortschritt:** je Art eine Zeile, zum Beispiel „Verneinung: 7 geübt, 5 von 7 beim ersten Mal richtig, 2-mal am Englisch gescheitert“, dazu „Gezielt üben“. Der Link öffnet das freie Üben mit gesetztem Filter „Frageart“ (`pattern=negation`, gleicher Weg wie heute `domain`). Ohne Antworten: „Noch nicht geübt“.

**Zählweise:** `practised` zählt verschiedene Aufgaben mit mindestens einer vollständigen Antwort. `rated` und `firstCorrect` zählen nur Aufgaben mit genau einer Frage, weil die App bei Lesetexten mit mehreren Fragen nur das Gesamtergebnis speichert. Antworten von vor einer Korrektur zählen wie bei `computePerformance` nicht.

- [x] Tests für `askSentence`: Szenario plus Frage ergibt nur die Frage; `He asks, "What is an org?" Which answer is correct?` ergibt `Which answer is correct?`; `It is slow. Which fixes help? (Choose two.)` ergibt `Which fixes help? (Choose two.)`; Text ohne Fragezeichen ergibt den letzten Satz; `Version 2.0 is live. What changed?` ergibt `What changed?`.
- [x] Tests für `computePatternStats`: erste Antwort falsch mit `languageSlip`, zweite richtig → `practised 1, rated 1, firstCorrect 0, languageSlips 1`; `partial: true` zählt nicht; ein Lesetext mit zwei Fragen zählt bei `practised`, nicht bei `rated`.
- [x] Test für `filterPool`: `pattern: "multi"` liefert nur Aufgaben mit Mehrfachauswahl; gespeicherte Filter ohne `pattern` ändern nichts.
- [x] Browser-Test: In der Tageseinheit lässt sich die Lesehilfe per Tastatur öffnen und zeigt den Fragesatz. In der laufenden Vollprüfung gibt es sie nicht. „Gezielt üben“ öffnet das Üben mit gesetztem Filter. 390 px Breite ohne Überlauf.
- [x] Umsetzen, beide Testläufe grün, Commit: `feat(app): Lesehilfe und Auswertung je Frageart`

---

## Teilauftrag 4: Ehrlicher Plan-Status und Zeitbedarf

**Befund:** Bei 194 fälligen Wiederholungen meldete die Startseite „Im Plan (alle Teilziele)“. Der Zeitbedarf bis zur Prüfung rechnet jede ungesehene Frage mit drei Minuten ein, also nach dem alten Ziel. Ein gestauchter Plan verlangt außerdem alle 35 Lesetexte, obwohl höchstens einer pro Tag kommt.

**Dateien:** `sfz_app/js/weeklyPlan.js`, `sfz_app/js/views/dashboard.js`, `sfz_app/js/views/settings.js`, `sfz_app/styles.css`, `tests/exam-date.test.mjs`, `tests/trainer.test.mjs`, `tests/e2e/termin.mjs`

**Schnittstelle:**

```js
export function withBacklog(planStatus, dueMinutes, dailyMinutes)
// Nur bei status "on-track" und dueMinutes / dailyMinutes > 3:
// → { status: "backlog", label: "Plan-Status: Im Plan, aber Wiederholungen für 5 Tage offen", daysBehind: 0 }
// sonst planStatus unverändert; Tage = Math.round(dueMinutes / dailyMinutes)

export function dailyMinutesNeeded({ examDate, openVocabulary, openPatternTasks, dueMinutes, today = new Date() })
// → auf 5 Minuten aufgerundet, null ohne Termin oder ab dem Prüfungstag
```

**Formel:** `15 + (openVocabulary × 7 + openPatternTasks × 6 + dueMinutes) ÷ Resttage`. Darin stecken 15 Minuten tägliche Wiederholung und je Vokabel oder Aufgabe die Zeit samt späteren Wiederholungen. `openPatternTasks` kommt aus `patternGap`. Die Simulation bestätigt sie ab 14 Resttagen für alle drei Pfade: alle Vokabeln gesehen, jede Frageart mindestens fünfmal.

| Resttage | Foundations | Administrator | Kombi-Pfad |
|---|---|---|---|
| 14 | 70 Min. | 110 Min. | 150 Min. |
| 35 | 40 Min. | 55 Min. | 70 Min. |
| 84 | 25 Min. | 35 Min. | 40 Min. |

**Texte:**

- Einstellungen: „Dafür brauchst du etwa 40 Minuten pro Tag: für alle Vokabeln, deine Wiederholungen und jede Frageart mindestens sechsmal. Alle Fragen musst du nicht sehen. Dein Tagesziel sind 30 Minuten.“
- Unter 14 Resttagen zusätzlich: „So kurz vor der Prüfung schaffst du nicht jede Frageart sechsmal. Übe gezielt die, die dir schwerfällt.“
- Startseite bei `backlog`: „Die App bringt gerade weniger Neues, bis du aufgeholt hast. Eine zweite Runde am Tag hilft.“

- [x] Tests für `withBacklog`: 90 Minuten bei Tagesziel 30 bleibt „Im Plan“; 150 Minuten ergibt `backlog` mit „5 Tage“; `behind`, `start` und `completed` bleiben unverändert.
- [x] Tests für `dailyMinutesNeeded` mit Termin 2027-01-11: am 04.01. mit 84 Vokabeln, 30 Aufgaben, 0 Minuten → 125; ohne offenen Stoff → 15; am 11.01. → `null`.
- [x] `fitPlan`-Tests anpassen: Das Lesetext-Soll wird mit `Planwochen ÷ 12` gekürzt und je Woche gerundet. Bei fünf Wochen `[11, 3, 0, 0, 0]`, Summe 14 statt 35, auch im ersten Meilenstein. Ohne Termin bleibt der Plan unverändert.
- [x] Umsetzen. Der alte Aufruf mit `openQuestions` in `settings.js` entfällt. `backlog` bekommt die Farben von `behind`.
- [x] `termin.mjs` auf den neuen Text umstellen, beide Testläufe grün, Commit: `fix(app): Plan-Status zeigt Rückstau, Zeitbedarf folgt dem Lernziel`

---

## Teilauftrag 5: Vollprüfung mit ungesehenen Fragen zuerst

**Befund:** `selectExamEntries` mischt, ohne auf Bekanntes zu achten. In der geprüften Vollprüfung waren 24 von 45 Fragen schon bekannt. Das Ergebnis misst dann auch das Gedächtnis.

**Dateien:** `sfz_app/js/examSession.js`, `sfz_app/js/learning.js`, `sfz_app/js/views/quiz/setup.js`, `sfz_app/js/views/quiz/examRun.js`, `sfz_app/js/views/quiz/results.js`, `tests/full-exam.test.mjs`, `tests/exam-drafts.test.mjs`, `tests/e2e/smoke.mjs`

**Schnittstelle:**

```js
// learning.js
export function knownContentIds(activity, progressById) // → Set aus Lernstand und Aktivitäten

// examSession.js
export function selectExamEntries(pool, domains, limit, unscored = 0, knownIds = null)
// Mit knownIds trägt jeder Eintrag known: true | false
export function summarizeNewQuestions(graded)
// → { known, total, newCorrect, newTotal } nur für gewertete Fragen, null ohne known-Angabe
```

Innerhalb jedes Themas kommen ungesehene Fragen zuerst. Themengewichte, „kein Lesetext doppelt“ und „höchstens zwei je Unterthema“ haben weiter Vorrang. Das Tempotraining bleibt zufällig.

**Auswertung:** „6 von 40 gewerteten Fragen kanntest du schon. Von den 34 neuen hast du 25 richtig (74 %).“ Sind alle neu: „Alle 40 gewerteten Fragen waren neu für dich.“ Sind alle bekannt: „Alle 40 gewerteten Fragen kanntest du schon. Das Ergebnis misst deshalb auch dein Gedächtnis.“

**Entwurf:** `knownKeys` neben `unscoredKeys` speichern. So zählt der Stand beim Start, auch wenn du zwischendurch lernst. Fehlt `knownKeys` (Entwurf aus v2.1), entfällt der Satz.

- [x] Tests: 100 zufällige der 299 Foundations-Aufgaben sind bekannt → keine bekannte Frage in der Prüfung (300 Ziehungen im Prototyp: 0); Themenverteilung wie im vorhandenen Gewichtstest; alles bekannt → trotzdem volle Fragenzahl.
- [x] Test für `knownContentIds`: Ein Lesetext, der nur eine Aktivität mit `partial: true` hat, ist enthalten.
- [x] Tests für den Entwurf: `known` übersteht Speichern und Laden; ein Entwurf ohne `knownKeys` lädt vollständig, und `summarizeNewQuestions` ergibt `null`.
- [x] Browser-Test: Die Auswertung zeigt den Satz auch nach dem Neuladen mitten in der Prüfung.
- [x] Umsetzen, beide Testläufe grün, Commit: `feat(app): Vollprüfung zieht ungesehene Fragen zuerst`

---

## Teilauftrag 6: Glossar findet Begriffe aus deinen Fragen

**Befund:** Das Suchfeld schlägt „Permission Set“ vor. Im Foundations-Pfad liefert das 0 Treffer, ebenso „Berechtigung“ und „Bericht“. Dabei kommen 78 Administrator-Begriffe in Foundations-Aufgaben vor.

**Ändert eine frühere Entscheidung:** Seit dem 25.12.2026 (`ab7c8dd`) zeigt die Suche im Foundations-Pfad nur Foundations. Das bleibt die Regel. Neu dazu kommen nur Begriffe, die in Foundations-Aufgaben wirklich stehen, und nur bei einer Suche. Die Liste ohne Suche bleibt gleich.

**Dateien:** neu `sfz_app/js/glossaryTerms.js`, neu `tests/glossary-terms.test.mjs`, `sfz_app/js/views/glossary.js`, `tests/e2e/smoke.mjs`

**Schnittstelle:**

```js
export function termsUsedIn(vocabulary, items) // → Set der Vokabel-IDs, deren Begriff in Frage, Szenario oder Option steht
```

Verglichen wird der Begriff ohne Klammerzusatz, als ganzes Wort, ohne Groß- und Kleinschreibung, mit optionalem „s“ am Ende. Berechnet wird einmal, bei der ersten Suche.

- [x] Tests: „Permission Sets“ im Text findet „Permission Set“; „Workflow“ findet nicht „Flow“; ein Begriff mit Klammerzusatz wird gefunden; mit echten Inhalten sind „Permission Set“, „Validation Rule“ und „Agentforce“ für Foundations enthalten.
- [x] Browser-Test im Foundations-Pfad: „Permission Set“, „Berechtigung“ und „Bericht“ haben Treffer unter der Überschrift „Kommt in deinen Übungsfragen vor“. Ohne Suche erscheint dieser Abschnitt nicht.
- [x] Umsetzen. Platzhalter in allen Pfaden: „z. B. Datensatz…“ (11 Treffer in Foundations, 29 in Administrator). Statuszeile im Foundations-Pfad: „0 Treffer im Glossar, 2 aus deinen Übungsfragen“.
- [x] Beide Testläufe grün, Commit: `fix(app): Glossar findet Begriffe aus den Übungsfragen`

---

## Teilauftrag 7: Abschluss

**Dateien:** `sfz_app/sw.js`, `sfz_app/data/manifest.json`, `package.json`, `README.md`, `sfz_app/README.md`, `sfz_app.zip`

- [x] `questionPatterns.js`, `readingHelp.js` und `glossaryTerms.js` in die Offline-Dateiliste von `sw.js` aufnehmen. Inhaltsversion in `manifest.json` und `sw.js` gleich anheben, App-Version auf v2.2.
- [x] README: Lernziel „Fragen lesen lernen“, Fragearten, Lesehilfe, neue Reihenfolge und neuer Zeitbedarf.
- [x] Update prüfen: Lernstand, offene Vollprüfung und Sicherung aus v2.1 in v2.2 fortsetzen, danach offline laden.
- [x] Beide Testläufe grün, Download-Paket neu bauen, Commit: `chore(release): v2.2`
- [ ] Push, Pull Request und Veröffentlichung entscheidet Marc. Ein Merge nach `main` aktualisiert die öffentliche Seite.

## Bewusst nicht enthalten

- **Neue Fragen:** Der Bestand reicht. Nur „Beste Lösung“ ist mit 10 Foundations-Aufgaben knapp; das lohnt sich erst, wenn du sie durch hast.
- **Fragearten in den JSON-Daten:** Die Erkennung am Text reicht. Ein eigenes Feld hieße, über 600 Aufgaben von Hand zu pflegen.
- **Ergebnis neuer Fragen in der Prüfungsliste:** Es steht nur in der Auswertung. Die gespeicherten Prüfungsergebnisse bleiben unverändert.

## Grenzen der Zahlen

Die Simulation nimmt an, dass du jeden Tag genau eine Einheit machst und jede Aufgabe mit gleicher Wahrscheinlichkeit richtig löst. Echte Lernende lassen Tage aus. Die Werte vergleichen Regeln miteinander, sie sagen deinen Lernstand nicht voraus. Im Kombi-Pfad reichen 30 Minuten am Tag nicht aus, sinnvoll sind dort mindestens 45.

---

## Nachtrag vom 02.01.2027: Foundations-Format

**Befund:** Die 16 offiziellen Foundations-Übungsfragen im Trailhead-Modul [Cert Prep](https://trailhead.salesforce.com/content/learn/modules/cert-prep-salesforce-certified-associate) haben drei Antworten und genau eine richtige. Unsere hatten vier Antworten, und 22 % verlangten zwei. Gemessen wurde nur der Aufbau. Der Exam Guide nennt keine Zahl der Antworten, und 16 Fragen sind eine kleine Stichprobe.

**Umsetzung:**

- Alle 260 Foundations-Fragen und 47 Teilfragen der Lesetexte haben drei Antworten und eine richtige.
- 61 Fragen mit zwei richtigen Antworten sind neu formuliert. `keyChangedIn` verwirft alte Antworten darauf in der Statistik.
- Filter, Fortschritt und Zeitbedarf zeigen „Mehrere Antworten“ nur, wenn der Lernpfad solche Fragen enthält (`patternsIn`).
- Ein gutes Drittel der Fragen nennt die handelnde Person „associate“, die Hälfte fragt mit „should“.
- `tests/foundations-format.test.mjs` sichert das Format ab.
