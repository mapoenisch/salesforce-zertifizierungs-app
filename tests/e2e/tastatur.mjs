// tests/e2e/tastatur.mjs — Tastaturbedienung der Lesetexte und Höhe der Exam-Guide-Links.
// Läuft gegen einen eigenen lokalen Server auf Port 8131 oder mit E2E_URL gegen eine veröffentlichte Fassung.
//
// Aufruf: node --test tests/e2e/tastatur.mjs

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const APP_DIR = path.join(ROOT, "sfz_app");
const PORT = 8131;
const BASE = process.env.E2E_URL?.replace(/\/$/, "") || `http://127.0.0.1:${PORT}`;
const server = process.env.E2E_URL ? null : spawn("python3", ["serve.py", String(PORT)], { cwd: APP_DIR, stdio: "ignore" });

const passages = JSON.parse(fs.readFileSync(path.join(APP_DIR, "data", "reading-passages.json"), "utf8"));
const single = passages.find((p) => p.certification === passages.find((x) => x.id === "read-fnd-exp-f1").certification &&
  p.questions.length === 1 && p.scenarioDe);
const multi = passages.find((p) => p.id === "read-fnd-exp-f1");

async function waitForServer(timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      if ((await fetch(BASE + "/")).ok) return;
    } catch {
      // Server startet noch
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Server auf ${BASE} wurde nicht rechtzeitig bereit.`);
}

const checkedCount = (page) => page.locator(".passage-question-host .fall-option-input:checked").count();
const checkedValues = (page) => page.locator(".fall-option-input:checked").evaluateAll((els) => els.map((e) => e.value));
const draftIndex = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("sfz_daily_session_v1:foundations"))?.index);

/** Spielt eine Passage nur per Tastatur durch. Jede Taste löst genau eine Aktion aus. */
async function playPassage(page, passage, position) {
  const total = passage.questions.length;
  await page.waitForSelector(".passage-subquestion");

  // Enter auf dem Aufklapper klappt nur auf.
  if (passage.scenarioDe) {
    await page.keyboard.press("1");
    const before = await checkedValues(page);
    const summary = page.locator(".text-details > summary", { hasText: "Lesetext auf Deutsch" }).first();
    await summary.focus();
    await page.keyboard.press("Enter");
    assert.equal(await summary.evaluate((el) => el.parentElement.open), true, "Aufklapper bleibt zu");
    assert.equal(await page.locator(".fall-verdict").count(), 0, "Enter auf dem Aufklapper prüft die Antwort");
    assert.deepEqual(await checkedValues(page), before);
    // Fokus zurück auf die Überschrift, sonst gehört Enter weiter dem Aufklapper.
    await page.locator(".fallakte-step").focus();
  }

  for (let i = 0; i < total; i += 1) {
    await page.keyboard.press("1");
    // Bei Mehrfachauswahl schaltet die Ziffer um, deshalb notfalls erneut wählen.
    if (!(await checkedCount(page))) await page.keyboard.press("1");
    assert.equal(await checkedCount(page), 1, `${passage.id}: Taste 1 wählt nichts (Teilfrage ${i + 1})`);
    assert.equal(await page.locator(".passage-question-host .fall-option-input").first().isChecked(), true);
    assert.equal(await page.locator(".fall-verdict").count(), 0, "Die Ziffer hat schon geprüft");

    await page.keyboard.press("Enter");
    assert.equal(await page.locator(".fall-verdict").count(), 1, `${passage.id}: Enter prüft nicht`);
    const chosen = await checkedValues(page);
    await page.keyboard.press("2");
    assert.deepEqual(await checkedValues(page), chosen, "Ziffer nach dem Prüfen ändert die Auswahl");

    await page.keyboard.press("Enter");
    if (i < total - 1) {
      assert.equal(await page.locator(".fallakte-heading").textContent(), `Teilfrage ${i + 2} von ${total}`,
        `${passage.id}: Enter führt nicht zur nächsten Teilfrage`);
      assert.equal(await page.locator(".fall-verdict").count(), 0, "Enter hat zwei Aktionen ausgelöst");
    }
  }

  await page.waitForSelector(".confidence-wrap");
  assert.equal(await page.locator(".confidence-btn[aria-pressed='true']").count(), 0);
  assert.equal(await draftIndex(page), position, "Enter hat die Sicherheitsabfrage übersprungen");
  await page.keyboard.press("3");
  assert.equal(await page.locator(".confidence-btn:nth-of-type(3)").getAttribute("aria-pressed"), "true",
    `${passage.id}: Ziffer wählt keine Sicherheit`);
  await page.keyboard.press("Enter");
  await page.waitForFunction((next) =>
    JSON.parse(localStorage.getItem("sfz_daily_session_v1:foundations"))?.index === next, position + 1);
}

let browser;
try {
  await waitForServer();
  browser = await chromium.launch({ channel: process.env.E2E_CHANNEL });
  const errors = [];
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  page.on("console", (msg) => { if (msg.type() === "error") errors.push(`console: ${msg.text()}`); });

  await page.goto(BASE + "/", { waitUntil: "networkidle" });
  await page.waitForSelector(".tour-bubble");
  await page.keyboard.press("Escape");

  // Exam-Guide-Links: mindestens 24 px hoch.
  for (const summary of await page.locator(".onboarding-details > summary").all()) await summary.click();
  const heights = await page.locator(".onboarding-details a").evaluateAll((links) =>
    links.map((a) => a.getBoundingClientRect().height));
  console.log(`Höhe der Exam-Guide-Links bei 390 px: ${heights.join(", ")} px`);
  assert.ok(heights.length > 0 && heights.every((h) => h >= 24), `Exam-Guide-Link zu niedrig: ${heights}`);

  await page.locator("section[aria-labelledby='onboarding-foundations'] .onboarding-choose-btn").click();
  await page.waitForSelector(".active-path-banner");

  // Unterbrochene Tageseinheit mit genau diesen Lesetexten vorgeben.
  const queue = [single, multi, single];
  await page.evaluate((ids) => {
    const now = new Date();
    const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    localStorage.setItem("sfz_daily_session_v1:foundations", JSON.stringify({
      date, path: "foundations", sessionId: "tastatur", revision: 0, index: 0, queueIds: ids.map((id) => ({ id }))
    }));
  }, queue.map((p) => p.id));
  await page.goto(BASE + "/#/learn");

  await playPassage(page, single, 0);
  await playPassage(page, multi, 1);

  assert.deepEqual(errors, [], `Browser-Fehler während des Laufs: ${errors.join(" | ")}`);
  console.log("E2E-Tastaturtest erfolgreich.");
} finally {
  if (browser) await browser.close();
  server?.kill();
}
