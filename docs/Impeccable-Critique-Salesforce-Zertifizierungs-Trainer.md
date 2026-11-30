# Impeccable Critique – Salesforce-Zertifizierungs-Trainer

Stabile Fassung der Impeccable-Prüfung vom 2026-11-28 (Quelle: `.impeccable/critique/2026-11-28T16-30-47Z__sfz-app-index-html.md`, gitignored). Die Critique ist eine Quellcode- und Strukturprüfung ohne visuelles Browser-Overlay; der Laufzeitbeleg stammt aus isolierten Chromium-Screenshots und CDP-Scans.

**Ergebnis: 28/40 · Gut** (Vorprüfung: 26/40). Geprüfter Quellstand: `11772b2`.

## Geprüfte Heuristiken

| Heuristik | Punkte |
|---|---:|
| Systemstatus | 3 |
| Nähe zur Lernpraxis | 3 |
| Kontrolle und Freiheit | 3 |
| Konsistenz | 3 |
| Fehlervermeidung | 3 |
| Wiedererkennen | 3 |
| Effizienz | 2 |
| Ästhetik und Reduktion | 2 |
| Fehlerbehebung | 3 |
| Hilfe und Dokumentation | 3 |

## Nachprüfung früherer Befunde

- **Unzutreffender Prüfungsumfang** — behoben im geprüften Fall: ungeeignete Filter sperren den Start, die Startvorschau stimmt mit der Prüfung überein.
- **Undeutliche Zeitregel** — behoben: Knopf und Dialog kündigen die weiterlaufende Zeit an; die Anzeige wechselt live.
- **Zehn Sprungtasten vor der Frage** — teilweise behoben: Übersicht startet geschlossen, auf langen mobilen Seiten verschwindet die Restzeit beim Scrollen.
- **Vermischte Fortschrittswerte** — behoben: Prüfungsanteil, bearbeitet und gefestigt sind separat beschriftet.

## Verbleibende Prioritäten

1. **P1 · ZIP-Download lieferte veraltete UI-Dateien aus** (zum Prüfzeitpunkt; seitdem Änderungen im Arbeitsbaum).
2. **P1 · Unterbrochenen Prüfungsversuch vor versehentlichem Verwerfen schützen** — derselbe Bestätigungsdialog wie beim laufenden Versuch.
3. **P1 · Restzeit und Weiter-Aktion bei langen mobilen Fragen sichtbar halten** — kompakte fixierte Statuszeile.
4. **P2 · Fokus nach Filterkorrektur auf den Prüfungsstart setzen.**
5. **P2 · Bezugsgröße der Trefferquote sichtbar machen** („Prüfungsergebnis · alle Fragen" vs. „Trefferquote · beantwortete Aufgaben").

## Impeccable-Detektor

Statisch 0 Treffer. Zwölf gerenderte Scans (390 × 844 und 1440 × 900, Dunkelmodus) ergaben drei Warnungen an zwei Stellen: `nested-cards` im Filterbereich, `line-length` bei einer langen englischen Prüfungsfrage. Keine gemeldeten typografischen Einzelwort-Umbrüche.
