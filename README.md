# Salesforce-Zertifizierungs-Trainer

Lern-App zur Vorbereitung auf **Salesforce Certified Platform Foundations** und **Salesforce Certified Platform Administrator**. Entstanden als privates Lernprojekt während der DBA-Weiterbildung zum Digital Sales Manager.

Der Trainer verbindet Salesforce-Fachwissen und englisches Leseverständnis auf B1/B2-Niveau. Er bietet einen Zwölf-Wochen-Lernplan, fällige SM-2-Wiederholungen, Glossar, Mini-Prüfungen, Vollprüfungen im offiziellen Umfang und Lernfortschritt nach Exam-Domain.

Die Lernoberfläche nutzt das **Fallakten-Design** in Petrol und Eisgrau (Hellmodus) bzw. tiefem Petrol und Mint (Dunkelmodus): Szenariofragen, Lesepassagen und Mini-Prüfungen zeigen Falltext und Antwortoptionen auf breiten Bildschirmen zweispaltig nebeneinander und stapeln sie auf schmalen Bildschirmen. Nach der Auswertung werden passende Signalwörter direkt im englischen Text hervorgehoben; in Lesepassagen bleibt zusätzlich die manuelle Wortmarkierung verfügbar.

## Online nutzen

Die App läuft ohne Installation unter **[mapoenisch.github.io/salesforce-zertifizierungs-app](https://mapoenisch.github.io/salesforce-zertifizierungs-app/)**. Jede Änderung auf `main` wird nach bestandenen Logiktests automatisch veröffentlicht (`.github/workflows/pages.yml`).

Der Lernstand bleibt im verwendeten Browser und wird nicht hochgeladen. Der Trainer im Lernportal liegt unter derselben Domain und nutzt deshalb im selben Browser denselben Lernstand. Vom lokalen Trainer überträgst du ihn per JSON-Sicherung.

## Lokal starten

1. Öffne im Ordner `sfz_app` das Startskript für [macOS](sfz_app/start-server-mac.command) oder [Windows](sfz_app/start-server-windows.bat). Für die ZIP-Version entpacke [sfz_app.zip](sfz_app.zip) und öffne das Skript im entpackten Ordner.
2. Die App öffnet sich unter [localhost:8000](http://localhost:8000). Die Startskripte verwenden bewusst denselben Port, damit der Lernstand unter derselben Browseradresse erreichbar bleibt. Falls Port 8000 belegt ist, öffne den bereits laufenden Trainer oder beende den anderen Dienst auf diesem Port.
3. Wähle beim ersten Start deinen Lernpfad. Empfohlen ist Foundations, die Prüfung am Ende der Weiterbildung. Die Skripte benötigen Python 3.

Im Repository kannst du den Server auch manuell starten.

    cd sfz_app
    python3 serve.py 8000

Der Lernfortschritt liegt im Browser. Beim ersten Start über die bisherige Adresse und im selben Browserprofil übernimmt die App die Salesforce-Datensätze aus dem bisherigen Speicher. Eine JSON-Sicherung kannst du in den Einstellungen exportieren und importieren.

## Lerninhalte und Dokumentation

Der Trainer enthält 240 Fachbegriffe, 110 Definitions-Matching-Aufgaben, 384 Fragen, 107 Reading-Passagen mit 127 Teilfragen, 30 Praxisaufgaben und 12 Exam-Domains. Die Fragen wurden für das Lernprojekt formuliert. Der Lernreife-Indikator in der Fortschrittsansicht dient als Lernindikator, nicht als Bestehensgarantie.

- [Nutzer- und Technikdokumentation](sfz_app/README.md)
- [Salesforce-Recherche und Quellen](recherche_kontext/01_Recherchebasis_und_Content-Grundlage.md)
- [Produkt- und Datenkonzept](recherche_kontext/02_Produkt_und_Datenkonzept.md)

Die App läuft mit HTML, CSS, JavaScript und statischen JSON-Dateien. Sie verwendet für Einstellungen und Fortschritt die Browserspeicher LocalStorage und IndexedDB.

## Regressionstests

Die 44 Logiktests lassen sich mit Node.js 22 oder neuer und ohne Paketinstallation ausführen:

    npm test
    # bzw. node --test tests/*.test.mjs

Der Browser-Smoke-Test (Onboarding, Lerneinheit, Mini-Prüfung, Vollprüfung, Export/Import) braucht einmalig `npm install` und `npx playwright install chromium`, danach:

    npm run test:e2e

Mit `E2E_URL` läuft derselbe Test gegen eine veröffentlichte Fassung:

    E2E_URL=https://mapoenisch.github.io/salesforce-zertifizierungs-app npm run test:e2e
