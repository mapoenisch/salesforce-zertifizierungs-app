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

const draft = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("sfz_full_exam_v1")));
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
    const { sessionId: _id, revision: _revision, ownerId: _owner, ...old } = JSON.parse(localStorage.getItem("sfz_full_exam_v1"));
    localStorage.setItem("sfz_full_exam_v1", JSON.stringify(old));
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
  const { sessionId: adopted } = await draft(third);
  await third.close();

  // Anderer Lernpfad: Die Prüfung ist dort nicht sichtbar, wird aber nicht stillschweigend ersetzt.
  await second.evaluate(() => {
    const key = "salesforce-trainer-settings";
    localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)), certificationPath: "administrator" }));
  });
  await second.reload();
  await startButton(second, "Administrator").click();
  await second.locator("dialog[open] button:has-text('Abbrechen')").click();
  assert.equal((await draft(second)).sessionId, adopted, "Prüfung des anderen Lernpfads ist weg");
  await startButton(second, "Administrator").click();
  await second.locator("dialog[open] button:has-text('Verwerfen und neu starten')").click();
  await second.waitForSelector(".exam-question");
  assert.equal((await draft(second)).path, "administrator");
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  server?.kill();
}
