// tests/e2e/termin.mjs — Prüfungstermin: setzen, neu laden, Anzeige auf „Heute“ und „Fortschritt“, schmale Ansicht.
// Aufruf: npm run test:e2e. E2E_SHOTS=<Ordner> speichert zusätzlich Bilder.

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { addCalendarDays, formatDateDE, todayISO } from "../../sfz_app/js/utils.js";

const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "sfz_app");
const PORT = 8132;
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

const week = (page) => page.locator(".dashboard-week").textContent();

try {
  for (let attempt = 0; ; attempt += 1) {
    if ((await fetch(BASE + "/").catch(() => null))?.ok) break;
    if (attempt > 60) throw new Error("Server nicht bereit");
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  browser = await chromium.launch({ channel: process.env.E2E_CHANNEL });
  const page = await open({});

  // Ohne Termin bleibt alles beim Zwölf-Wochen-Plan.
  await show(page, "dashboard", "heute-ohne-termin");
  assert.equal(await week(page), "Woche 1/12");

  await show(page, "settings", "einstellungen-ohne-termin");
  const input = page.locator("input[name='examDate']");
  const remove = page.getByRole("button", { name: "Termin entfernen" });
  assert.equal(await remove.isVisible(), false);
  await input.fill(inDays(-1));
  await page.waitForSelector("text=Der Prüfungstermin liegt vor dem Startdatum.");
  await input.fill(inDays(35));
  await page.waitForSelector(`text=Prüfungstermin auf ${formatDateDE(inDays(35))} gespeichert.`);
  assert.match(await page.locator(".exam-need").textContent(), /^Dafür brauchst du etwa 40 Minuten pro Tag: für alle Vokabeln, deine Wiederholungen und jede Frageart mindestens sechsmal\. Alle Fragen musst du nicht sehen\. Dein Tagesziel sind 30 Minuten\.$/);
  await page.locator("input[name='startDate']").fill(inDays(40));
  await page.waitForSelector("text=Das Startdatum liegt nach deinem Prüfungstermin.");

  // Der Termin übersteht das Neuladen und bestimmt beide Ansichten.
  await show(page, "settings", "einstellungen-mit-termin");
  assert.equal(await input.inputValue(), inDays(35));
  await show(page, "dashboard", "heute-mit-termin");
  assert.equal(await week(page), "Woche 1/5 · noch 35 Tage bis zur Prüfung");
  await show(page, "progress", "fortschritt-mit-termin");
  await page.locator("#progress-tab-formats").click();
  await page.waitForSelector("h2:has-text('Abschnitt 1 von 3')");
  assert.doesNotMatch(await page.locator("#progress-panel-formats").textContent(), /Monat/);

  await show(page, "settings", "einstellungen-entfernen");
  await remove.click();
  await page.waitForSelector("text=Prüfungstermin entfernt.");
  await show(page, "dashboard", "heute-termin-entfernt");
  assert.equal(await week(page), "Woche 1/12");
  await page.context().close();

  // Kurz vor der Prüfung, am Prüfungstag und danach.
  const soon = await open({ examDate: inDays(3) });
  await show(soon, "dashboard", "heute-drei-tage");
  assert.equal(await week(soon), "Woche 1/1 · noch 3 Tage bis zur Prüfung");
  await show(soon, "settings", "einstellungen-drei-tage");
  assert.match(await soon.locator(".exam-need").textContent(), /^Die Zeit reicht nicht mehr für alle Vokabeln und Fragearten\. Übe gezielt, was dir schwerfällt\. Dein Tagesziel sind 30 Minuten\.$/);
  await soon.context().close();
  const tenDays = await open({ examDate: inDays(10) });
  await show(tenDays, "settings", "einstellungen-zehn-tage");
  assert.match(await tenDays.locator(".exam-need").textContent(), /^Dafür brauchst du etwa \d{2,3} Minuten .* Aufgaben im Prüfungsstil\. So kurz vor der Prüfung schaffst du nicht jede Frageart sechsmal\./);
  await tenDays.context().close();
  const examDay = await open({ startDate: inDays(-20), examDate: inDays(0) });
  await show(examDay, "dashboard", "heute-pruefungstag");
  assert.equal(await week(examDay), "Heute ist deine Prüfung");
  await examDay.context().close();
  // Im Kombi-Pfad nennt das Übungsziel die Zertifizierung, für die es gilt.
  for (const [days, label] of [[0, "Foundations"], [-35, "Administrator"]]) {
    const combined = await open({ certificationPath: "administrator-full", startDate: inDays(days) });
    await combined.goto(BASE + "/#/progress");
    await combined.locator("#progress-tab-formats").click();
    assert.match(await combined.locator("#progress-panel-formats").textContent(), new RegExp(`Ziel: 65 % bei ${label}-Übungsfragen · Noch kein Ergebnis`));
  }

  const over = await open({ startDate: inDays(-20), examDate: inDays(-2) });
  await show(over, "dashboard", "heute-danach");
  assert.match(await week(over), new RegExp(`Dein Prüfungstermin war am ${formatDateDE(inDays(-2))}`));
  await over.locator(".dashboard-week a").click();
  await over.waitForSelector("input[name='examDate']");
  await over.context().close();

  assert.deepEqual(errors, []);
  console.log("E2E-Termin-Test erfolgreich.");
} finally {
  await browser?.close();
  server?.kill();
}
