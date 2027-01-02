// tests/e2e/fragearten.mjs — Lesehilfe, Auswertung und Filter je Frageart, schmale Ansicht.
// Aufruf: npm run test:e2e. E2E_SHOTS=<Ordner> speichert zusätzlich Bilder.

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { addCalendarDays, todayISO } from "../../sfz_app/js/utils.js";
import { answerFirstQuestion } from "./helpers.mjs";

const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "sfz_app");
const PORT = 8133;
const BASE = process.env.E2E_URL?.replace(/\/$/, "") || `http://127.0.0.1:${PORT}`;
const server = process.env.E2E_URL ? null : spawn("python3", ["serve.py", String(PORT)], { cwd: APP_DIR, stdio: "ignore" });
const inDays = (days) => todayISO(addCalendarDays(new Date(), days));
const errors = [];
let browser;

async function open(settings, width = 390) {
  const context = await browser.newContext({ viewport: { width, height: 844 } });
  await context.addInitScript((saved) => {
    if (!localStorage.getItem("salesforce-trainer-settings")) localStorage.setItem("salesforce-trainer-settings", JSON.stringify(saved));
  }, { certificationPath: "foundations", startDate: inDays(0), ...settings });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.on("pageerror", (error) => errors.push(error.message));
  return page;
}

async function show(page, route, name) {
  await page.goto(`${BASE}/#/${route}`);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector("h1");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.equal(overflow, 0, `${name} läuft seitlich über`);
  if (process.env.E2E_SHOTS) await page.screenshot({ path: path.join(process.env.E2E_SHOTS, `${name}.png`) });
}

try {
  for (let attempt = 0; ; attempt += 1) {
    if ((await fetch(BASE + "/").catch(() => null))?.ok) break;
    if (attempt > 60) throw new Error("Server nicht bereit");
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  browser = await chromium.launch({ channel: process.env.E2E_CHANNEL });
  const page = await open({});

  // Lesehilfe: schon vor der Antwort per Tastatur zu öffnen, mit Fragesatz und Tipp.
  await show(page, "learn", "lernen");
  const help = page.locator(".reading-help");
  await help.locator("summary").focus();
  await page.keyboard.press("Enter");
  assert.match(await help.locator("[lang='en']").textContent(), /\S+/);
  assert.match(await help.textContent(), /Die eigentliche Frage:.*Frageart: /s);
  await help.getByRole("button", { name: "Leitfaden Prüfungsenglisch öffnen" }).click();
  await page.locator("dialog[open] button").first().click();
  const width = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.equal(width, 0, "Offene Lesehilfe läuft seitlich über");
  if (process.env.E2E_SHOTS) await page.screenshot({ path: path.join(process.env.E2E_SHOTS, "lesehilfe.png"), fullPage: true });

  // Auswertung: Vor der ersten Antwort ist jede Frageart offen, danach ist eine geübt.
  // Foundations kennt vier Arten, „Mehrere Antworten“ gibt es nur beim Administrator.
  const card = page.locator(".card", { has: page.getByRole("heading", { name: "Fragearten" }) });
  await show(page, "progress", "fortschritt-leer");
  await page.locator("#progress-tab-domains").click();
  assert.equal(await card.locator("li", { hasText: "Noch nicht geübt" }).count(), 4);
  assert.equal(await card.locator("li", { hasText: "Mehrere Antworten" }).count(), 0);
  await page.goto(`${BASE}/#/learn`);
  await answerFirstQuestion(page);
  await show(page, "progress", "fortschritt");
  await page.locator("#progress-tab-domains").click();
  assert.equal(await card.locator("li", { hasText: "1 geübt" }).count(), 1);
  if (process.env.E2E_SHOTS) await card.screenshot({ path: path.join(process.env.E2E_SHOTS, "fragearten.png") });

  // „Gezielt üben“ setzt den Filter.
  await card.getByRole("button", { name: "Gezielt üben: Verneinung" }).click();
  await page.waitForSelector(".mode-list");
  assert.match(await page.locator("#app").textContent(), /Frageart: Verneinung/);
  assert.equal(await page.locator("select[name='pattern']").inputValue(), "negation");
  assert.ok(await page.locator("select[name='pattern']").isVisible(), "Der gesetzte Filter ist zugeklappt");

  // In der Prüfung gibt es keine Hilfe.
  await page.locator("button:has-text('Foundations starten')").click();
  await page.waitForSelector(".exam-question");
  assert.equal(await page.locator(".reading-help").count(), 0);

  // Glossar: Begriffe aus den eigenen Übungsfragen sind auffindbar, aber nur bei einer Suche.
  await show(page, "glossary", "glossar");
  const search = page.locator("input[type=search]");
  const extra = page.locator(".glossary-other-paths");
  assert.equal(await extra.count(), 0);
  assert.equal(await search.getAttribute("placeholder"), "z. B. Datensatz…");
  for (const term of ["Permission Set", "Berechtigung", "Bericht"]) {
    await search.fill(term);
    await extra.locator("h2", { hasText: /^Kommt in deinen Übungsfragen vor \([1-9]/ }).waitFor();
    assert.match(await page.locator(".glossary-count").textContent(), /aus deinen Übungsfragen|Begriff/);
  }
  await search.fill("Permission Set");
  await page.waitForSelector("text=/^0 Treffer im Glossar, \\d+ aus deinen Übungsfragen$/");
  assert.equal(await extra.locator(".glossary-review-btn").count(), 0, "Vormerken hätte im Foundations-Pfad keine Wirkung");
  await search.fill("Datensatz");
  await page.locator(".glossary-list > .glossary-card").first().waitFor();

  assert.deepEqual(errors, []);
  console.log("Fragearten: Lesehilfe, Auswertung, Filter und Prüfung ohne Hilfe in Ordnung.");
} finally {
  await browser?.close();
  server?.kill();
}
