// tests/e2e/tabs.mjs — Laufende Prüfung bleibt geschützt: zweiter Tab und Wechsel des Lernpfads (Port 8127).

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "sfz_app");
const PORT = 8127;
const BASE = process.env.E2E_URL?.replace(/\/$/, "") || `http://127.0.0.1:${PORT}`;
const server = process.env.E2E_URL ? null : spawn("python3", ["serve.py", String(PORT)], { cwd: APP_DIR, stdio: "ignore" });
const errors = [];
let browser;

const draft = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("sfz_full_exam_v1:foundations")));
const startButton = (page, name = "Foundations") => page.locator(`button:has-text('${name} starten')`);

async function openQuiz(context) {
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  page.on("pageerror", (err) => errors.push(err.message));
  await page.goto(BASE + "/#/quiz");
  await page.waitForSelector(".mode-list");
  return page;
}

try {
  browser = await chromium.launch(process.env.E2E_CHANNEL ? { channel: process.env.E2E_CHANNEL } : {});
  if (server) await new Promise((resolve) => setTimeout(resolve, 800));
  const context = await browser.newContext();
  const first = await context.newPage();
  first.setDefaultTimeout(5000);
  first.on("pageerror", (err) => errors.push(err.message));
  await first.goto(BASE + "/");
  await first.waitForSelector(".tour-bubble");
  await first.keyboard.press("Escape");
  await first.locator(".onboarding-card-recommended .onboarding-choose-btn").click();
  await first.waitForSelector(".active-path-banner");
  await first.goto(BASE + "/#/quiz");
  await startButton(first).waitFor();

  // Beide Tabs zeigen die Auswahl, dann startet der erste die Prüfung.
  const second = await openQuiz(context);
  await startButton(first).click();
  await first.locator(".exam-question input").first().check();
  const { sessionId } = await draft(first);
  await startButton(second).click();
  await second.locator("h2:has-text('Unterbrochen: Vollprüfung')").waitFor();
  assert.equal((await draft(first)).sessionId, sessionId, "Zweiter Tab hat die laufende Prüfung ersetzt");
  assert.equal((await draft(first)).answers.length, 1);

  // Der erste Tab antwortet weiter. Die Karte im zweiten kennt diesen Stand nicht und darf ihn nicht löschen.
  await first.locator(".quiz-nav button:has-text('Weiter')").click();
  await first.locator(".exam-question input").first().check();
  await second.locator("button:has-text('Verwerfen')").click();
  await second.locator("text=2 von 45 Fragen beantwortet").waitFor();
  assert.equal(await second.locator("dialog[open]").count(), 0);
  assert.equal((await draft(first)).answers.length, 2, "Veraltete Karte hat Antworten verworfen");
  await first.close();

  // Entwürfe aus älteren Fassungen haben weder Kennung noch Zähler.
  await second.goto("about:blank");
  const third = await openQuiz(context);
  await third.evaluate(() => {
    const { sessionId: _id, revision: _revision, ownerId: _owner, ...old } = JSON.parse(localStorage.getItem("sfz_full_exam_v1:foundations"));
    localStorage.setItem("sfz_full_exam_v1:foundations", JSON.stringify(old));
  });
  await second.goto(BASE + "/#/quiz");
  await second.locator("button:has-text('Verwerfen')").waitFor();
  await third.reload();
  await third.locator("button:has-text('fortsetzen')").click();
  await third.waitForSelector(".exam-question");
  await second.locator("button:has-text('Verwerfen')").click();
  await second.waitForTimeout(300);
  assert.equal(await second.locator("dialog[open]").count(), 0, "Veraltete Karte eines alten Entwurfs fragt nach dem Verwerfen");
  assert.equal((await draft(third)).answers.length, 2);
  await third.close();

  // Verwerfen prüft erst unter der Sperre: Was ein anderer Tab bis dahin speichert, bleibt.
  const KEY = "sfz_full_exam_v1:foundations";
  const holdLock = (page) => page.evaluate((key) => new Promise((ready) => {
    navigator.locks.request(key, () => new Promise((release) => { window.releaseLock = release; ready(); }));
  }), KEY);
  const helper = await openQuiz(context);
  await second.reload();
  await second.locator("button:has-text('Verwerfen')").waitFor();
  await holdLock(helper);
  await second.locator("button:has-text('Verwerfen')").click();
  await second.locator("dialog[open] button:has-text('Versuch verwerfen')").click();
  await helper.waitForFunction(async (key) => (await navigator.locks.query()).pending.some(({ name }) => name === key), KEY);
  await helper.evaluate((key) => {
    const saved = JSON.parse(localStorage.getItem(key));
    localStorage.setItem(key, JSON.stringify({ ...saved, revision: saved.revision + 1 }));
    window.releaseLock();
  }, KEY);
  await second.waitForTimeout(300);
  assert.equal((await draft(helper))?.answers.length, 2, "Verwerfen hat einen neueren Stand gelöscht");

  // Zwei Tabs starten gleichzeitig: Nur einer bekommt den Platz.
  await helper.evaluate((key) => localStorage.removeItem(key), KEY);
  await second.reload();
  const rival = await openQuiz(context);
  await holdLock(helper);
  await startButton(second).click();
  await startButton(rival).click();
  await second.waitForTimeout(300);
  assert.equal(await draft(helper), null, "Start wartet nicht auf die Sperre");
  await helper.evaluate(() => window.releaseLock());
  await second.waitForSelector(".exam-question");
  await rival.locator("h2:has-text('Unterbrochen: Vollprüfung')").waitFor();
  assert.equal(await rival.locator(".exam-question").count(), 0);
  const running = await draft(helper);
  await rival.close();
  await second.close();

  // Entwürfe anderer Lernpfade aus der alten Version bleiben erhalten, ohne Foundations zu stören.
  await helper.evaluate((saved) => {
    localStorage.clear();
    localStorage.setItem("salesforce-trainer-settings", JSON.stringify({ certificationPath: "foundations" }));
    localStorage.setItem("salesforce-trainer-tour-seen", "true");
    localStorage.setItem("sfz_mini_exam_v1", JSON.stringify({ ...saved, type: "administrator", path: "administrator" }));
    localStorage.setItem("sfz_daily_session_v1", JSON.stringify({
      date: "2026-12-22", path: "administrator-full", queueIds: [{ id: "q-fnd-001" }], index: 0, sessionId: "kombi"
    }));
  }, running);
  await helper.reload();
  await helper.waitForSelector(".mode-list");
  if (await helper.locator(".tour-bubble").count()) await helper.keyboard.press("Escape");
  await helper.locator("button:has-text('Tempotraining starten')").click();
  await helper.waitForSelector(".exam-question");
  await helper.goto(BASE + "/#/dashboard");
  if (await helper.locator("dialog[open]").count()) await helper.locator("dialog[open] button:has-text('Versuch verwerfen')").click();
  await helper.goto(BASE + "/#/learn");
  await helper.locator("button:has-text('Pausieren')").click();
  const kept = await helper.evaluate(() => Object.values({ ...localStorage })
    .filter((text) => text.startsWith("{")).map((text) => JSON.parse(text)).filter((entry) => entry.path?.startsWith("administrator")));
  assert.deepEqual(kept.map((entry) => entry.sessionId).sort(), [running.sessionId, "kombi"].sort(), "Entwurf eines anderen Lernpfads ist weg");

  // Wer nur Foundations gewählt hat, sieht Administrator-Inhalte weder im Glossar noch über die Adresse.
  await helper.goto(BASE + "/#/glossary");
  await helper.locator("input[type=search]").fill("Territory Management");
  await helper.waitForTimeout(400);
  assert.equal(await helper.locator(".glossary-other-paths").count(), 0);
  await helper.goto(BASE + "/#/quiz?domain=adm-automation");
  await helper.waitForSelector(".mode-list");
  assert.equal(await helper.locator(".filter-chip").count(), 0);
  assert.ok(await helper.locator("button:has-text('Gezielt üben starten')").isEnabled());

  // Der Umzug alter Entwürfe wartet auf den Platz: Eine dort inzwischen gestartete Prüfung bleibt.
  const locker = await openQuiz(context);
  await helper.goto("about:blank");
  await locker.evaluate(([key, saved]) => {
    localStorage.removeItem(key);
    localStorage.setItem("sfz_mini_exam_v1", JSON.stringify({ ...saved, sessionId: "alt" }));
  }, [KEY, running]);
  await holdLock(locker);
  const migrated = context.newPage().then(async (page) => {
    await page.goto(BASE + "/#/quiz");
    await page.waitForSelector(".mode-list");
    return page;
  });
  await locker.waitForTimeout(800);
  assert.equal(await draft(locker), null, "Umzug wartet nicht auf die Sperre");
  await locker.evaluate(([key, saved]) => {
    localStorage.setItem(key, JSON.stringify({ ...saved, sessionId: "neu" }));
  }, [KEY, running]);
  // Chrome gleicht localStorage zwischen Tabs leicht verzögert ab. Erst danach die Sperre freigeben.
  await locker.waitForTimeout(300);
  await locker.evaluate(() => window.releaseLock());
  await (await migrated).close();
  assert.equal((await draft(locker)).sessionId, "neu", "Umzug hat eine laufende Prüfung ersetzt");

  // Eine wartende Auswertung gilt nur für den Versuch, der noch gespeichert ist.
  await locker.evaluate(([key, saved]) => {
    localStorage.removeItem("sfz_mini_exam_v1");
    localStorage.setItem("sfz_mini_exam_v1:foundations", JSON.stringify({ ...saved, type: "mini", sessionId: "kurz", deadline: 1 }));
    localStorage.setItem(key, JSON.stringify({ ...saved, sessionId: "weg", examKeys: ["entfernt"], answers: [], deadline: 1 }));
  }, [KEY, running]);
  await helper.goto(BASE + "/#/quiz");
  await helper.locator("button:has-text('Zur Übungsauswahl')").waitFor();
  await locker.evaluate(([key, saved]) => localStorage.setItem(key, JSON.stringify({ ...saved, sessionId: "neu" })), [KEY, running]);
  await helper.locator("button:has-text('Zur Übungsauswahl')").click();
  await helper.locator("h2:has-text('Unterbrochen: Vollprüfung')").waitFor();
  assert.equal((await draft(locker)).sessionId, "neu", "Auswertung hat eine neuere Prüfung gelöscht");

  // Startseite: pausierte Einheit vom Vortag durch eine neue ersetzen.
  await helper.goto(BASE + "/#/learn");
  await helper.locator("button:has-text('Pausieren')").click();
  await helper.evaluate(() => {
    const key = "sfz_daily_session_v1:foundations";
    localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)), date: "2026-01-02", sessionId: "gestern" }));
  });
  await helper.reload();
  const stale = await context.newPage();
  stale.setDefaultTimeout(5000);
  await stale.goto(BASE + "/#/dashboard");
  await stale.locator("button:has-text('Für heute neu starten')").waitFor();
  const dailyId = () => helper.evaluate(() => JSON.parse(localStorage.getItem("sfz_daily_session_v1:foundations")).sessionId);
  await helper.locator("button:has-text('Für heute neu starten')").click();
  await helper.locator("button:has-text('Pausieren')").click();
  const today = await dailyId();
  assert.notEqual(today, "gestern");
  // Die Startseite im anderen Tab zeigt noch die Einheit von gestern und darf die heutige nicht ersetzen.
  await stale.locator("button:has-text('Für heute neu starten')").click();
  await stale.locator("button:has-text('Pausieren')").waitFor();
  assert.equal(await dailyId(), today, "Heutige Einheit wurde ersetzt");
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  server?.kill();
}
