<p align="center">
  <img src="sfz_app/assets/logo-gross.webp" alt="Logo des Salesforce-Zertifizierungs-Trainers" width="180">
</p>

<h1 align="center">Salesforce-Zertifizierungs-Trainer</h1>

<p align="center">
  Lern-App für <strong>Salesforce Certified Platform Foundations</strong> und <strong>Platform Administrator</strong>. Aktuell: <strong>v2.2</strong>.
</p>

<p align="center">
  <a href="https://mapoenisch.github.io/salesforce-zertifizierungs-app/"><strong>App im Browser öffnen</strong></a> ·
  <a href="https://github.com/mapoenisch/salesforce-zertifizierungs-app/releases/latest">Aktuelles Release</a> ·
  <a href="sfz_app/README.md">Ausführliche Anleitung</a>
</p>

Die Prüfungsfragen sind auf Englisch, die Erklärungen im Trainer auf Deutsch. So übst du Salesforce-Fachwissen und englisches Leseverständnis (B1/B2) zusammen. Ein Zwölf-Wochen-Plan gibt das Tempo vor. Die App läuft ohne Konto, und dein Lernstand bleibt in deinem Browser.

Entstanden ist sie als privates Lernprojekt während der DBA-Weiterbildung zum Digital Sales Manager.

| Startseite | Tutorial beim ersten Start |
|---|---|
| ![Startseite „Heute“ im Hellmodus mit Logo und Knopf „Erste Einheit starten“](docs/bilder/startseite-hell.webp) | ![Tutorial im Dunkelmodus: Sprechblase zu „Heute“ mit dem Knopf „3/9 Weiter“](docs/bilder/tutorial-dunkel.webp) |

## Stand

| Version | Inhalt | Status |
|---|---|---|
| v1.0 | Erste feste Fassung mit Foundations und Administrator | abgeschlossen |
| v1.1 | Fehlerbehebung und Umbau des Lernpfads **Foundations** | abgeschlossen |
| v2.0 | Überarbeitete Administrator-Inhalte, alle drei Lernpfade wählbar | abgeschlossen |
| v2.1 | Prüfungsfragen in der Tageseinheit, Lernplan nach Prüfungstermin, Meilensteine mit echten Prüfungsergebnissen | abgeschlossen |
| **v2.2** | Prüfungsfragen lesen lernen: fünf Fragearten, Lesehilfe auf Deutsch, Fehler zuerst, Vollprüfung mit neuen Fragen | aktuell |

Die drei Lernpfade:

- **Foundations (empfohlen):** die Prüfung am Ende der Weiterbildung, ohne Vorkenntnisse.
- **Platform Administrator:** nur Administrator-Stoff, Foundations sollte sitzen.
- **Platform Administrator (inkl. Foundations):** beides in einem gemeinsamen Zwölf-Wochen-Plan.

Den Lernpfad kannst du in den Einstellungen wechseln. Dein Lernstand bleibt dabei erhalten.

## Wie die Inhalte geprüft sind

**Salesforce-Belege:** Alle 504 Fragen und 107 Lesetexte tragen die Adresse einer offiziellen Salesforce-Seite mit Prüfdatum. Auch alle Fachbegriffe und Definitions-Aufgaben haben jetzt einen eigenen Beleg, bei den Praxisaufgaben nur ein Teil:

| Einträge mit Salesforce-Beleg | Foundations | Administrator |
|---|---:|---:|
| Fragen | 260 von 260 | 244 von 244 |
| Lesetexte | 39 von 39 | 68 von 68 |
| Fachbegriffe | 84 von 84 | 156 von 156 |
| Definitions-Aufgaben | 42 von 42 | 68 von 68 |
| Praxisaufgaben | 1 von 8 | 12 von 22 |

**Stichprobe in Salesforce:** Ein kleiner Teil wurde zusätzlich in einer echten Salesforce Developer Edition nachgesehen.

- **Foundations:** 15 Fragen und Lesetexte zur Bedienung sowie eine Praxisaufgabe, ohne dort etwas zu speichern.
- **Administrator, im Kern bestätigt:** sechs Praxisaufgaben und ein Lesetext. Nicht ausgeführt wurden dabei der Datenimport in der einen und der E-Mail-Versand in einer anderen Aufgabe.
- **Administrator, nur teilweise geprüft:** vier Praxisaufgaben.
- **Administrator, nicht testbar:** zwei Praxisaufgaben zu Agentforce, weil es dort nicht eingeschaltet war.

Alle anderen Inhalte wurden nicht in Salesforce nachgesehen.

## Was die App kann

Das Ziel ist nicht, alle Fragen gesehen zu haben. Sie sind selbst formuliert und kommen so in der echten Prüfung nicht vor. Du sollst erkennen, wie eine englische Prüfungsfrage aufgebaut ist und was sie von dir verlangt, auch wenn dein Englisch nicht stark ist.

- **Tutorial:** Beim ersten Start erklären Sprechblasen die Schaltflächen Schritt für Schritt. In den Einstellungen kannst du es erneut starten.
- **Heute:** zeigt, was in der nächsten Einheit steckt und ob du im Lernplan liegst. Mit Prüfungstermin siehst du auch, wie viele Tage noch bleiben.
- **Tageseinheit (Start über „Heute“):** Etwa 20 bis 40 Minuten mit fälligen Wiederholungen, neuen Prüfungsfragen, Vokabeln, Definitionen und Lesetexten. Zuletzt falsch beantwortete Aufgaben kommen zuerst. Stauen sich Wiederholungen, bringt die App weniger Neues. Wann etwas wiederkommt, richtet sich nach deinen Antworten (SM-2-Verfahren).
- **Format wie in der Prüfung:** Foundations-Fragen haben drei Antworten und eine richtige, Administrator-Fragen vier Antworten und manchmal zwei richtige.
- **Fünf Fragearten:** Mehrere Antworten (nur Administrator), Verneinung, Vorgabe oder Einschränkung, Beste Lösung sowie Situation und Funktion. Die Tageseinheit mischt sie gleichmäßig, „Fortschritt“ zeigt deine Trefferquote je Art, und du kannst jede Art gezielt üben.
- **Lesehilfe:** Beim Lernen und gezielten Üben kannst du unter der Frage aufklappen, was sie verlangt und auf welche Wörter du achten musst. In Prüfungen gibt es sie nicht.
- **Üben & Testen:** freies Üben mit Filtern, Tempotraining (10 Fragen in 10 Minuten) und Vollprüfung im offiziellen Umfang. Die Vollprüfung nimmt zuerst Fragen, die du noch nicht kennst, und sagt am Ende, wie viele neu waren.
- **Glossar:** die Fachbegriffe deines Lernpfads (84 Foundations, 156 Administrator) mit deutscher Erklärung, Beispielsatz und Verwechslungsgefahren. Im Foundations-Pfad findet die Suche auch Administrator-Begriffe, die in deinen Übungsfragen vorkommen.
- **Prüfungsenglisch:** typische Formulierungen, Negationen und eine Lesestrategie für Szenariofragen.
- **Praxis:** Aufgaben für den Trailhead Playground oder eine Developer Edition.
- **Prüfungstermin (optional):** In den Einstellungen eintragen. Sind es weniger als zwölf Wochen, rückt der Plan zusammen, und du siehst, wie viele Minuten du pro Tag brauchst: für alle Vokabeln, deine Wiederholungen und jede Frageart mindestens sechsmal.
- **Fortschritt:** Trefferquote, Schwachpunkte, Abdeckung nach Prüfungsthema, deine letzten Prüfungen und das Meilensteinziel neben deinem letzten Ergebnis.
- **Sicher unterbrechen:** Angefangene Prüfungen und Tageseinheiten werden je Lernpfad gespeichert, auch wenn mehrere Tabs offen sind.

Ändert sich eine Lösung durch eine Korrektur, weist die App darauf hin. Die App hat einen Hell- und einen Dunkelmodus, funktioniert auf Computer, Tablet und Handy und lässt sich mit der Tastatur bedienen.

## Inhalte

| | Foundations | Administrator | Gesamt |
|---|---:|---:|---:|
| Fragen | 260 | 244 | 504 |
| Fachbegriffe | 84 | 156 | 240 |
| Definitions-Aufgaben | 42 | 68 | 110 |
| Lesetexte | 39 | 68 | 107 |
| Praxisaufgaben | 8 | 22 | 30 |

Zu den 107 Lesetexten gehören 127 Teilfragen.

### Vollprüfung

| | Foundations | Administrator |
|---|---:|---:|
| Gewertete Fragen | 40 | 60 |
| Fragen ohne Wertung | 5 | 5 |
| Zeit | 70 Minuten | 105 Minuten |
| Bestehensgrenze | 62 % | 68 % |

In der offiziellen Prüfung sind bis zu fünf Fragen ohne Wertung, die App nimmt immer fünf dazu. Welche das sind, zeigt die App wie in der echten Prüfung nicht an. Erst das Ergebnis kennzeichnet sie. Jeder Lesetext kommt höchstens mit einer Teilfrage vor und jedes Unterthema höchstens zweimal. Ein Tempotraining zwischendurch lässt eine unterbrochene Vollprüfung unberührt.

Die gewerteten Fragen verteilen sich nach den offiziellen Themengewichten:

- **Foundations:** Salesforce Ecosystem 32 %, Navigation 28 %, Data Model 25 %, Reports & Dashboards 15 %
- **Administrator:** Data and Analytics Management 17 %, Configuration and Setup 15 %, Object Manager and Lightning App Builder 15 %, Automation 15 %, Sales and Marketing Applications 10 %, Service and Support Applications 10 %, Productivity and Collaboration 10 %, Agentforce 8 %

Salesforce kann Umfang und Gewichte ändern. Prüfe vor der Anmeldung den offiziellen Exam Guide für [Foundations](https://help.salesforce.com/s/articleView?id=005298979&language=en_US&type=1) oder [Administrator](https://help.salesforce.com/s/articleView?id=005298966&language=en_US&type=1).

## App starten

### Online

Öffne **[mapoenisch.github.io/salesforce-zertifizierungs-app](https://mapoenisch.github.io/salesforce-zertifizierungs-app/)** und wähle beim ersten Start deinen Lernpfad. Für die Prüfung am Ende der Weiterbildung ist Foundations empfohlen. Eine Installation ist nicht nötig.

Nach dem ersten Öffnen läuft die App auch ohne Internet. Ein Update lädt im Hintergrund und gilt ab dem nächsten Öffnen. Bricht es ab, läuft die bisherige Fassung weiter. Lädt die App bei der Umstellung auf diese Fassung einmal nicht, öffne sie mit Internetverbindung erneut.

### Auf dem eigenen Computer

Du brauchst Python 3.

1. Lade [sfz_app.zip](sfz_app.zip) herunter und entpacke die Datei.
2. Öffne im entpackten Ordner das Startskript: `start-server-mac.command` für macOS oder `start-server-windows.bat` für Windows.
3. Die App öffnet sich unter [localhost:8000](http://localhost:8000).

Falls macOS oder Windows beim ersten Start warnt, hilft die [ausführliche Anleitung](sfz_app/README.md#1-app-starten). Ist Port 8000 belegt, läuft der Trainer vielleicht schon. Sonst beende das andere Programm auf diesem Port.

Im Repository startest du den Server auch von Hand:

```bash
cd sfz_app
python3 serve.py 8000
```

## Dein Lernstand

Antworten, Wiederholungen und Einstellungen liegen nur in deinem Browser und werden nicht hochgeladen. Das heißt auch:

- Löschst du die Browserdaten, ist der Lernstand weg. Sichere ihn deshalb unter **Einstellungen**:
  - **Chrome und Edge am Computer:** einmal einen Ordner wählen, zum Beispiel in iCloud Drive. Danach sichert die App nach jeder Einheit und Prüfung von selbst.
  - **iPhone, iPad und Safari:** „Sicherung teilen“ antippen und einen Speicherort wählen.
  - **Überall:** „Lernstand exportieren“ lädt die Sicherung als JSON-Datei herunter.
- Laufende Prüfungen und angefangene Einheiten sind nicht in der Sicherung.
- Mit dieser Datei überträgst du ihn auch auf ein anderes Gerät oder von der lokalen in die Online-Fassung.
- Der Salesforce-Trainer im Lernportal liegt unter derselben Internetadresse und nutzt im selben Browser denselben Lernstand.

## Für Entwickler

Die App besteht aus HTML, CSS, JavaScript-Modulen und JSON-Dateien, ohne Framework und ohne Build-Schritt. Fortschritt liegt in IndexedDB, Einstellungen in LocalStorage.

| Ordner | Inhalt |
|---|---|
| `sfz_app/` | die App |
| `sfz_app/data/` | Fragen, Vokabeln, Lesetexte und Lernplan |
| `sfz_app/js/views/` | die einzelnen Ansichten |
| `tests/` | Logiktests und Browser-Test |
| `docs/recherche_kontext/` | Recherche und Quellen |
| `docs/bilder/` | Logo-Vorlage und Screenshots |

**Logiktests** (Node.js 22 oder neuer, keine Installation nötig):

```bash
npm test
```

**Browser-Test** (Tutorial, Lerneinheit, Tempotraining, Vollprüfung, Sicherung, Update ohne Netz und Darstellung auf kleinen Geräten), einmalig vorbereiten:

```bash
npm install
```

```bash
npx playwright install chromium
```

Danach starten:

```bash
npm run test:e2e
```

Derselbe Test läuft auch gegen die Online-Fassung:

```bash
E2E_URL=https://mapoenisch.github.io/salesforce-zertifizierungs-app npm run test:e2e
```

Jede Änderung auf `main` geht nach bestandenen Logiktests automatisch online ([pages.yml](.github/workflows/pages.yml)).

### Weitere Dokumente

- [Anleitung und Technik im Detail](sfz_app/README.md)
- [Recherche und Quellen](docs/recherche_kontext/01_Recherchebasis_und_Content-Grundlage.md)
- [Produkt- und Datenkonzept](docs/recherche_kontext/02_Produkt_und_Datenkonzept.md)
- [Prüfungsinhalte Englisch – Deutsch](docs/recherche_kontext/03_Pruefungsinhalte_Englisch-Deutsch.md)
- [CRM-Grundlagen und Lernplan](docs/recherche_kontext/04_CRM-Grundlagen_und_Lernplan.md)
- [Quellen für Übungsfragen](docs/recherche_kontext/05_Quellen_fuer_Uebungsfragen.md)
- [Glossar mit 234 Begriffen](docs/recherche_kontext/06_Glossar.md)

## Rechtlicher Hinweis

Dies ist ein privates Lernprojekt ohne Verbindung zu Salesforce. „Salesforce“ und die Namen der Produkte und Zertifizierungen sind Marken von Salesforce.

Alle Übungsfragen sind selbst formuliert. Die App enthält keine Originalprüfungsfragen und keine „Exam Dumps“. Die Lernreife-Anzeige ist ein Lernindikator und keine Bestehensgarantie.
