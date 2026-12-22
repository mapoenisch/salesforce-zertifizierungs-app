# Änderungsübersicht: Texte und Oberfläche

**Datum:** 22.12.2026
**Branch:** `design/text-und-ui-durchlauf`
**Umfang:** neun Durchläufe (anti-ai-slop-writing, impeccable audit und critique, emil-design-eng, frontend-design-agency, modern-web-guidance, unslop, web-design-guidelines, ui-ux-pro-max)

Fragetexte, Antwortoptionen und der Hinweis „Synthetische, prüfungsähnliche Übungsfrage – keine Originalprüfungsfrage.“ sind unverändert.

## Das Wichtigste

1. Sechs Erklärungen nannten einen falschen Antwortbuchstaben. Das ist behoben.
2. Erläuterungen und Texte der Oberfläche sind kürzer und klarer.
3. Alle Seiten haben denselben ruhigen Aktenblatt-Stil. Petrol und Eisgrau bleiben.
4. Dialoge lassen sich mit Escape oder einem Klick daneben schließen.

## 1. Inhaltlicher Fehler

Sechs Erklärungen verwiesen auf „Option b“ oder „Option c“. Die App mischt die Antworten aber, deshalb passte der Buchstabe meist nicht. Jetzt steht dort der Inhalt der Antwort.

Betroffen: `q-adm-001`, `q-adm-005`, `q-fnd-037`, `read-adm-022`, `read-adm-026`, `read-adm-038`

## 2. Texte in den Lerninhalten

132 geänderte Zeilen: Fragen-Erklärungen 71, Lesetexte-Erklärungen 33, Vokabeln 12, Wochenplan 12, Definitionen 4.

| Vorher | Nachher |
|---|---|
| „… ein klassisches Beispiel für ein SaaS-Produkt“ | „… ein Beispiel für ein SaaS-Produkt“ |
| „… frei auf einer Seite anordnen, ganz ohne Code“ | „… frei auf einer Seite anordnen, ohne Code“ |
| „… vorgenommen hat – hilfreich, um unerwartete Änderungen nachzuvollziehen“ | „… vorgenommen hat. So lassen sich unerwartete Änderungen nachvollziehen.“ |
| „>=70% Trefferquote“ | „mindestens 70 % Trefferquote“ |

## 3. Änderungen nach Seite

| Seite | Was neu ist |
|---|---|
| **Startseite (Lernpfad wählen)** | Kurzbeschreibungen der drei Pfade als Sätze statt mit Punkten getrennter Stichworte. |
| **Tutorial** | Kürzere Texte, Begrüßung ohne Ausrufezeichen. |
| **Heute** | Überschrift steht vor der Wochenzeile, doppelte Pfadangabe entfernt. |
| **Lernen** | „Sprachfehler, nicht Fachfehler“ ist ohne Fachbegriff erklärt. „Richtig“ und „Falsch gewählt“ haben gezeichnete Symbole statt Sonderzeichen. |
| **Üben & Testen** | Kürzere Karten und Knöpfe: „Mini-Prüfung starten“ statt „Mini-Prüfung starten (10 Fragen, 10 Min.)“. Umfang und Zeit stehen darüber. |
| **Prüfungsauswertung** | Erklärungsblock ist ausgeblendet, wenn zu keiner Antwort eine Erklärung vorliegt. |
| **Glossar** | Ruhige zweispaltige Liste mit Trennlinien statt einzelner Karten. |
| **Praxis** | Schwierigkeit auf Deutsch („leicht“, „mittel“), mehr Abstand unter „0 von 8 erledigt“. |
| **Fortschritt** | „Trefferquote: 80 % (8 von 10 Antworten richtig)“ statt „(8/10 beantwortet)“. Verständliche Angaben, solange noch nichts beantwortet ist. |
| **Prüfungsenglisch** | Leitfaden neu formuliert, Kästen in Kästen entfernt. |
| **Einstellungen** | Erklärung zum Lernpfad verständlicher. |
| **Fußzeile, Fehlerseite** | Fußzeile als ganze Sätze, Knopf heißt „Zurück zu Heute“. |

## 4. Gestaltung

- **Form:** einheitliche Ecken (4 px bei Blättern, 6 px bei Bedienelementen), feine Linien statt Schatten auf den Karten.
- **Akzentbalken:** Der farbige Balken oben kennzeichnet das Blatt, an dem du gerade arbeitest.
- **Farbe:** Die B2-Kennzeichnung ist blau statt violett.
- **Aufklapper:** überall derselbe Pfeil. Mehrzeilige Texte brechen neben ihm um.

## 5. Bedienung und Technik

- **Dialoge** nutzen die eingebaute Browser-Funktion. Nach dem Schließen springt der Fokus zum auslösenden Knopf zurück.
- **Bewegung:** Dialoge und mobiles Menü blenden weich ein. Wer im System weniger Bewegung einstellt, bekommt sie auch.
- **Tastatur:** Die Reiter unter „Fortschritt“ reagieren zusätzlich auf Pos1 und Ende.
- **Lange Listen:** Der Browser zeichnet Glossareinträge erst, wenn sie in Sichtweite kommen.
- **Begleitdateien:** Browser-Test und App-README sind an die neuen Texte angepasst, `sfz_app.zip` ist neu gebaut.

## 6. Prüfung

| Prüfung | Ergebnis |
|---|---|
| Automatische Tests | 49 von 49 bestanden |
| Durchklick-Test in Chrome | bestanden |
| Screenshots hell/dunkel, Desktop/Handygröße | keine gemeldeten Fehler bei Kontrast, Seitenbreite oder in der Konsole |
| Dialoge | Escape, Klick daneben und Fokus-Rückgabe funktionieren, auch mit dem Ersatzweg für Safari (in Chrome nachgestellt) |
| ZIP | alle 45 Dateien identisch mit dem App-Ordner |

## 7. Offen

- 596 Antwortoptionen haben keinen Erklärungstext. Das war schon vorher so.
- Die rund 4.150 Textfelder wurden nach Mustern durchsucht und in Stichproben gelesen, nicht einzeln.
- Die impeccable critique lief ohne die zwei vorgesehenen Zusatz-Agenten, eine neue Punktzahl gibt es nicht.
- Die Screenshots in `docs/bilder` zeigen noch das alte Aussehen.
- In echtem Safari und auf einem echten Handy wurde nicht getestet.
