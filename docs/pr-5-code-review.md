# Code Review: PR #5 (`codex/fallakte-petrol` → `main`)

**Titel:** Fallakte in Petrol und Eisgrau umsetzen  
**Geprüfter Stand:** `40e2c0f7418441c5a81bf79932fdcc30b7cf2445`  
**Ergebnis:** Änderungen insgesamt sauber, konsistent und ohne Sicherheits- oder Kontrastmängel (`npm test`: 31/31 Tests bestanden; `sfz_app.zip` stimmt mit allen 41 getrackten Dateien in `sfz_app/` überein). Alle Befunde sind inzwischen behoben (Stand: Nacharbeit vom 2026-12-10).

---

## Befunde (Voraussetzung für Merge)

### 1. Signalwort-Markierung geht bei 1-Frage-Lesepassagen im Abschlussbereich verloren (Mittel) — ✅ behoben
- **Datei:** `sfz_app/js/itemRenderer.js` (`renderReadingPassage`)
- **Befund:** In `renderReadingPassage` kombinierte die Teilfrage-Auswertung bei Passagen mit genau einer Teilfrage (`questions.length === 1`) `content.signalWordAnalysis` und die Analyse der Teilfrage. Der Abschlusszweig von `next()` setzte dagegen nur `content.signalWordAnalysis` und entfernte damit die Markierungen der Teilfrage wieder.
- **Behebung:** Gemeinsames Muster `passageSignalAnalysis` (Passage + Teilfrage bei genau einer Frage). Abschlusszweig und Teilfrage-Auswertung nutzen jetzt beide `revealSignals()`, sodass das Muster identisch bleibt. Mehrteilige Passagen behalten ihr bisheriges Verhalten (Teilfrage zeigt ihre eigene Analyse, Abschluss zeigt die Passage-Analyse).
- **Verifikation:** Browser-Prüfung mit Playwright (Chrome): Ein-Frage-Passage zeigt nach „Weiter“ weiterhin Passage- und Teilfrage-Signalwort; mehrteilige Passage unverändert.

### 2. Unverhältnismäßig großes `logo.png` bläht App und Download-ZIP auf (Mittel) — ✅ behoben
- **Dateien:** `sfz_app/assets/logo.png`, `sfz_app.zip`, `sfz_app/index.html` (Zeilen 8 und 17)
- **Befund:** `sfz_app/assets/logo.png` war `1024 × 1024` px groß (660.846 Bytes, ~645 KB), wurde aber nur als Favicon und als `40 × 40`-Logo verwendet. Dadurch wuchs `sfz_app.zip` auf ~1,0 MB.
- **Behebung:** Logo auf `128 × 128` px reduziert (25.327 Bytes, ~25 KB) — ausreichend für 40-px-Anzeige inklusive 2×-/3×-Displays und Favicon. `sfz_app.zip` wurde neu erzeugt und ist wieder ~381 KB groß; alle 41 Dateien im ZIP sind SHA-256-identisch mit `git ls-files sfz_app`.

### 3. Doppelte `background-color`-Deklaration in `.studio-celebration-card` (Niedrig) — ✅ behoben
- **Datei:** `sfz_app/styles.css`
- **Befund:** `background-color: var(--bg-card);` stand direkt vor `background-color: var(--attention-bg);` und war toter Code.
- **Behebung:** Überflüssige Deklaration entfernt; es bleibt `background-color: var(--attention-bg);`.

---

## Geprüft & unauffällig
- **Sicherheit / DOM:** Neue Signalwort-Markierungen (`renderSignalMarks`, `renderInteractiveScenario`) nutzen ausschließlich `textContent` und `el("mark", ...)` ohne HTML-Injektion.
- **Kontraste (WCAG AA):** Alle angepassten Vorder-/Hintergrundkombinationen im Hell- und Dunkelmodus erreichen mindestens `5.79:1` (z. B. `--attention` auf `--attention-bg`: `6.03:1` dunkel / `5.79:1` hell; `--text-muted` auf `--bg-card`: `7.61:1` dunkel / `5.80:1` hell).
- **ZIP-Integrität:** Alle 41 Dateien in `sfz_app.zip` sind SHA-256-identisch mit `git ls-files sfz_app`.
- **Tests:** `npm test` läuft ohne Fehler durch (31/31 bestanden).
