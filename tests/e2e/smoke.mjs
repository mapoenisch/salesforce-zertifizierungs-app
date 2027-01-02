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
import { answerFirstQuestion } from "./helpers.mjs";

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

function watch(page) {
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(`console: ${msg.text()}`);
  });
}

const assertNoPauseTexts = async (page) => assert.doesNotMatch(await page.locator("body").textContent(),
  /Under construction|vorübergehend abgeschaltet/, "Die Oberfläche nennt noch einen abgeschalteten Pfad");

/** Erststart in einem frischen Browser: Tutorial beenden und den Lernpfad im Einstieg wählen. */
async function startWith(pathId) {
  const page = await (await browser.newContext()).newPage();
  page.setDefaultTimeout(15000);
  watch(page);
  await page.goto(BASE + "/", { waitUntil: "networkidle" });
  await page.waitForSelector(".tour-bubble");
  await page.keyboard.press("Escape");
  await page.locator(`section[aria-labelledby='onboarding-${pathId}'] .onboarding-choose-btn`).click();
  await page.waitForSelector(".active-path-banner");
  return page;
}

async function openSettings(page) {
  await page.goto(BASE + "/#/settings");
  await page.waitForSelector("select[name='certificationPath']");
}

async function switchPath(page, pathId) {
  await openSettings(page);
  await page.locator("select[name='certificationPath']").selectOption(pathId);
  await page.waitForSelector("text=Lernpfad gespeichert.");
}

async function openQuiz(page) {
  await page.goto(BASE + "/#/quiz");
  await page.waitForSelector(".mode-list");
}

async function submitExam(page) {
  await page.locator(".exam-actions button:has-text('Abgeben')").click();
  await page.locator("dialog[open] button", { hasText: "Jetzt abgeben" }).click();
  await page.waitForSelector("h1:has-text('ausgewertet')");
}

async function checkFirstStarts() {
  const labels = {
    foundations: "Foundations",
    administrator: "Administrator (mit Foundations-Grundwissen)",
    "administrator-full": "Administrator (inkl. Foundations)"
  };
  for (const [pathId, label] of Object.entries(labels)) {
    const page = await startWith(pathId);
    await assertNoPauseTexts(page);
    // Der gespeicherte Pfad bleibt beim nächsten Start erhalten.
    await page.reload({ waitUntil: "networkidle" });
    assert.equal(await page.locator(".active-path-banner").textContent(), `Aktiver Lernpfad: ${label}`);
    // Lernmodus und Fortschritt laufen in jedem Pfad.
    await page.locator(".hero-btn").click();
    await page.waitForSelector(".fallakte");
    await assertNoPauseTexts(page);
    await page.goto(BASE + "/#/progress");
    await page.waitForSelector("#progress-tab-overview");
    await openSettings(page);
    assert.equal(await page.locator("select[name='certificationPath']").inputValue(), pathId);
    assert.equal(await page.locator("select[name='certificationPath'] option:enabled").count(), 3);
    await assertNoPauseTexts(page);
    await page.context().close();
  }
}

async function checkAdministratorExam() {
  const page = await startWith("administrator");
  await openQuiz(page);
  assert.equal(await page.locator("button:has-text('Foundations starten')").count(), 0);
  await page.locator("button:has-text('Administrator starten')").click();
  await page.waitForSelector("h1:has-text('Vollprüfung Administrator')");
  assert.match(await page.locator(".quiz-timer").textContent(), /Restzeit (105:00|104:\d\d)/, "Vollprüfung startet nicht mit 105 Minuten");
  assert.equal(await page.locator(".exam-jump-list button").count(), 65, "Nicht 60 gewertete und 5 ungewertete Fragen");
  assert.doesNotMatch(await page.locator(".exam-run").textContent(), /Wertung|gewertet/, "Ungewertete Fragen sind während der Prüfung erkennbar");
  await page.locator(".exam-question .fall-option").first().click();
  await page.locator("button:has-text('Unterbrechen')").click();
  await page.locator("dialog[open] button", { hasText: "Unterbrechen" }).click();
  await page.waitForSelector("button:has-text('Vollprüfung Administrator fortsetzen')");

  // Im anderen Lernpfad ist der Versuch nicht sichtbar, nach dem Rückwechsel läuft er weiter.
  await switchPath(page, "foundations");
  await openQuiz(page);
  assert.equal(await page.locator("h2:has-text('Unterbrochen')").count(), 0);
  await switchPath(page, "administrator");
  await openQuiz(page);
  await page.reload({ waitUntil: "networkidle" });
  await page.locator("button:has-text('Vollprüfung Administrator fortsetzen')").click();
  await page.waitForSelector(".exam-question");
  assert.match(await page.locator(".exam-stat-answered").textContent(), /^1 von 65 beantwortet/, "Antwort ging beim Fortsetzen verloren");
  await submitExam(page);
  await page.waitForSelector("h1:has-text('Vollprüfung Administrator ausgewertet')");
  const result = await page.locator("#app").textContent();
  assert.match(result, /[01] von 60/);
  assert.match(result, /Bestehensgrenze nicht erreicht: 41 von 60/);
  assert.equal(await page.locator(".exam-review > summary", { hasText: "ohne Wertung" }).count(), 5);

  await page.locator("button:has-text('Zur Übungsauswahl')").click();
  await page.locator("button:has-text('Tempotraining starten')").click();
  await page.waitForSelector(".exam-question");
  await submitExam(page);
  const mini = await page.locator("#app").textContent();
  assert.match(mini, /68 % \(Administrator, 60 Fragen\)/);
  assert.doesNotMatch(mini, /62 %/);
  await page.context().close();
}

/** Meilensteinziel und Prüfungsliste: ohne Ergebnis, nach der Abgabe, nach dem Neuladen und nach dem Löschen. */
async function checkExamResults() {
  const page = await startWith("foundations");
  // Plan in Monat 2: Dort ist das Tempotraining das Ziel.
  await page.evaluate(() => {
    const settings = JSON.parse(localStorage.getItem("salesforce-trainer-settings"));
    const start = new Date();
    start.setDate(start.getDate() - 35);
    const day = [start.getFullYear(), start.getMonth() + 1, start.getDate()].map((part) => String(part).padStart(2, "0")).join("-");
    localStorage.setItem("salesforce-trainer-settings", JSON.stringify({ ...settings, startDate: day }));
  });
  const openMilestone = async () => {
    await page.goto(BASE + "/#/progress");
    await page.reload({ waitUntil: "networkidle" });
    await page.locator("#progress-tab-formats").click();
    return page.locator("#progress-panel-formats").textContent();
  };
  assert.match(await openMilestone(), /Ziel: 80 % im Tempotraining · Noch kein Ergebnis.*Noch keine Prüfung abgegeben/s);
  await page.getByRole("button", { name: "Tempotraining öffnen" }).click();
  await page.waitForFunction(() => document.activeElement?.getAttribute("aria-labelledby") === "mode-exam-title");
  assert.equal(await page.locator(".exam-question").count(), 0, "Der Knopf startet eine Prüfung");

  // Abbrechen speichert nichts, Abgeben schon.
  await page.locator("button:has-text('Tempotraining starten')").click();
  await page.locator("button:has-text('Prüfung abbrechen')").click();
  await page.locator("dialog[open] button", { hasText: "Versuch verwerfen" }).click();
  await page.waitForSelector("text=Tempotraining abgebrochen.");
  assert.match(await openMilestone(), /Noch kein Ergebnis/);
  await openQuiz(page);
  await page.locator("button:has-text('Tempotraining starten')").click();
  await page.locator(".exam-question .fall-option").first().click();
  await submitExam(page);
  const shown = (await page.locator("#app").textContent()).match(/Fragen: (\d+) %/)[1];
  assert.match(await openMilestone(), new RegExp(`Ziel: 80 % im Tempotraining · zuletzt ${shown} % am \\d\\d\\.\\d\\d\\.\\d{4}`));
  assert.equal(await page.locator(".exam-history li").count(), 1);

  await openSettings(page);
  await page.locator("button:has-text('Lernfortschritt löschen')").click();
  await page.locator("dialog[open] button", { hasText: "Fortschritt löschen" }).click();
  await page.waitForSelector(".dashboard-week");
  assert.match(await openMilestone(), /Noch keine Prüfung abgegeben/);
  await page.context().close();
}

async function checkCombinedPathAndSwitch() {
  const page = await startWith("administrator-full");
  await openQuiz(page);
  for (const label of ["Foundations", "Administrator"]) {
    assert.equal(await page.locator(`button:has-text('${label} starten')`).count(), 1, `Kombi-Pfad ohne Vollprüfung ${label}`);
  }

  const card = (term) => page.locator(".glossary-card").filter({ has: page.getByRole("heading", { name: term, exact: true }) });
  const openGlossary = async () => {
    await page.goto(BASE + "/#/glossary");
    await page.waitForSelector(".glossary-card");
  };
  // Je Zertifizierung einen Begriff vormerken: Das ist der Lernstand, der Wechsel überstehen muss.
  await openGlossary();
  await page.locator(".glossary-filters-details > summary").click();
  const marked = {};
  for (const certification of ["foundations", "administrator"]) {
    await page.getByLabel("Zertifizierung").selectOption(certification);
    const first = page.locator(".glossary-card").first();
    assert.equal(await first.locator(".meta-pill").first().textContent(), certification === "administrator" ? "Administrator" : "Foundations");
    marked[certification] = await first.locator("h2").textContent();
    await first.locator(".glossary-review-btn").click();
    await card(marked[certification]).locator(".glossary-review-btn[aria-pressed='true']:not([aria-disabled])").waitFor();
  }

  await switchPath(page, "foundations");
  await openGlossary();
  await page.locator("input[type=search]").fill(marked.administrator);
  await page.waitForTimeout(400);
  // Begriffe aus den eigenen Übungsfragen stehen seit v2.2 in einem eigenen Abschnitt, nie in der Liste des Lernpfads.
  assert.equal(await page.locator(".glossary-list > .glossary-card", { hasText: "Administrator" }).count(), 0,
    "Foundations-Pfad zeigt einen Administrator-Begriff in der eigenen Liste");
  assert.equal(await page.locator(".glossary-other-paths").locator(card(marked.administrator)).count(), await card(marked.administrator).count());
  await page.locator("input[type=search]").fill(marked.foundations);
  await card(marked.foundations).locator(".glossary-review-btn[aria-pressed='true']").waitFor();

  await switchPath(page, "administrator-full");
  await page.reload({ waitUntil: "networkidle" });
  await openGlossary();
  for (const term of Object.values(marked)) {
    await page.locator("input[type=search]").fill(term);
    await card(term).locator(".glossary-review-btn[aria-pressed='true']").waitFor();
  }
  await page.context().close();
}

try {
  await waitForServer();
  // E2E_CHANNEL=chrome nutzt den installierten Chrome statt des Playwright-Browsers.
  browser = await chromium.launch({ channel: process.env.E2E_CHANNEL });
  const context = await browser.newContext();
  const page = await context.newPage();
  watch(page);

  // 1) Onboarding
  await page.goto(BASE + "/", { waitUntil: "networkidle" });
  await page.waitForSelector("h1:has-text('Wähle deinen Lernpfad')");
  assert.ok(await page.locator(".start-intro .start-logo").evaluate((img) => img.complete && img.naturalWidth > 0),
    "Das große Logo auf der Startseite lädt nicht");
  assert.deepEqual(await clickThroughTour(page), ["1/9 Weiter", "2/9 Pfad wählen"],
    "Das Tutorial startet nicht auf der Startseite");
  const recommended = page.locator(".onboarding-card-recommended");
  assert.equal(await recommended.count(), 1, "Genau ein Lernpfad muss empfohlen sein");
  assert.match(await recommended.textContent(), /Empfohlen.*Platform Foundations.*Prüfung am Ende der Weiterbildung/s,
    "Foundations ist nicht als empfohlener Pfad mit Prüfung am Ende der Weiterbildung gekennzeichnet");
  const later = page.locator("section[aria-labelledby='onboarding-later']");
  assert.equal(await later.locator(".onboarding-choose-btn:enabled").count(), 2, "Administrator-Pfade fehlen oder sind nicht wählbar");
  await assertNoPauseTexts(page);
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
  await page.waitForSelector(".fallakte", { timeout: 15000 });
  assert.deepEqual(await clickThroughTour(page), ["1/3 Weiter", "2/3 Weiter", "3/3 Fertig"],
    "Das Tutorial erklärt die Prüfungsfrage am Anfang der Einheit nicht");
  const learnText = await page.locator("#app").textContent();
  assert.ok(/Einheit|Vokabel|Definition|Szenario|Runde/i.test(learnText), "Lerneinheit zeigt keinen erwarteten Inhalt");
  assert.match(await page.title(), /^Heutige Einheit · /, "Der Tab-Titel nennt die geöffnete Ansicht nicht");

  // Die Einheit beginnt mit einer neuen Prüfungsfrage und läuft nach dem Neuladen an derselben Stelle weiter.
  const firstQuestion = await page.locator(".fallakte-question").textContent();
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(await page.locator(".fallakte-question").textContent(), firstQuestion, "Neuladen wechselt die Aufgabe");
  await answerFirstQuestion(page);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector("text=/· 2 von \\d+/");

  assert.match(await page.locator(".confusable li").first().textContent(), /^.+: .{10,}/,
    "Verwechslungsgefahr nennt den Unterschied nicht");

  // 3a) „Direkt abfragen“ führt über Antwort und Prüfen zur nächsten Aufgabe
  const direct = page.locator("button", { hasText: "direkt abfragen" });
  await direct.click();
  await page.locator(".item-options .option-btn").first().click();
  await page.locator(".item-card button", { hasText: "Prüfen" }).click();
  await page.locator(".confidence-wrap .primary-btn").click({ timeout: 5000 });
  await page.waitForSelector("text=/· 3 von \\d+/", { timeout: 5000 });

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
  assert.doesNotMatch(resultText, /68 %|Administrator, 60 Fragen/, "Foundations-Ergebnis nennt die Administrator-Grenze");

  // 4b) Vollprüfung: offizieller Umfang, Fortsetzen nach Reload, Abgabe mit offenen Fragen
  await page.locator("button:has-text('Zur Übungsauswahl')").click();
  await page.waitForSelector(".mode-list");
  assert.equal(await page.locator("button:has-text('Administrator starten')").count(), 0, "Foundations-Pfad bietet die Administrator-Prüfung an");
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
  assert.match(fullText, /Alle 40 gewerteten Fragen waren neu für dich\./, "Vollprüfung nennt neue Fragen nicht");
  assert.match(fullText, /Bestehensgrenze nicht erreicht: 25 von 40/, "Vollprüfung nennt die Bestehensgrenze nicht");
  assert.match(fullText, /Reports & Dashboards \(15 %\): \d+ von 6 richtig/, "Vollprüfung zeigt kein Ergebnis je Thema");

  // 4c) Inhalte wurden seit dem Start entfernt: Die Prüfung läuft mit den übrigen Fragen weiter
  await page.locator("button:has-text('Zur Übungsauswahl')").click();
  await page.locator("button:has-text('Foundations starten')").click();
  await page.locator(".exam-question .fall-option").first().click();
  // Die offenen Fragen der ersten Prüfung gelten jetzt als bekannt, denn ihre Lösung war zu sehen.
  const seen = await page.evaluate(() => {
    const results = JSON.parse(localStorage.getItem("salesforce-trainer-exam-results"));
    const { openIds } = results.find(({ type }) => type === "foundations");
    const draft = JSON.parse(localStorage.getItem("sfz_full_exam_v1:foundations"));
    return { open: openIds.length, wronglyNew: draft.examKeys.filter((key) => openIds.includes(key.split("#")[0]) && !draft.knownKeys.includes(key)) };
  });
  assert.ok(seen.open >= 40, `nur ${seen.open} offene Fragen gespeichert`);
  assert.deepEqual(seen.wronglyNew, [], "Offen gelassene Fragen gelten noch als neu");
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
  assert.equal(backup.examResults.length, 4, "Sicherung enthält nicht alle vier Prüfungsergebnisse");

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

  await page.locator("#progress-tab-formats").click();
  const history = await page.locator(".exam-history").textContent();
  assert.match(history, /Tempotraining · \d+ % \(\d+ von 10\)/);
  assert.match(history, /Vollprüfung Foundations · \d+ % \([01] von 39\) · Bestehensgrenze 62 % nicht erreicht/);

  // 8) Alle drei Lernpfade: Erststart, Vollprüfung Administrator, Kombi-Pfad und Pfadwechsel
  await checkFirstStarts();
  await checkAdministratorExam();
  await checkExamResults();
  await checkCombinedPathAndSwitch();

  assert.deepEqual(errors, [], `Browser-Fehler während des Laufs: ${errors.join(" | ")}`);
  console.log("E2E-Smoke-Test erfolgreich: Onboarding, Einheit, Tempotraining, Vollprüfung, Export, Import und Persistenz laufen.");
} finally {
  if (browser) await browser.close();
  server?.kill();
}
