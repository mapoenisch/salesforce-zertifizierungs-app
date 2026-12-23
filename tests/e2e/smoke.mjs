// tests/e2e/smoke.mjs — Browser-Smoke-Test der laufenden App (Playwright, Chromium).
// Deckt den Pflichtpfad ab: Onboarding → Dashboard → Lerneinheit → Tempotraining →
// Vollprüfung → JSON-Export → JSON-Import. Läuft gegen einen eigenen lokalen Server auf Port 8123
// oder mit E2E_URL gegen eine veröffentlichte Fassung.
//
// Aufruf: npm run test:e2e   (nach `npm install` und `npx playwright install chromium`)

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const APP_DIR = path.join(ROOT, "sfz_app");
const PORT = 8123;
const BASE = process.env.E2E_URL?.replace(/\/$/, "") || `http://127.0.0.1:${PORT}`;

const server = process.env.E2E_URL ? null : spawn("python3", ["serve.py", String(PORT)], { cwd: APP_DIR, stdio: "ignore" });

async function waitForServer(timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(BASE + "/");
      if (res.ok) return;
    } catch {
      // Server startet noch
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Server auf ${BASE} wurde nicht rechtzeitig bereit.`);
}

/** Klickt das Tutorial der aktuellen Ansicht durch und gibt die Beschriftungen der Weiter-Knöpfe zurück. */
async function clickThroughTour(page) {
  const labels = [];
  const next = page.locator(".tour-next");
  await next.waitFor({ timeout: 15000 });
  while (await next.count()) {
    labels.push((await next.innerText()).replace(/\s+/g, " ").trim());
    assert.ok(await page.locator(".tour-spot").isVisible(), `Sprechblase ${labels.at(-1)} zeigt auf nichts`);
    await next.click();
  }
  return labels;
}

const errors = [];
let browser;

try {
  await waitForServer();
  // E2E_CHANNEL=chrome nutzt den installierten Chrome statt des Playwright-Browsers.
  browser = await chromium.launch({ channel: process.env.E2E_CHANNEL });
  const context = await browser.newContext();
  const page = await context.newPage();
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(`console: ${msg.text()}`);
  });

  // 1) Onboarding
  await page.goto(BASE + "/", { waitUntil: "networkidle" });
  await page.waitForSelector("h1:has-text('Dein Lernpfad')");
  assert.ok(await page.locator(".start-intro .start-logo").evaluate((img) => img.complete && img.naturalWidth > 0),
    "Das große Logo auf der Startseite lädt nicht");
  assert.deepEqual(await clickThroughTour(page), ["1/9 Weiter", "2/9 Pfad wählen"],
    "Das Tutorial startet nicht auf der Startseite");
  const recommended = page.locator(".onboarding-card-recommended");
  assert.equal(await recommended.count(), 1, "Genau ein Lernpfad muss empfohlen sein");
  assert.match(await recommended.textContent(), /Empfohlen.*Platform Foundations.*Prüfung am Ende der Weiterbildung/s,
    "Foundations ist nicht als empfohlener Pfad mit Prüfung am Ende der Weiterbildung gekennzeichnet");
  const later = page.locator("section[aria-labelledby='onboarding-later']");
  assert.equal(await later.getByText("Under construction", { exact: true }).count(), 2, "Administrator-Pfade fehlen oder tragen keinen Hinweis");
  assert.equal(await later.locator(".onboarding-choose-btn:disabled").count(), 2, "Abgeschaltete Administrator-Pfade sind noch wählbar");
  assert.equal(await page.getByText("vorübergehend abgeschaltet").count(), 0, "Hinweis erscheint auch ohne früheren Administrator-Pfad");
  // Wer bisher einen Administrator-Pfad hatte, landet im Einstieg und bekommt den Grund genannt.
  await page.evaluate(() => {
    const key = "salesforce-trainer-settings";
    localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)), certificationPath: "administrator-full" }));
  });
  await page.reload({ waitUntil: "networkidle" });
  await page.getByText("vorübergehend abgeschaltet").waitFor();
  await recommended.locator(".onboarding-choose-btn").click();
  await page.waitForSelector(".active-path-banner", { timeout: 15000 });

  // 2) Dashboard zeigt Lernpfad und Startaktion
  const banner = await page.locator(".active-path-banner").first().textContent();
  assert.match(banner, /Foundations/, "Dashboard zeigt nicht den Foundations-Pfad");
  const todayLabels = await clickThroughTour(page);
  assert.equal(todayLabels[0], "3/9 Weiter", "Das Tutorial zählt auf „Heute“ nicht weiter");
  assert.equal(todayLabels.at(-1), "9/9 Fertig", "Das Tutorial endet nicht bei 9/9");

  // 3) Lerneinheit startet und zeigt ein Item
  await page.locator(".hero-btn").click();
  await page.waitForSelector(".item-card, .card", { timeout: 15000 });
  await clickThroughTour(page);
  const learnText = await page.locator("#app").textContent();
  assert.ok(/Einheit|Vokabel|Definition|Szenario|Runde/i.test(learnText), "Lerneinheit zeigt keinen erwarteten Inhalt");
  assert.match(await page.title(), /^Heutige Einheit · /, "Der Tab-Titel nennt die geöffnete Ansicht nicht");

  assert.match(await page.locator(".confusable li").first().textContent(), /^.+: .{10,}/,
    "Verwechslungsgefahr nennt den Unterschied nicht");

  // 3a) „Direkt abfragen“ führt über Antwort und Prüfen zur nächsten Aufgabe
  const direct = page.locator("button", { hasText: "direkt abfragen" });
  await direct.click();
  await page.locator(".item-options .option-btn").first().click();
  await page.locator(".item-card button", { hasText: "Prüfen" }).click();
  await page.locator(".confidence-wrap .primary-btn").click({ timeout: 5000 });
  await page.waitForSelector("text=/2 von \\d+/", { timeout: 5000 });

  // 3b) Beim Laden springt das Layout nicht
  await page.reload({ waitUntil: "networkidle" });
  const shift = await page.evaluate(() => new Promise((resolve) => {
    let sum = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) if (!entry.hadRecentInput) sum += entry.value;
    }).observe({ type: "layout-shift", buffered: true });
    setTimeout(() => resolve(sum), 300);
  }));
  assert.ok(shift < 0.1, `Layout springt beim Laden (${shift.toFixed(2)})`);

  // 4) Tempotraining: alle Fragen beantworten und abgeben
  await page.locator("#nav a.nav-link", { hasText: "Üben & Testen" }).click();
  await page.waitForSelector("button:has-text('Tempotraining starten')", { timeout: 15000 });
  await page.waitForSelector(".tour-bubble");
  await page.keyboard.press("Escape"); // beendet das Tutorial für alle weiteren Ansichten
  assert.equal(await page.locator(".tour-layer").count(), 0, "Escape beendet das Tutorial nicht");
  await page.locator("button:has-text('Tempotraining starten')").click();
  await page.waitForSelector(".exam-question", { timeout: 15000 });

  for (let step = 0; step < 25; step += 1) {
    const done = await page.locator("h1:has-text('ausgewertet'), h1:has-text('Zeit abgelaufen')").count();
    if (done) break;
    const option = page.locator(".exam-question .fall-option").first();
    if (await option.count()) await option.click();
    const nextBtn = page.locator(".quiz-nav button", { hasText: "Weiter" });
    if (await nextBtn.isEnabled()) {
      await nextBtn.click();
    } else {
      await page.locator(".exam-actions button:has-text('Abgeben')").click();
    }
    await page.waitForTimeout(200);
  }
  await page.waitForSelector("h1:has-text('ausgewertet'), h1:has-text('Zeit abgelaufen')", { timeout: 15000 });
  const resultText = await page.locator("#app").textContent();
  assert.match(resultText, /\d+ von \d+/, "Tempotraining zeigt kein Ergebnis");

  // 4b) Vollprüfung: offizieller Umfang, Fortsetzen nach Reload, Abgabe mit offenen Fragen
  await page.locator("button:has-text('Zur Übungsauswahl')").click();
  await page.locator("button:has-text('Foundations starten')").click();
  await page.waitForSelector("h1:has-text('Vollprüfung Foundations')", { timeout: 15000 });
  assert.match(await page.locator(".quiz-timer").textContent(), /Restzeit (70:00|69:\d\d)/, "Vollprüfung startet nicht mit 70 Minuten");
  assert.equal(await page.locator(".exam-jump-list button").count(), 45, "Vollprüfung enthält nicht 40 gewertete und 5 ungewertete Fragen");
  assert.doesNotMatch(await page.locator(".exam-run").textContent(), /Wertung|gewertet/, "Ungewertete Fragen sind während der Prüfung erkennbar");
  await page.locator(".exam-question .fall-option").first().click();
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector("h2:has-text('Unterbrochen: Vollprüfung Foundations')", { timeout: 15000 });
  assert.ok(await page.locator("button:has-text('Foundations starten')").isDisabled(), "Zweite Prüfung lässt sich parallel starten");
  // Ein Tempotraining dazwischen lässt die laufende Vollprüfung unberührt.
  await page.locator("button:has-text('Tempotraining starten')").click();
  await page.locator(".exam-question .fall-option").first().click();
  await page.locator(".exam-actions button:has-text('Abgeben')").click();
  await page.locator("dialog[open] button", { hasText: "Jetzt abgeben" }).click();
  await page.waitForSelector("h1:has-text('Tempotraining ausgewertet')", { timeout: 15000 });
  await page.locator("button:has-text('Zur Übungsauswahl')").click();
  await page.locator("button:has-text('Vollprüfung Foundations fortsetzen')").click();
  await page.waitForSelector("h1:has-text('Vollprüfung Foundations')", { timeout: 15000 });
  assert.match(await page.locator(".exam-stat-answered").textContent(), /^1 von 45 beantwortet/, "Antwort ging beim Neuladen verloren");
  await page.locator(".exam-actions button:has-text('Abgeben')").click();
  assert.match(await page.locator("dialog[open] .primary-btn").textContent(), /Weiterprüfen/,
    "Bei offenen Fragen muss Weiterprüfen der betonte Knopf sein");
  await page.locator("dialog[open] button", { hasText: "Jetzt abgeben" }).click();
  await page.waitForSelector("h1:has-text('Vollprüfung Foundations ausgewertet')", { timeout: 15000 });
  const fullText = await page.locator("#app").textContent();
  assert.match(fullText, /[01] von 40/, "Vollprüfung zeigt kein Ergebnis");
  assert.equal(await page.locator(".exam-review > summary", { hasText: "ohne Wertung" }).count(), 5,
    "Das Ergebnis kennzeichnet die ungewerteten Fragen nicht");
  assert.match(fullText, /Bestehensgrenze nicht erreicht: 25 von 40/, "Vollprüfung nennt die Bestehensgrenze nicht");
  assert.match(fullText, /Reports & Dashboards \(15 %\): \d+ von 6 richtig/, "Vollprüfung zeigt kein Ergebnis je Thema");

  // 4c) Inhalte wurden seit dem Start entfernt: Die Prüfung läuft mit den übrigen Fragen weiter
  await page.locator("button:has-text('Zur Übungsauswahl')").click();
  await page.locator("button:has-text('Foundations starten')").click();
  await page.locator(".exam-question .fall-option").first().click();
  await page.locator("button:has-text('Unterbrechen')").click();
  await page.locator("dialog[open] button", { hasText: "Unterbrechen" }).click();
  await page.waitForSelector("button:has-text('Vollprüfung Foundations fortsetzen')");
  await page.evaluate(() => {
    const draft = JSON.parse(localStorage.getItem("sfz_full_exam_v1:foundations"));
    // Die letzte gewertete Frage, damit sich das Ergebnis auf 39 verkürzt.
    const index = draft.examKeys.findLastIndex((key) => !draft.unscoredKeys.includes(key));
    draft.examKeys[index] = "entfernte-frage";
    localStorage.setItem("sfz_full_exam_v1:foundations", JSON.stringify(draft));
  });
  await page.reload({ waitUntil: "networkidle" });
  await page.locator("button:has-text('Vollprüfung Foundations fortsetzen')").click();
  await page.waitForSelector("text=/Überarbeitete Fragen seit dem Start: 1\\. .* übrigen 44/");
  assert.match(await page.locator(".exam-stat-answered").textContent(), /^1 von 44 beantwortet/,
    "Eine entfernte Frage verwirft die übrigen Antworten");
  await page.locator(".exam-actions button:has-text('Abgeben')").click();
  await page.locator("dialog[open] button", { hasText: "Jetzt abgeben" }).click();
  await page.waitForSelector("text=/[01] von 39/");

  // 5) Export erzeugt eine JSON-Sicherung
  await page.locator("a.header-utility-link", { hasText: "Einstellungen" }).click();
  await page.waitForSelector("button:has-text('Lernstand exportieren')", { timeout: 15000 });
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 15000 }),
    page.locator("button:has-text('Lernstand exportieren')").click()
  ]);
  const backupPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "sfz-e2e-")), "backup.json");
  await download.saveAs(backupPath);
  assert.match(download.suggestedFilename(), /^salesforce-lernstand-.*\.json$/, "Unerwarteter Dateiname der Sicherung");
  const backup = JSON.parse(fs.readFileSync(backupPath, "utf8"));
  assert.equal(backup.exportVersion, 1, "Sicherung hat unerwartete Version");
  assert.ok(Array.isArray(backup.learningProgress), "Sicherung enthält keinen Fortschritt");

  // 6) Import der eben erstellten Sicherung läuft mit Vorschau und Bestätigung
  await page.locator("input[type='file'][accept*='json']").setInputFiles(backupPath);
  await page.waitForSelector("dialog[open]", { timeout: 10000 });
  await page.locator("dialog[open] button", { hasText: "Lernstand ersetzen" }).click();
  await page.waitForSelector("text=Lernstand importiert", { timeout: 15000 });

  // 7) Der importierte Lernstand bleibt nach einem Reload in einem frischen Seitenzustand erhalten
  await page.reload({ waitUntil: "networkidle" });
  await page.locator("#nav a.nav-link", { hasText: "Fortschritt" }).click();
  await page.waitForSelector("text=Antworten richtig", { timeout: 15000 });
  const progressText = await page.locator("#app").textContent();
  assert.match(progressText, /\(\d+ von [1-9]\d* Antworten richtig\)/,
    "Fortschritt zeigt nach Import und Reload keine beantworteten Aufgaben");

  assert.deepEqual(errors, [], `Browser-Fehler während des Laufs: ${errors.join(" | ")}`);
  console.log("E2E-Smoke-Test erfolgreich: Onboarding, Einheit, Tempotraining, Vollprüfung, Export, Import und Persistenz laufen.");
} finally {
  if (browser) await browser.close();
  server?.kill();
}
