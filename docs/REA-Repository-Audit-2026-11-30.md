# REA-Repository-Audit · Salesforce-Zertifizierungstrainer

**Prüfstand:** 30.11.2026 · `content/salesforce-ausbau` · `ad65f8da6f828030ee4218b4f26287c4bc09e214`

Der Trainer hat einen funktionsfähigen lokalen Hauptablauf, ein geprüftes Auslieferungsarchiv und **434 prüfungsähnliche Fragen**. Die wichtigsten Schwächen liegen in der Bedeutung der Lernkennzahlen: Je nach Filter verdoppelt sich bei gleicher Zeit der Prüfungsumfang, eine korrekt geratene Antwort kann als gefestigt gelten und der Planstatus kann ein fehlendes Teilziel verdecken. Die Befunde betreffen diesen Branch und sind mit Code, Daten oder gezielten Proben belegt.

## 1. Prüfumfang und Belege

| Prüfung | Ergebnis |
|---|---|
| Repository-Inventar | 67 versionierte Dateien vor diesem Bericht. Geprüft wurden die App, Daten, Startskripte, Distribution, Tests, Konfiguration und die Projekt- und Rechercheunterlagen als Dokumentationsbestand. |
| REA-Quellgraph | 21 JavaScript-Dateien geparst, 0 Parsefehler, 35.169 AST-Knoten. Die 361 Werkzeugmeldungen sind Analysebeobachtungen. Die Abdeckung dynamischer Beziehungen bleibt partiell, mit 14.010 als unbekannt erfassten semantischen Beziehungen oder Werten. |
| REA-Prüfungspfad | `selectExamItems` ergab 121 Knoten und 181 Kanten. `saveAnswers` ergab 84 Knoten und 105 Kanten. Beide Traces sind statisch und partiell. Die relevanten Entscheidungen wurden im Quelltext nachverfolgt. |
| Repository-Codegraph | Der abgefragte Graph entsprach dem aktuellen Commit. Die Architekturansicht lieferte 0 berechnete Modulgruppen. Die unten dargestellten Schichten folgen den tatsächlichen Imports und Aufrufen. |
| REA-ZIP | 43 Knoten einschließlich Archivwurzel und Verzeichnissen. Der unabhängige ZIP-Vergleich fand 37 reguläre Dateien, keine Dubletten, keine abweichenden Dateiinhalte und keine zusätzlichen ZIP-Dateien. Zwei ignorierte lokale `.DS_Store`-Dateien sind ausgenommen. Das macOS-Startskript ist im ZIP ausführbar. |
| Node | `npm test` bestand 24 von 24 Struktur- und Logiktests. Zusatzproben führten Prüfungsauswahl, SM-2 und Planstatus mit konkreten Eingaben aus. |
| Browser | `npm run test:e2e` bestand in Chromium mit erlaubtem Loopback. Der Standard-Sandboxlauf erreichte den Testserver nicht. Der erfolgreiche Lauf deckt Foundations-Onboarding, Aufruf der Lerneinheit, Abschluss einer Mini-Prüfung sowie JSON-Export und -Import ab. |

Die REA-Belege wurden als [lokales Evidence-Bundle](/private/tmp/salesforce-rea-ad65f8d-2026-11-30.json) gesichert. Das Bundle liegt im temporären Ordner und gehört nicht zum Repository.

REA-Elternbelege:

- App-Graph: `ev_7cc64571e177a93f45b7e0022a57115355da1c679f92ce1adeabf85fe0033beb`
- ZIP: `ev_2459e42d6acfb0c3961f0ab846b3f83b44f3a0005188b447c1f6331f795e3fe9`
- Prüfungsauswahl: `ev_f48aa5ef545fa206ebebb4781a35907df77a1fca2194d14266a7f6ecbe4241e4`
- Lernstand schreiben: `ev_11d7d31dbe4217b13c35963b51807ebd4f418f40964ab6f7240773c7ea03b75b`
- ZIP SHA-256: `608fb91b0ff86f4aaff354df8660df1adf95747fb9fb30846555e799d7871839`

## 2. Aufbau und Verantwortlichkeiten

| Schicht | Ablauf | Bewertung |
|---|---|---|
| Einstieg und Routing | `index.html` lädt Theme, CSS und `app.js`. Der Hash-Router kümmert sich um Verlauf, Fokus, Startfehler und die acht Ansichten. | Direkt nachvollziehbarer Einstieg mit sichtbarem Startfehler, Abbruchsignal und Rückkehrpfad. Alle Ansichten werden statisch importiert. [App-Einstieg](../sfz_app/app.js#L1), [Routing](../sfz_app/app.js#L215) |
| Daten laden | `state.init` lädt Katalog und Datenbank parallel. Der Loader lädt neun JSON-Dateien und behält sie im Speicher. | Klarer Schnitt zwischen Inhalt und UI. Jeder Katalogteil ist für den gemeinsamen Start erforderlich. [Loader](../sfz_app/js/contentLoader.js#L17), [Initialisierung](../sfz_app/js/state.js#L69) |
| Lernen | Dashboard und Lerneinheit teilen sich die Fälligkeitslogik. Der Tagesplan priorisiert Phasenzertifizierung, Fokusdomains und Gewichtung. Der Renderer verarbeitet Karteikarten, Vokabeln, Definitionen, Fragen und Passagen. | Gemeinsame Regeln verhindern abweichende Fälligkeitsmengen. Der Rundenplan reserviert Zeit für neue Inhalte. [Fälligkeit](../sfz_app/js/learning.js#L7), [Rundenplanung](../sfz_app/js/views/learn.js#L324), [Renderer](../sfz_app/js/itemRenderer.js#L25) |
| Üben und Prüfen | Filter → Übungs- oder Prüfungspool → gewichtet ausgewählte Aufgaben → Bewertung → Lernstand. Die Mini-Prüfung ordnet Antwortoptionen pro Versuch neu, hält eine Deadline und bietet gezieltes Nacharbeiten. | Drei klar erkennbare Modi. Unterschiedliche Einheiten für Pool und Ergebnis verursachen die Befunde F01 und F03. [Übungsauswahl](../sfz_app/js/views/quiz.js#L53), [Prüfungsauswahl](../sfz_app/js/views/quiz.js#L722), [Auswertung](../sfz_app/js/views/quiz.js#L1128) |
| Persistenz | IndexedDB hält Fortschritt, Aktivitäten und Abgabemarker. LocalStorage hält Einstellungen, Entwürfe und erledigte Praxisaufgaben. | Fortschritt und Aktivität werden gemeinsam geschrieben. Speicherübergreifende Vorgänge haben eigene Fehlerpfade. [DB](../sfz_app/js/db.js#L67), [Entwürfe](../sfz_app/js/sessionDrafts.js), [Praxisstatus](../sfz_app/js/views/learn.js#L13) |
| Fortschritt | Aktivitäten speisen Wochenvergleich, Domain-Abdeckung, Schwachpunkte und Meilensteine. | Zwei richtige Antworten an unterschiedlichen Kalendertagen sind eine nachvollziehbare Festigungsregel. Die Aussage hängt davon ab, was als richtige Antwort gespeichert wurde. [Lernstatistik](../sfz_app/js/learning.js#L112), [Fortschrittsansicht](../sfz_app/js/views/progress.js#L165) |
| Auslieferung | Statisches HTML, CSS, JavaScript und JSON. Python dient als lokaler Dateiserver auf IPv4-Loopback. | Kein Build-Schritt und keine Laufzeitpakete. Playwright ist eine Entwicklungsabhängigkeit. Browseradresse und Profil bestimmen den Lernspeicher. [Server](../sfz_app/serve.py), [Paketdefinition](../package.json), [Nutzerdokumentation](../sfz_app/README.md) |

## 3. Stärken mit praktischer Wirkung

- **Gemeinsame, atomare Speicherung.** Eine transaktionale Abgabe aktualisiert Aufgabenstand und Aktivität gemeinsam. Abgabemarker für Lernen und Mini-Prüfung verhindern, dass derselbe Speichervorgang beim Wiederaufnehmen doppelt verbucht wird. Die Altbestandsmigration übernimmt Salesforce-Datensätze und setzt ihren Marker gemeinsam mit den übernommenen Daten. [Speichertransaktionen](../sfz_app/js/db.js#L67), [Migration](../sfz_app/js/db.js#L144)
- **Fortsetzen mit stabiler Antwortreihenfolge.** Tages- und Prüfungsentwürfe speichern Position und Sitzungsidentität. Besitzer, Revision und Storage-Ereignisse erkennen typische Tab-Wechsel. Vorhandene Entwürfe ohne Sitzungs-ID werden von der Kompatibilitätslogik berücksichtigt. Die Mini-Prüfung speichert Options-IDs und nutzt sie in der Auswertung. [Lernentwurf](../sfz_app/js/views/learn.js#L132), [Prüfungsentwurf](../sfz_app/js/views/quiz.js#L782)
- **Sinnvolle Abgabegrenzen und Feedback.** Offene Prüfungsfragen bleiben im Ergebnis sichtbar, ohne als gelöste Lernaktivitäten geschrieben zu werden. Mini-Prüfungen erfinden keinen Sicherheitswert. Im Üben gibt es fachliche Auflösung, Signalwortanalyse und Tipps zum Wiederholungstermin. [Prüfungsabgabe](../sfz_app/js/views/quiz.js#L1142), [Feedback](../sfz_app/js/itemRenderer.js#L803)
- **Import vor dem Schreiben validiert.** Sicherungsversion, Trainer, IDs, Formate und Messwerte werden geprüft. Die Oberfläche zeigt die Zahl der betroffenen Datensätze und verlangt bei Ersetzung eine Bestätigung. Eine reine Einstellungssicherung hat einen eigenen Pfad. [Validierung](../sfz_app/js/exportImport.js#L46), [Importdialog](../sfz_app/js/views/settings.js#L145)
- **Begrenzte lokale Angriffsfläche.** Die Standardausführung bindet an Loopback. Die HTML-Richtlinie beschränkt Ressourcen auf die eigene Herkunft. Inhalte laufen überwiegend über `textContent` und native DOM-Elemente. Diese Beobachtungen stammen aus dem Quelltext. [HTML-Richtlinie](../sfz_app/index.html#L6), [DOM-Helfer](../sfz_app/js/utils.js#L5), [Serverbindung](../sfz_app/serve.py#L20)
- **Zugänglichkeitsgrundlagen sind im Code angelegt.** Sprunglink, sichtbare Fokusstile, native Radio- und Checkbox-Eingaben, englische Sprachkennzeichnung, Tastaturbedienung der Fortschrittstabs und Regeln für reduzierte Bewegung und erzwungene Farben. [HTML](../sfz_app/index.html#L15), [Prüfungsfragen](../sfz_app/js/views/quiz.js#L1067), [Fortschrittstabs](../sfz_app/js/views/progress.js#L53), [CSS](../sfz_app/styles.css#L2461)
- **Content-Ausbau erhält den bisherigen Lernstand.** Gegen `5147632` kamen 117 Einzelfragen und 12 Reading-Passagen hinzu. Keine IDs der beiden Kataloge entfallen. Die vorhandenen Fragenstämme, Szenariotexte und Zuordnungen von Antwort-IDs zu Text und Korrektheit der Einzelfragen stimmen überein. [Fragenkatalog](../sfz_app/data/questions.json), [Passagenkatalog](../sfz_app/data/reading-passages.json)
- **Die alten Antwortpositionsprobleme sind am heutigen Bestand adressiert.** 357 Single-Choice-Aufgaben verteilen ihre richtige Position über A/B/C/D mit 90/90/89/88. Die Prüfungsansicht mischt zusätzlich beim Start. Katalog, Manifest und Playwright-Smoke-Test sind im aktuellen Branch vorhanden. [Content-Test](../tests/content.test.mjs), [Optionsreihenfolge](../sfz_app/js/views/quiz.js#L801), [Browser-Smoke](../tests/e2e/smoke.mjs)

## 4. Befunde nach Auswirkung

### F01 · Hoch · Die Mini-Prüfung wechselt zwischen Aufgaben und Teilfragen

Die Auswahl begrenzt übergeordnete Übungen auf zehn. Erst danach entstehen aus jeder Passage bis zu drei sichtbare Prüfungsfragen. Der Admin-Filter „Reading-Passage (mehrteilig)“ liefert **acht Passagen mit 20 Teilfragen**. Der Starttext nennt **20 Fragen in 10 Minuten** und die Metazeile zugleich „20 von max. 10 Fragen“. Bei größeren Pools nennt die Anzeige nur eine Untergrenze. Das Zeitbudget bleibt immer zehn Minuten. Themengewichte werden auf Passagen und einzelne Fragen angewendet, während die Ergebniswertung jede Teilfrage einzeln zählt. Domänen mit mehr Teilfragen pro Passage können dadurch im Ergebnis stärker vertreten sein.

**Beleg:** Node-Probe mit den Katalogdaten. `expandExamItems(selectExamItems(pool, domains, 10))` liefert für den Admin-Mehrteilig-Filter durchgehend 20 Einträge. **Abnahme:** Starttext, Auswahlgrenze, Zeitbudget und Ergebnis verwenden dieselbe Zähleinheit. Der Test enthält einen konkreten Mehrteilig-Filter und prüft die resultierende Domain-Verteilung. [Poolvorschau](../sfz_app/js/views/quiz.js#L53), [UI](../sfz_app/js/views/quiz.js#L297), [Auswahl und Expansion](../sfz_app/js/views/quiz.js#L722)

### F02 · Hoch · „Geraten“ kann Festigung und lange Wiederholungsintervalle erzeugen

Richtig geraten wird als richtig mit Sicherheit 1 gespeichert. Das passt zur rohen Trefferquote. Die Festigungsregel prüft aber nur den booleschen Erfolg und das Datum. Zwei korrekt geratene Treffer an unterschiedlichen Tagen können damit als „gefestigt“ erscheinen. Außerdem kann SM-2 bei späteren Wiederholungen trotz Markierung `later` das Intervall erhöhen. Eine Probe mit vier Vorwiederholungen und bisher 30 Tagen ergibt **71 Tage bis zur nächsten Wiederholung**, obwohl „Geraten“ gewählt wurde. Die Fälligkeitsprüfung folgt dem Datum.

**Beleg:** Direkte SM-2-Probe und Codepfad der Festigung. **Abnahme:** Testfälle für korrekt geraten, korrekt sicher und ohne Selbsteinschätzung zeigen die jeweilige Wirkung auf Trefferquote, Festigung und Fälligkeit. Das Verhalten ist in der UI nachvollziehbar. [Sicherheitsauswahl](../sfz_app/js/itemRenderer.js#L783), [SM-2](../sfz_app/js/sm2.js#L46), [Fälligkeit](../sfz_app/js/learning.js#L7), [Festigung](../sfz_app/js/learning.js#L112)

### F03 · Hoch · Teilweise bearbeitete Passagen können als ganze Passage zählen

Die Prüfung bewertet jede gezeigte Teilfrage. Für den Lernstand fasst sie ausschließlich beantwortete Teilfragen unter der Passagen-ID zusammen. Wer in einer dreiteiligen Passage nur eine Teilfrage richtig beantwortet und zwei offen lässt, kann deshalb einen richtigen Aktivitätseintrag für die gesamte Passage erhalten. Ähnlich speichert das gezielte Nacharbeiten ausgewählter Teilfragen unter derselben Passagen-ID. Über Wiederholungen kann das die Festigung und Reading-Erfüllung erhöhen, obwohl einzelne Teilfragen nie gelöst wurden. Der Tagesmodus prüft demgegenüber die gesamte Passage vor seiner Ergebnisverbuchung.

**Beleg:** Statisch vom Prüfungs- und Übungsmodus bis zur gemeinsamen Speicherung verfolgt. **Abnahme:** Eine korrekte von drei Teilfragen erhöht nur den ausdrücklich definierten Teilfortschritt. Gesamtpassage, Teilfrage und Wochenzählung bleiben konsistent. [Nacharbeiten](../sfz_app/js/views/quiz.js#L765), [Abgabe](../sfz_app/js/views/quiz.js#L1142), [Passagenrenderer](../sfz_app/js/itemRenderer.js#L727), [Wochenzählung](../sfz_app/js/weeklyPlan.js#L57)

### F04 · Hoch · Der Status „12-Wochen-Ziel erreicht“ kann ein fehlendes Teilziel verdecken

`computePlanStatus` summiert neue Vokabeln, Wiederholungen und Reading. Eine wiederholte Lesepassage erhöht zwei Zähler. In einer deterministischen Probe mit Soll **10 neue Vokabeln, 5 Wiederholungen, 5 Reading** und Ist **0 neue Vokabeln, 10 Wiederholungen, 10 Reading** meldet die Funktion nach Planende „12-Wochen-Ziel erreicht“. „Im Plan“ verwendet ebenfalls die Summenlogik. Außerdem endet der Zeitraum für diese Kennzahl nach Woche zwölf, sodass spätere Nachholaktivitäten diesen Status nicht mehr verbessern.

**Beleg:** Direkte Node-Probe und Kalendergrenzen im Code. **Abnahme:** Der Abschluss setzt die Erfüllung aller ausgewiesenen Teilziele voraus. Der Planstatus erläutert, ob er den historischen Stichtag oder den aktuellen Nachholstand beschreibt. [Kennzahlen](../sfz_app/js/weeklyPlan.js#L57), [Planstatus](../sfz_app/js/weeklyPlan.js#L171)

### Weitere Schwächen

| ID · Priorität | Befund und Folge | Prüfkriterium |
|---|---|---|
| F05 · Mittel | **„Vormerkung entfernt“ entfernt derzeit nur das Flag.** Der durch die manuelle Markierung angelegte oder vorgezogene Termin bleibt. Im Neu-Filter bleibt bei zuvor unbekannten Aufgaben zusätzlich ein Fortschrittsdatensatz zurück. Statischer Befund. [Markieren und Entfernen](../sfz_app/js/learning.js#L54), [Neu-Filter](../sfz_app/js/views/quiz.js#L592) | An- und Abwählen stellt den vorherigen Zustand für eine neue sowie eine bereits terminierte Aufgabe her oder erläutert den erhaltenen Termin. |
| F06 · Mittel | **Praxisfortschritt fehlt in Sicherung und Reset.** Erledigte IDs liegen unter einem eigenen LocalStorage-Schlüssel. Sie kehren beim Browserwechsel per JSON-Backup nicht zurück und werden auch bei „Lernfortschritt löschen“ nicht zurückgesetzt. Die Aufgaben werden einzeln und zufällig nach einer Lerneinheit gezeigt. Eine nach Themen aufrufbare Liste fehlt. [Praxisstatus](../sfz_app/js/views/learn.js#L13), [Aufgabenvorschlag](../sfz_app/js/views/learn.js#L465), [Backup und Reset](../sfz_app/js/exportImport.js#L13) | Markieren, exportieren, in frischem Profil wiederherstellen und zurücksetzen ergeben einen klar beschriebenen Praxisstatus. |
| F07 · Mittel | **Inhaltsversion schützt Entwürfe und Sicherungen nicht vor Bedeutungsänderungen.** Das Manifest dient der Anzeige. Prüfungsentwürfe halten Passagen-Teilfragen über Indexschlüssel wie `passage#0`. Werden Teilfragen später umsortiert und behalten dieselben lokalen Options-IDs, kann ein alter Entwurf zur falschen Aufgabe passen. Ein aus dem Katalog entfernter Inhalt kann den gesamten Import blockieren. Im geprüften Ausbau sind keine alten Fragen- oder Passagen-IDs entfallen. [Entwurfsschlüssel](../sfz_app/js/views/quiz.js#L745), [Backup-Validierung](../sfz_app/js/exportImport.js#L71), [Manifestanzeige](../sfz_app/js/views/settings.js#L120) | Alte Entwürfe überstehen Reihenfolgeänderungen per stabiler Teilfrage-ID. Backup-Import meldet nicht mehr zuordenbare Einträge mit nachvollziehbarem Ergebnis. |
| F08 · Mittel | **Startfehler können den angebotenen Retry überleben.** `state.init` verwirft ein abgelehntes Init-Promise. `openDB` behält ein fehlgeschlagenes DB-Promise im selben Tab. Ein DB- oder Migrationsfehler kann daher durch den angebotenen Wiederholungsbutton weiterhin unverändert scheitern. Katalogdateien haben außerdem nur HTTP- und JSON-Parsing vor Benutzung, keine Laufzeit-Schema-Prüfung. [Retry](../sfz_app/app.js#L201), [App-State](../sfz_app/js/state.js#L69), [DB-Initialisierung](../sfz_app/js/db.js#L20), [Loader](../sfz_app/js/contentLoader.js#L17) | Ein einmal simulierter DB-Fehler ist im selben Tab wiederholbar. Eine strukturell falsche Content-Datei erzeugt eine klare Diagnose. |
| F09 · Mittel | **Datenbanktransaktion und Tab-Koordination haben verschiedene Grenzen.** Der Besitzcheck in LocalStorage und der spätere IndexedDB-Commit sind getrennt. Import/Reset ersetzen die DB und entfernen Entwürfe in nachgelagerten Schritten. Bei gleichzeitigem Speichern bleibt ein Timing-Fenster, in dem die Reihenfolge entscheidend ist. Analytisches Risiko ohne Mehrtab-Reproduktion in diesem Lauf. [Speicher- und Entwurfsfolge](../sfz_app/js/views/learn.js#L258), [Import/Reset](../sfz_app/js/exportImport.js#L136) | Zwei Browser-Tabs mit gezielt überlappender Abgabe, Übernahme und Reset haben deterministische Endzustände. |
| F10 · Mittel | **Prüfungs- und Redaktionstests prüfen unterschiedliche Dinge.** `exams.json` bündelt Fakten, der Test kontrolliert Präsenz, Plausibilität und Guide-Domain. Fachliche Korrektheit, aktuelle Bedingungen, Angemessenheit der Distraktoren und CEFR-Einstufung sind damit offen. Quellen sind pro Aufgabe oder Passage im JSON referenziert. Für die XLSX-Redaktion und Überführung in JSON ist im Repository kein Generator oder automatisierter Abgleich vorhanden. [Prüfungsdaten](../sfz_app/data/exams.json), [Test](../tests/content.test.mjs#L93), [Redaktionsdatei](../recherche_kontext/Salesforce-Content-Ausbau-final.xlsx) | Quellenstand separat belegen. Stichproben oder redaktionelle Freigabe je Domäne aufzeichnen und Tabellendaten reproduzierbar gegen JSON prüfen. |
| F11 · Mittel | **Wiederaufnehmen kann die Bearbeitungszeit eines noch nicht geprüften Lernitems verkürzen.** Der Item-Renderer beginnt mit einem neuen `performance.now()`. Antwortzeit wird erst beim Feedback festgehalten. Eine Pause vor dem Prüfen überträgt den früheren Zeitanteil des Items daher nicht. Die Mini-Prüfung akkumuliert Zeit pro Frage, zählt aber auch Zeit im Hintergrund bei weiterhin offener Ansicht. [Item-Zeit](../sfz_app/js/itemRenderer.js#L25), [Feedback-Zeit](../sfz_app/js/itemRenderer.js#L803), [Prüfungszeit](../sfz_app/js/views/quiz.js#L1031) | Dieselbe aktive Bearbeitungszeit ergibt mit und ohne Unterbrechen vergleichbare Messwerte. |
| F12 · Mittel | **Alltagslogik und UI wachsen in denselben Dateien.** `quiz.js` vereint Filter, Zustand, Timer, Storage, Prüfungsauswahl und Ergebnis. `startMiniExam` allein umfasst über 500 Zeilen. `itemRenderer.js` umfasst über 900 Zeilen, `styles.css` rund 2.500. Selektion ist bereits teilweise separat testbar. Der enge Zusammenhang von UI und Sitzungslogik erschwert gezielte Tests für Zeitablauf und Wiederaufnahme. [Prüfungscontroller](../sfz_app/js/views/quiz.js#L782), [Renderer](../sfz_app/js/itemRenderer.js), [Styles](../sfz_app/styles.css) | Sitzungszustand und Bewertung können für Folgeänderungen unabhängig vom DOM geprüft werden, ohne die funktionierenden Ansichten neu zu schreiben. |
| F13 · Mittel | **Die Browserprüfung ist schmaler als der Hauptpfad vermuten lässt.** Der Smoke-Test öffnet „Lernen“, speichert dort aber keine Antwort. Er nimmt keine Sicherung in ein frisches Profil zurück, prüft keine konkreten exportierten Datensätze und verwendet nur Foundations. Mehrteilige Prüfungen, Altentwürfe, Tab-Wechsel, falsche Antworten und dauerhafter Gerätewechsel sind damit nicht im E2E-Pflichtpfad. Es gibt keine versionierte CI-Konfiguration. Der Testserver nutzt einen fixen Port und unterdrückt seine Startfehlermeldungen. [Smoke-Test](../tests/e2e/smoke.mjs#L20), [Testskripte](../package.json) | Kleine Browser-Regressionen für die kritischen Befunde, mit Abfragen des gespeicherten Ergebnisses nach Reload und in einem zweiten Profil. |
| F14 · Niedrig | **Die Auslieferung hat Betriebsgrenzen.** Startskripte öffnen den Browser nach einer festen Verzögerung ohne Bereitschaftsabfrage. `localhost`, `127.0.0.1` und andere Ports haben getrennte Browserdaten. Der Server protokolliert die IP-Adresse, die Skripte öffnen den Hostnamen. Portkonflikt und Datenherkunft stehen in der Doku. Ein Inhaltsupdate lädt beim Neustart rund 1,3 MB JSON ohne HTTP-Cache. Für lokale Nutzung war der Hauptpfad lauffähig. [Start macOS](../sfz_app/start-server-mac.command), [Start Windows](../sfz_app/start-server-windows.bat), [Server](../sfz_app/serve.py), [FAQ](../sfz_app/README.md) | Ein kanonischer Einstieg mit verständlichem Startfehler, ohne Wechsel der bekannten Lernstand-Adresse. Ladezeit messen, bevor der Loader aufgeteilt wird. |
| F15 · Niedrig | **Dokumentation und Katalogstand laufen auseinander.** Beide READMEs nennen 190 Fragen und 95 Passagen. Der Bestand hat 307 und 107. Im Gesamtplan fehlt das verlinkte Impeccable-Critique-Dokument. Die Fortschrittsansicht enthält einen Hinweis zur Lernreifeanzeige, zeigt dort aber keinen separat berechneten Lernreifeindikator. Domain-Abdeckung und Wochenziel sind vorhandene eigene Kennzahlen. [Root-README](../README.md#L20), [App-README](../sfz_app/README.md#L230), [Gesamtplan](./Gesamtplan-Umbau.md#L125), [Fortschritt](../sfz_app/js/views/progress.js#L155) | Bestandszahlen und Links stimmen mit dem Branch überein. Die Doku bezeichnet nur tatsächlich angezeigte Kennzahlen. |

## 5. Inhalt und Prüfungsabdeckung

| Messgröße | Foundations | Administrator | Gesamt |
|---|---:|---:|---:|
| Einzelfragen | 123 | 184 | 307 |
| Passagen | 39 | 68 | 107 |
| Teilfragen aus Passagen | 47 | 80 | 127 |
| Prüfungsähnliche Fragen | 170 | 264 | **434** |
| Davon Multiple Select | 34 | 43 | **77 (17,7 %)** |
| Davon schwierig (`hard`) | 26 | 65 | **91 (21,0 %)** |
| Vokabeln | 84 | 156 | 240 |
| Definitionen | 42 | 68 | 110 |
| Praxisaufgaben | 8 | 22 | 30 |

Zwölf Passagen haben mehr als eine Teilfrage. Damit erfüllt der Katalog alle drei Mengenziele des Ausbauplans. Über exakte, normalisierte Texte wurden innerhalb der jeweiligen Kataloge keine doppelten Fragenstämme, Szenarien, Vokabelbegriffe, Definitionsbegriffe oder Praxistitel gefunden. Redaktionelle Ähnlichkeit ist damit offen. 17 Teilfragen tragen eigene Schwierigkeitswerte, die vom Elternwert abweichen. Der Übungsfilter operiert bei Reading auf dem Elternwert. Bei Auswahl nach Schwierigkeit bekommt man daher unter Umständen Teilfragen einer anderen Stufe. [Ausbauplan](./content-ausbau-plan.md), [Passagenkatalog](../sfz_app/data/reading-passages.json), [Filter](../sfz_app/js/views/quiz.js#L592)

| Domain | Gewicht im Repository | Fragen inklusive Teilfragen |
|---|---:|---:|
| Foundations · Salesforce Ecosystem | 32 % | 54 |
| Foundations · Navigation | 28 % | 48 |
| Foundations · Data Model | 25 % | 42 |
| Foundations · Reports & Dashboards | 15 % | 26 |
| Admin · Data and Analytics Management | 17 % | 45 |
| Admin · Configuration and Setup | 15 % | 40 |
| Admin · Object Manager and Lightning App Builder | 15 % | 40 |
| Admin · Automation | 15 % | 40 |
| Admin · Sales and Marketing Applications | 10 % | 26 |
| Admin · Service and Support Applications | 10 % | 26 |
| Admin · Productivity and Collaboration | 10 % | 26 |
| Admin · Agentforce | 8 % | 21 |

Die Inhaltsmenge passt bis auf Rundung zum im Repository hinterlegten Gewicht und exakt zur geplanten Fragenverteilung. Der Zwölfwochenplan hat für alle drei Pfade zwölf Wochen. Die Summe der neuen Vokabeln entspricht mit 84, 156 und 240 jeweils dem verfügbaren Vokabelbestand. Quellenbericht, Produktkonzept, Referenzunterlagen und Redaktionsdatei dokumentieren Planung und Herkunft. Aktuelle Prüfungsbedingungen sind separat anhand der Salesforce-Guides zu verifizieren. [Gewichte](../sfz_app/data/exam-domains.json), [Wochenplan](../sfz_app/data/weekly-plan.json), [Recherchebasis](../recherche_kontext/01_Recherchebasis_und_Content-Grundlage.md), [Produkt- und Datenkonzept](../recherche_kontext/02_Produkt_und_Datenkonzept.md)

## 6. Reihenfolge der Korrekturen

1. **Prüfungs- und Reading-Einheiten festlegen.** F01 und F03 gemeinsam bearbeiten. Die UI soll Anzahl, Zeit und Gewichtung vor dem Start korrekt nennen. Eine teilweise gelöste Passage braucht einen eindeutigen Fortschrittswert.
2. **Lernkennzahlen ausrichten.** F02 und F04 mit den ausgeführten Zahlenbeispielen absichern. Danach F05 korrigieren, damit „Vormerkung entfernt“ die erwartete Wirkung hat.
3. **Datenübergänge prüfen.** F06 bis F09 mit Backups, alten Entwürfen und zwei Tabs abdecken. Die bestehende gemeinsame DB-Transaktion und den Schutz vor Doppelbuchungen erhalten.
4. **Prüfung und Wartung verbessern.** Den Browser-Smoke um die fehlenden Risikofälle erweitern, die laufenden Inhalte und READMEs abgleichen und die XLSX-Übernahme nachvollziehbar machen. Größere Trennungen im Code können mit den jeweiligen Korrekturen erfolgen.

## 7. Grenzen

Die Laufzeitprüfung fand im vorhandenen Chromium-Smoke-Test statt. Safari, Firefox, Screenreader, echte Mobilgeräte, Windows-Doppelklick und Mehrtab-Rennen wurden in diesem Durchgang nicht praktisch geprüft. Es gab keine flächendeckende fachliche Einzelabnahme aller Lerninhalte, keine Live-Verifikation der Prüfungsbedingungen und keine Rechteprüfung der Rechercheunterlagen. Das REA-Inventar, die Byteprüfung und die Codebefunde beziehen sich auf den angegebenen Stand. Der Audit verändert den Produktcode und die Lerndaten nicht.

## 8. Bearbeitungsstand (Nachtrag 2026-11-30)

| Befund | Stand |
|---|---|
| F01 Prüfungsumfang | Behoben: `examSession.js` zählt Teilfragen als Zähleinheit, `quizPools.js` zeigt Pool und Mini-Prüfungsumfang getrennt. |
| F02 „Geraten“ | Behoben: SM-2 setzt bei `confidence === 1` weder Wiederholungen noch Intervall fort; `summarizeActivity` zählt sie nicht als gefestigt. |
| F03 Teilweise Passagen | Behoben: `aggregateExamAnswers` markiert unvollständige Passagen als `partial`; `saveAnswers` protokolliert sie nur als Aktivität ohne SM-2-Fortschritt. |
| F04 Planstatus | Behoben: `computePlanStatus` verlangt alle Teilziele und zählt Nachholen bis heute. |
| F05 Vormerkung | Behoben: `applyReviewMark`/`applyReviewUnmark` speichern und stellen den vorherigen Termin bzw. Datensatz wieder her. |
| F06 Praxisfortschritt | Behoben: `practiceTasks.js` Export/Import/Reset; Status steht in der Sicherung. |
| F07 Entwürfe/Sicherung | Behoben: stabile Teilfrageschlüssel mit `legacyKey`-Fallback; Import überspringt entferntes Katalogmaterial mit Zählung. |
| F08 Startfehler | Behoben: `init` und `openDB` verwerfen abgelehnte Promises; `validateContent` prüft Pflichtfelder zur Laufzeit. |
| F09 Transaktionen | Behoben: Web-Locks-Schreibsperre, gemeinsame Transaktion, Entwurfsbereinigung im selben Commit (inkl. Rückgabewert-Fix in `replaceLearningData`). |
| F10 Redaktion | Offen (prozessbedingt): Fachliche Einzelabnahme, Quellenstand-Nachweis und XLSX→JSON-Abgleich erfordern redaktionelle Prüfung, keinen Codefix. |
| F11 Bearbeitungszeit | Behoben: `elapsedMs` wird im Tagesentwurf persistiert und in `renderItem` als Basis weiterverwendet; Sichtbarkeitswechsel werden nicht mitgezählt. |
| F12 Code-Trennung | Teilweise: `examSession.js`, `quizPools.js`, `practiceTasks.js`, `views/practice.js` sind DOM-frei extrahiert; `quiz.js`/`itemRenderer.js` bleiben große Dateien. |
| F13 Browserprüfung | Erweitert: Smoke-Test beantwortet die Mini-Prüfung, prüft Export/Import und Persistenz nach Reload. Kein CI-Setup. |
| F14 Betrieb | Teilweise: `serve.py` sendet `no-store`, Portkonflikt und Browserstart (mit Bereitschaftspoll) sind abgesichert; Adressbindung ist dokumentiert, der ~1,3-MB-Content-Load bleibt ungeteilt. |
| F15 Doku | Behoben: README-Zahlen (307 Fragen, 107 Passagen/127 Teilfragen), Impeccable-Critique-Dokument unter `docs/` verlinkt, echter Lernreife-Indikator in der Fortschrittsansicht. |

Verifikation: `npm test` (31 Unit-Tests) und `npm run test:e2e` (Chromium-Smoke mit Mini-Prüfung, Export, Import, Reload-Persistenz) bestehen.
