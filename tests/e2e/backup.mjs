// tests/e2e/backup.mjs — Automatische Sicherung mit echtem Ordnerzugriff (Port 8125).
// Statt des Auswahldialogs dient das private Dateisystem des Browsers als Ordner.

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { answerFirstQuestion } from "./helpers.mjs";

const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "sfz_app");
const PORT = 8125;
const BASE = process.env.E2E_URL?.replace(/\/$/, "") || `http://127.0.0.1:${PORT}`;
const server = process.env.E2E_URL ? null : spawn("python3", ["serve.py", String(PORT)], { cwd: APP_DIR, stdio: "ignore" });
const errors = [];
let browser;

async function open(setup) {
  const context = await browser.newContext();
  await context.addInitScript(setup);
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.on("pageerror", (err) => errors.push(err.message));
  await page.goto(BASE + "/");
  await page.waitForSelector(".tour-bubble");
  await page.keyboard.press("Escape");
  await page.locator(".onboarding-card-recommended .onboarding-choose-btn").click();
  await page.waitForSelector(".active-path-banner");
  return page;
}

const readFile = (page) => page.evaluate(async () => {
  const root = await navigator.storage.getDirectory();
  return (await (await root.getFileHandle("salesforce-lernstand.json")).getFile()).text();
});

/** Wartet, bis eine Sicherung mit der erwarteten Zahl an Antworten vorliegt, bei `after` eine neuere als diese. */
async function savedEntries(page, count, after = null) {
  let found;
  for (let attempt = 0; attempt < 50; attempt += 1) {
    // Beim Austausch der Datei ist sie im privaten Dateisystem kurz nicht da.
    const text = await readFile(page).catch(() => "");
    const saved = text ? JSON.parse(text) : null;
    found = saved?.activityLog.length;
    if (found === count && saved.exportedAt !== after) return saved;
    await page.waitForTimeout(100);
  }
  assert.equal(found, count, "Zahl der gesicherten Antworten");
}

async function tempotraining(page, { answer = true } = {}) {
  await page.goto(BASE + "/#/quiz");
  await page.locator("button:has-text('Tempotraining starten')").click();
  await page.waitForSelector(".exam-question .fall-option");
  if (answer) await page.locator(".exam-question .fall-option").first().click();
  await page.locator(".exam-actions button:has-text('Abgeben')").click();
  await page.locator("dialog[open] button", { hasText: "Jetzt abgeben" }).click();
  await page.waitForSelector("h1:has-text('Tempotraining ausgewertet')");
}

const examState = (page) => page.evaluate(() => ({
  results: JSON.parse(localStorage.getItem("salesforce-trainer-exam-results") || "[]").length,
  drafts: Object.keys(localStorage).filter((key) => key.startsWith("sfz_mini_exam_v1") && localStorage.getItem(key)).length
}));

/** Eine Prüfung ganz ohne Antworten wird trotzdem gesichert. */
async function emptyExam() {
  const page = await open(() => { window.showDirectoryPicker = () => navigator.storage.getDirectory(); });
  await page.goto(BASE + "/#/settings");
  await page.locator("button:has-text('Ordner auswählen')").click();
  await page.waitForSelector("text=/Zuletzt gesichert/");
  const { exportedAt } = JSON.parse(await readFile(page));
  await tempotraining(page, { answer: false });
  const saved = await savedEntries(page, 0, exportedAt);
  assert.deepEqual(saved?.examResults.map(({ percent }) => percent), [0], "Leere Prüfung fehlt in der Sicherung");

  // Die Vorschau beim Import nennt die Ergebnisse auch ohne Antworten in der Sicherung.
  await page.goto(BASE + "/#/settings");
  await page.locator("input[type='file']").setInputFiles({ name: "s.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(saved)) });
  const dialog = await page.locator("dialog[open]").innerText();
  assert.match(dialog, /Prüfungsergebnisse aus der Sicherung kommen zu deinen vorhandenen dazu/);
  assert.doesNotMatch(dialog, /nur Einstellungen/);
  await page.locator("dialog[open] button", { hasText: "Sicherung übernehmen" }).click();
  await page.waitForSelector("text=Prüfungsergebnisse übernommen.");
  assert.equal((await examState(page)).results, 1, "dieselbe Prüfung zählt nach dem Import nur einmal");
}

/** Der Browser lehnt jede Änderung an den Prüfungsergebnissen ab. */
const blockResults = (page) => page.evaluate(() => {
  for (const method of ["setItem", "removeItem"]) {
    const original = Storage.prototype[method];
    Storage.prototype[method] = function limited(key, ...rest) {
      if (key === "salesforce-trainer-exam-results") throw new DOMException("voll", "QuotaExceededError");
      return original.call(this, key, ...rest);
    };
  }
});

/** Lässt sich das Ergebnis nicht speichern, bleibt die Prüfung für einen zweiten Versuch erhalten. */
async function fullStorage() {
  const page = await open(() => {});
  await blockResults(page);
  await tempotraining(page);
  assert.equal(await page.locator("[role=alert]", { hasText: "Speichern zu wiederholen" }).count(), 1, "Hinweis auf fehlgeschlagenes Speichern fehlt");
  assert.deepEqual(await examState(page), { results: 0, drafts: 1 });

  // Nach dem Neuladen ist wieder Platz: Ergebnis nachgetragen, Antwort nicht doppelt gezählt.
  await page.reload();
  await page.waitForSelector("h1:has-text('Tempotraining ausgewertet')");
  assert.deepEqual(await examState(page), { results: 1, drafts: 0 });
  assert.equal(await page.evaluate(async () => {
    const { createBackup } = await import("./js/exportImport.js");
    return (await createBackup()).activityLog.length;
  }), 1);

  // Import und Löschen sagen es ebenfalls, wenn die Prüfungsergebnisse nicht mitkommen.
  const text = await page.evaluate(async () => JSON.stringify(await (await import("./js/exportImport.js")).createBackup()));
  await page.goto(BASE + "/#/settings");
  await blockResults(page);
  await page.locator("input[type='file']").setInputFiles({ name: "s.json", mimeType: "application/json", buffer: Buffer.from(text) });
  await page.locator("dialog[open] button", { hasText: "Lernstand ersetzen" }).click();
  await page.waitForSelector("text=/Lernstand importiert.*Prüfungsergebnisse konnten nicht übernommen werden/");
  await page.locator("button:has-text('Lernfortschritt löschen')").click();
  await page.locator("dialog[open] button", { hasText: "Fortschritt löschen" }).click();
  await page.waitForSelector("text=/Lernstand gelöscht.*Prüfungsergebnisse konnten nicht gelöscht werden/");
}

async function withFolder() {
  const page = await open(() => { window.showDirectoryPicker = () => navigator.storage.getDirectory(); });
  await page.goto(BASE + "/#/settings");
  await page.locator("button:has-text('Ordner auswählen')").click();
  await page.waitForSelector("text=/Zuletzt gesichert/");
  assert.equal(JSON.parse(await readFile(page)).activityLog.length, 0);

  // Der Ordner bleibt nach dem Neuladen gemerkt, jeder abgeschlossene Test wird gesichert.
  await page.reload();
  await tempotraining(page);
  await savedEntries(page, 1);

  // Eine beendete Lerneinheit ebenso.
  await page.goto(BASE + "/#/learn");
  await answerFirstQuestion(page);
  await page.locator("button", { hasText: "direkt abfragen" }).click();
  await page.locator(".item-options .option-btn").first().click();
  await page.locator(".item-card button", { hasText: "Prüfen" }).click();
  await page.locator(".confidence-wrap .primary-btn").click();
  await page.waitForSelector("text=/3 von \\d+/");
  await page.locator("button:has-text('Einheit beenden')").click();
  await savedEntries(page, 3);

  // Ausschalten während einer laufenden Sicherung bleibt ausgeschaltet.
  assert.equal(await page.evaluate(async () => {
    const backup = await import("./js/autoBackup.js");
    const proto = FileSystemFileHandle.prototype;
    const { createWritable } = proto;
    let stopped;
    // Mitten im Schreiben ausschalten.
    proto.createWritable = async function delayed(...args) {
      stopped ??= backup.stopAutoBackup();
      await new Promise((resolve) => setTimeout(resolve, 200));
      return createWritable.apply(this, args);
    };
    await backup.writeBackupNow();
    await stopped;
    proto.createWritable = createWritable;
    const status = backup.readAutoBackupStatus();
    await backup.chooseBackupFolder();
    return status;
  }), null);

  // Rückweg: löschen, einspielen, gleiche Zahl an Einträgen.
  const text = await readFile(page);
  const before = JSON.parse(text);
  await page.goto(BASE + "/#/settings");
  await page.locator("button:has-text('Lernfortschritt löschen')").click();
  await page.locator("dialog[open] button", { hasText: "Fortschritt löschen" }).click();
  await page.waitForSelector(".active-path-banner");
  await page.goto(BASE + "/#/settings");
  await page.locator("input[type='file']").setInputFiles({ name: "s.json", mimeType: "application/json", buffer: Buffer.from(text) });
  await page.locator("dialog[open] button", { hasText: "Lernstand ersetzen" }).click();
  await page.waitForSelector("text=Lernstand importiert");
  await page.locator("button:has-text('Jetzt sichern')").click();
  const after = await savedEntries(page, before.activityLog.length, before.exportedAt);
  assert.equal(after.activityLog.length, before.activityLog.length, "Aktivitäten nach dem Rückweg");
  assert.equal(after.learningProgress.length, before.learningProgress.length, "Fortschrittseinträge nach dem Rückweg");

  // Entzieht der Browser die Erlaubnis, sagt es die Startseite und bietet den Weg zurück an.
  await page.evaluate(() => { FileSystemHandle.prototype.queryPermission = async () => "prompt"; });
  await page.evaluate(() => { location.hash = "#/quiz"; });
  await page.locator("button:has-text('Tempotraining starten')").click();
  await page.locator(".exam-question .fall-option").first().click();
  await page.locator(".exam-actions button:has-text('Abgeben')").click();
  await page.locator("dialog[open] button", { hasText: "Jetzt abgeben" }).click();
  await page.waitForSelector("h1:has-text('Tempotraining ausgewertet')");
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("sfz-auto-backup")).state === "permission");
  await page.evaluate(() => { location.hash = "#/dashboard"; });
  await page.waitForSelector("text=/Automatische Sicherung .* angehalten/");
  await page.evaluate(() => { FileSystemHandle.prototype.requestPermission = async () => "granted"; });
  await page.locator("button:has-text('Sicherung fortsetzen')").click();
  await page.waitForSelector("text=/Sicherung .* angehalten/", { state: "detached" });
}

async function withoutFolder() {
  const page = await open(() => {
    delete window.showDirectoryPicker;
    window.shared = [];
    navigator.canShare = ({ files }) => files.length === 1;
    navigator.share = async ({ files }) => { window.shared.push(files[0].name); };
  });
  await page.goto(BASE + "/#/settings");
  await page.waitForSelector("button:has-text('Lernstand exportieren')");
  assert.equal(await page.locator("button:has-text('Ordner auswählen')").count(), 0, "Toter Knopf ohne Ordnerzugriff");
  await page.locator("button:has-text('Sicherung teilen')").click();
  await page.waitForSelector("text=Sicherung geteilt");
  assert.match((await page.evaluate(() => window.shared))[0], /^salesforce-lernstand-.*\.json$/);
  // Lehnt das System das Teilen ab, kommt die Datei als Download.
  await page.evaluate(() => { navigator.share = async () => { throw new DOMException("nein", "NotAllowedError"); }; });
  const [download] = await Promise.all([page.waitForEvent("download"), page.locator("button:has-text('Sicherung teilen')").click()]);
  assert.match(download.suggestedFilename(), /^salesforce-lernstand-/);
}

async function plain() {
  const page = await open(() => {
    delete window.showDirectoryPicker;
    Object.defineProperty(navigator, "canShare", { value: undefined });
  });
  await page.goto(BASE + "/#/settings");
  await page.waitForSelector("button:has-text('Lernstand exportieren')");
  assert.equal(await page.locator("button:has-text('Sicherung teilen')").count(), 0, "Toter Knopf ohne Teilen-Funktion");
}

try {
  for (let attempt = 0; ; attempt += 1) {
    if ((await fetch(BASE + "/").catch(() => null))?.ok) break;
    assert.ok(attempt < 60, `Server auf ${BASE} wurde nicht rechtzeitig bereit.`);
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  browser = await chromium.launch({ channel: process.env.E2E_CHANNEL });
  await Promise.all([withFolder(), withoutFolder(), plain(), emptyExam(), fullStorage()]);
  assert.deepEqual(errors, [], `Browser-Fehler: ${errors.join(" | ")}`);
  console.log("Sicherung geprüft: Ordner, Teilen und Download.");
} finally {
  await browser?.close();
  server?.kill();
}
