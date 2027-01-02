// tests/e2e/layout.mjs — Darstellung auf kleinen Geräten und Vorschau auf der Startseite.
// Eigener Server auf Port 8124, damit der Test neben smoke.mjs laufen kann. Mit E2E_SHOTS=<Ordner>
// entstehen Bilder als Beleg.

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { answerFirstQuestion } from "./helpers.mjs";

const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "sfz_app");
const PORT = 8124;
const BASE = process.env.E2E_URL?.replace(/\/$/, "") || `http://127.0.0.1:${PORT}`;
const server = process.env.E2E_URL ? null : spawn("python3", ["serve.py", String(PORT)], { cwd: APP_DIR, stdio: "ignore" });
const errors = [];
let browser;

const [longest] = JSON.parse(fs.readFileSync(path.join(APP_DIR, "data/reading-passages.json"), "utf8"))
  .filter((passage) => passage.certification === "foundations")
  .sort((a, b) => b.scenario.length - a.scenario.length);
const longestKey = `${longest.id}#${longest.questions[0].id}`;

const overlappingCards = (page) => page.locator(".onboarding-card").evaluateAll((cards) => cards.filter((card) => {
  const boxes = [...card.children].map((child) => child.getBoundingClientRect()).sort((a, b) => a.top - b.top);
  return boxes.some((box, i) => i > 0 && box.top < boxes[i - 1].bottom - 1);
}).map((card) => card.textContent.slice(0, 40)));

async function open(viewport, pathId = "foundations") {
  const page = await (await browser.newContext({ viewport })).newPage();
  page.setDefaultTimeout(10000);
  page.on("pageerror", (err) => errors.push(err.message));
  await page.goto(BASE + "/");
  await page.waitForSelector(".tour-bubble");
  await page.keyboard.press("Escape"); // beendet das Tutorial für alle Ansichten
  assert.deepEqual(await overlappingCards(page), [], "Lernpfad-Karten: Knopf und Prüfungsdetails überdecken sich");
  assert.equal(await overflow(page), 0, `Einstieg läuft bei ${viewport.width} px seitlich über`);
  await page.locator(`section[aria-labelledby='onboarding-${pathId}'] .onboarding-choose-btn`).click();
  await page.waitForSelector(".active-path-banner");
  return page;
}

const shot = (page, name) => process.env.E2E_SHOTS && page.screenshot({ path: path.join(process.env.E2E_SHOTS, `${name}.png`) });
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Startet eine Vollprüfung und legt den längsten Fall auf Frage 2. */
async function openLongCase(page) {
  await page.goto(BASE + "/#/quiz");
  await page.locator("button:has-text('Foundations starten')").click();
  await page.waitForSelector(".exam-question");
  const draft = await page.evaluate(() => JSON.parse(localStorage.getItem("sfz_full_exam_v1:foundations")));
  const others = draft.examKeys.filter((key) => key !== longestKey);
  Object.assign(draft, { examKeys: [others[0], longestKey, ...others.slice(1, 44)], unscoredKeys: [], current: 1 });
  // Erst die Prüfung verlassen: Beim Schließen speichert sie ihren eigenen Stand.
  await page.goto("about:blank");
  await page.goto(BASE + "/#/progress");
  await page.evaluate((value) => localStorage.setItem("sfz_full_exam_v1:foundations", value), JSON.stringify(draft));
  await page.goto("about:blank");
  await page.goto(BASE + "/#/quiz");
  await page.locator("button:has-text('Vollprüfung Foundations fortsetzen')").click();
  await page.waitForSelector(".exam-question");
}

/** Ist das Element im Bild und wird es von nichts verdeckt? */
const reachable = (locator) => locator.evaluate((node) => {
  const box = node.getBoundingClientRect();
  const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
  return box.top >= 0 && box.bottom <= innerHeight && (node === hit || node.contains(hit));
});

async function checkPhone(width, height) {
  const page = await open({ width, height });
  assert.equal(await overflow(page), 0, `Startseite läuft bei ${width} px seitlich über`);
  await shot(page, `start-${width}`);
  await openLongCase(page);
  const name = `Prüfung bei ${width} px`;
  assert.equal(await overflow(page), 0, `${name} läuft seitlich über`);
  const peek = page.locator(".exam-peek");
  assert.equal(await peek.isVisible(), false, `${name}: Kurzansicht steht neben der sichtbaren Frage`);
  await shot(page, `pruefung-${width}-oben`);

  // Bei der letzten Antwort bleiben Frage und „Weiter“ erreichbar.
  // Je nach Höhe steht die Frage noch im Bild. Erst wenn sie oben verschwindet, übernimmt die Kurzansicht.
  await page.locator(".fall-option").last().scrollIntoViewIfNeeded();
  await page.waitForTimeout(150);
  await shot(page, `pruefung-${width}-letzte`);
  assert.ok(await peek.isVisible() || await reachable(page.locator(".fallakte-question")), `${name}: Bezug zur Frage geht verloren`);
  await page.locator(".fallakte-question").evaluate((node) => window.scrollBy(0, node.getBoundingClientRect().bottom));
  await peek.waitFor({ state: "visible" });
  assert.match(await peek.locator("summary").textContent(), /^Frage 2: \w+/, `${name}: Kurzansicht nennt die Frage nicht`);
  assert.ok(await reachable(page.locator(".fall-option").last()), `${name}: letzte Antwort ist verdeckt`);
  assert.ok(await reachable(page.locator(".quiz-nav button", { hasText: "Weiter" })), `${name}: „Weiter“ ist verdeckt`);
  await shot(page, `pruefung-${width}-antworten`);
  await peek.locator("summary").click();
  assert.ok((await peek.textContent()).includes(longest.scenario), `${name}: aufgeklappte Kurzansicht zeigt den Fall nicht`);
  assert.equal(await overflow(page), 0, `${name}: aufgeklappte Kurzansicht läuft über`);
  await shot(page, `pruefung-${width}-kurzansicht`);
  await peek.locator("summary").click();

  // Weiter: neue Frage von oben, Kurzansicht wieder zu.
  await page.locator(".quiz-nav button", { hasText: "Weiter" }).click();
  await page.waitForSelector("h2:has-text('Frage 3 von')");
  await peek.waitFor({ state: "hidden" });

  // Der Verweis im Kopf führt zur geöffneten Fragenübersicht.
  await assertOverview(page, name);
  await page.locator(".exam-jump-list button").nth(1).click();
  await page.waitForSelector("h2:has-text('Frage 2 von')");

  // Der Fall lässt sich einklappen.
  const summary = page.locator(".case-text > summary");
  await summary.click();
  assert.equal(await page.locator(".case-text .item-scenario").isVisible(), false, `${name}: Fall lässt sich nicht einklappen`);
  // Nach dem Drehen des Geräts bleibt der Fall wieder aufklappbar.
  await page.setViewportSize({ width: 1000, height: 700 });
  assert.ok(await summary.isVisible(), "Eingeklappter Fall ist im Querformat nicht mehr erreichbar");
  await page.context().close();
}

/** Öffnet die Fragenübersicht; der erste Sprungknopf muss frei von festen Leisten sein. */
async function assertOverview(page, name) {
  await page.locator(".exam-jump-link").click();
  await page.waitForTimeout(200); // Die Kurzansicht erscheint erst mit dem Scroll-Ereignis.
  assert.ok(await reachable(page.locator(".exam-jump-list button").first()), `${name}: erster Sprungknopf ist verdeckt`);
}

/** Vollprüfung Administrator (65 Fragen): Einstellungen und Prüfung laufen nicht über, die Übersicht ist nutzbar. */
async function checkAdministratorPhone(width, height) {
  const page = await open({ width, height }, "administrator");
  await page.goto(BASE + "/#/settings");
  await page.locator("select[name='certificationPath']").waitFor();
  assert.equal(await overflow(page), 0, `Einstellungen laufen bei ${width} px seitlich über`);
  await shot(page, `einstellungen-${width}`);
  await page.goto(BASE + "/#/quiz");
  await page.locator("button:has-text('Administrator starten')").click();
  await page.waitForSelector(".exam-question");
  const name = `Vollprüfung Administrator bei ${width} px`;
  assert.equal(await page.locator(".exam-jump-list button").count(), 65, `${name}: Fragenzahl`);
  assert.equal(await overflow(page), 0, `${name} läuft seitlich über`);
  await assertOverview(page, name);
  await shot(page, `uebersicht-${width}-65`);
  // Auch von weiter unten, wenn die Kurzansicht schon steht.
  await page.locator(".exam-jump-list button").nth(1).click();
  await page.waitForSelector("h2:has-text('Frage 2 von')");
  await page.locator(".exam-jump-details").evaluate((node) => { node.open = false; });
  await page.locator(".fallakte-question").evaluate((node) => window.scrollBy(0, node.getBoundingClientRect().bottom));
  await assertOverview(page, `${name}, von unten`);
  assert.equal(await overflow(page), 0, `${name}: offene Übersicht läuft über`);
  await page.context().close();
}

async function checkDesktop() {
  const page = await open({ width: 1280, height: 800 });
  const plan = page.locator(".session-plan");
  const text = await plan.textContent();
  assert.match(text, /\d+ Aufgaben, rund \d+ Minuten/, "Startseite nennt Umfang und Zeit nicht");
  assert.match(text, /Wiederholungen.*[Kk]eine fällig/s, "Startseite nennt die Wiederholungen nicht");
  await shot(page, "start-1280");
  const total = Number(text.match(/(\d+) Aufgaben/)[1]);
  const [firstTerm] = (await plan.locator("dd[lang=en]").first().textContent()).split(", ");
  await page.locator(".hero-btn").click();
  await page.waitForSelector(`text=/1 von ${total}\\b/`);
  assert.match(text, /Neue Fragen\s*\d+ Prüfungsfrage/, "Startseite nennt die neuen Prüfungsfragen nicht");
  await answerFirstQuestion(page);
  assert.ok((await page.locator("#app").textContent()).includes(firstTerm), "Nach der Prüfungsfrage folgt nicht der angekündigte Begriff");
  await openLongCase(page);
  assert.equal(await page.locator(".exam-peek").isVisible(), false, "Kurzansicht erscheint am Desktop");
  assert.equal(await page.locator(".case-text > summary").isVisible(), false, "Einklappen erscheint am Desktop");
  await shot(page, "pruefung-1280");
}

try {
  for (let attempt = 0; ; attempt += 1) {
    if ((await fetch(BASE + "/").catch(() => null))?.ok) break;
    assert.ok(attempt < 60, `Server auf ${BASE} wurde nicht rechtzeitig bereit.`);
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  browser = await chromium.launch({ channel: process.env.E2E_CHANNEL });
  await Promise.all([checkPhone(320, 640), checkPhone(390, 780), checkAdministratorPhone(320, 640), checkDesktop()]);
  assert.deepEqual(errors, [], `Browser-Fehler: ${errors.join(" | ")}`);
  console.log("Darstellung geprüft: 320, 390 und 1280 px.");
} finally {
  await browser?.close();
  server?.kill();
}
