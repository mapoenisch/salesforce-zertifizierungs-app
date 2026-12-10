# Code Review: PR #5 (`codex/fallakte-petrol` → `main`)

**Titel:** Fallakte in Petrol und Eisgrau umsetzen  
**Geprüfter Stand:** `40e2c0f7418441c5a81bf79932fdcc30b7cf2445`  
**Ergebnis:** Änderungen insgesamt sauber, konsistent und ohne Sicherheits- oder Kontrastmängel (`npm test`: 31/31 Tests bestanden; `sfz_app.zip` stimmt mit allen 41 getrackten Dateien in `sfz_app/` überein). Vor dem Merge sollten die folgenden Befunde bearbeitet werden.

---

## Befunde (Voraussetzung für Merge)

### 1. Signalwort-Markierung geht bei 1-Frage-Lesepassagen im Abschlussbereich verloren (Mittel)
- **Datei:** `sfz_app/js/itemRenderer.js` (Zeilen 809 und 841–843)
- **Befund:** In `renderReadingPassage` kombiniert `revealScenarioSignals` bei Passagen mit genau einer Teilfrage (`questions.length === 1`) beim Beantworten der Teilfrage `content.signalWordAnalysis` und `analysis` der Teilfrage (Zeilen 841–843). Beim Klick auf „Weiter“ in die Passage-Auswertung (`index >= questions.length`) ruft `next()` jedoch `revealScenarioSignals(content.signalWordAnalysis)` (Zeile 809) auf und überschreibt das Muster wieder ausschließlich mit `content.signalWordAnalysis`. Dadurch verschwinden die zuvor hervorgehobenen Signalwörter der Teilfrage aus dem Szenariotext.
- **Lösung:** Im Abschlusszweig von `next()` für `questions.length === 1` ebenfalls `content.signalWordAnalysis` und `questions[0]?.signalWordAnalysis` zusammenführen (oder bewusst einheitlich halten).

### 2. Unverhältnismäßig großes `logo.png` bläht App und Download-ZIP auf (Mittel)
- **Dateien:** `sfz_app/assets/logo.png`, `sfz_app.zip`, `sfz_app/index.html` (Zeilen 8 und 17)
- **Befund:** `sfz_app/assets/logo.png` hat eine Auflösung von `1024 × 1024` px und eine Dateigröße von **660.846 Bytes (~645 KB)** (vorher 18.119 Bytes). In `sfz_app/index.html` wird das Bild ausschließlich als Favicon (`<link rel="icon">`) und als `40 × 40`-Logo (`width="40" height="40"`) verwendet. Dadurch wächst `sfz_app.zip` von 373 KB auf **1.027.765 Bytes (~1,0 MB)**.
- **Lösung:** `sfz_app/assets/logo.png` auf eine für `40 × 40` (inkl. Retina/Favicon, z. B. `128 × 128` oder `160 × 160` px) angemessene Auflösung und Dateigröße optimieren und `sfz_app.zip` anschließend neu erzeugen.

### 3. Doppelte `background-color`-Deklaration in `.studio-celebration-card` (Niedrig)
- **Datei:** `sfz_app/styles.css` (Zeilen 1044–1048)
- **Befund:** In `.studio-celebration-card` steht `background-color: var(--bg-card);` direkt vor `background-color: var(--attention-bg);`. Die erste Zeile ist toter Code und wird unmittelbar überschrieben.
- **Lösung:** Die überflüssige Zeile `background-color: var(--bg-card);` entfernen.

---

## Geprüft & unauffällig
- **Sicherheit / DOM:** Neue Signalwort-Markierungen (`renderSignalMarks`, `renderInteractiveScenario`) nutzen ausschließlich `textContent` und `el("mark", ...)` ohne HTML-Injektion.
- **Kontraste (WCAG AA):** Alle angepassten Vorder-/Hintergrundkombinationen im Hell- und Dunkelmodus erreichen mindestens `5.79:1` (z. B. `--attention` auf `--attention-bg`: `6.03:1` dunkel / `5.79:1` hell; `--text-muted` auf `--bg-card`: `7.61:1` dunkel / `5.80:1` hell).
- **ZIP-Integrität:** Alle 41 Dateien in `sfz_app.zip` sind SHA-256-identisch mit `git ls-files sfz_app`.
- **Tests:** `npm test` läuft ohne Fehler durch (31/31 bestanden).
