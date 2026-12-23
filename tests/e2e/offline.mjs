// tests/e2e/offline.mjs — Update und Offline-Betrieb des Service Workers (Port 8126).
// Ein eigener kleiner Server liefert die App als Fassung A, B oder C aus und kann ausfallen.

import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "sfz_app");
const PORT = 8126;
const BASE = `http://127.0.0.1:${PORT}`;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".webp": "image/webp" };
const { contentVersion } = JSON.parse(fs.readFileSync(path.join(APP_DIR, "data/manifest.json"), "utf8"));

/** `build`: Stempel der Veröffentlichung, `fails(datei)`: "abbruch", ein HTTP-Status oder nichts. */
const site = { version: "A", build: "a1", fails: () => null, oldWorker: false };

/** Der Service Worker bis Dezember 2026: Netz zuerst, ein gemeinsamer Speicher, Ablage je Datei. */
const oldWorker = `const CACHE = "sfz-trainer";
const FILES = ${fs.readFileSync(path.join(APP_DIR, "sw.js"), "utf8").match(/const FILES = (\[[\s\S]+?\]);/)[1]};
self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => e.respondWith(fetch(e.request).then((response) => {
  if (response.ok) { const copy = response.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy))); }
  return response;
}).catch(async () => (await (await caches.open(CACHE)).match(e.request, { ignoreSearch: true })) || Response.error())));`;

const server = http.createServer((req, res) => {
  // Unter /zweit/ liegt dieselbe App noch einmal, wie im Lernportal unter derselben Internetadresse.
  const file = new URL(req.url, BASE).pathname.replace(/^\/(zweit\/)?/, "") || "index.html";
  const failure = site.fails(file);
  if (failure === "abbruch") return void req.socket.destroy();
  if (failure) return void res.writeHead(failure).end("Fehler");
  const full = path.join(APP_DIR, file);
  if (!full.startsWith(APP_DIR + path.sep) || !fs.existsSync(full)) return void res.writeHead(404).end();
  let body = file === "sw.js" && site.oldWorker ? Buffer.from(oldWorker) : fs.readFileSync(full);
  if (["index.html", "sw.js", "data/manifest.json"].includes(file)) {
    body = body.toString().replace("<html", `<html data-fassung="${site.version}"`)
      .replaceAll(contentVersion, `${contentVersion}${site.version}`)
      .replace('BUILD = "lokal"', `BUILD = "${site.build}"`);
  }
  res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream", "Cache-Control": site.oldWorker ? "no-store" : "max-age=600" }).end(body);
});
await new Promise((resolve) => server.listen(PORT, "127.0.0.1", resolve));

const errors = [];
let browser;

const cacheNames = (page) => page.evaluate(() => caches.keys());
const release = (page) => page.evaluate(() => document.documentElement.dataset.fassung);

/** Wartet, bis für den Pfad genau eine Fassung gespeichert ist und deren Name auf `build` endet. */
async function waitForRelease(page, build, scope = "/") {
  let names;
  for (let attempt = 0; attempt < 100; attempt += 1) {
    names = (await cacheNames(page)).filter((name) => name.split(" ")[1] === scope);
    if (names.length === 1 && names[0].endsWith(build)) return;
    await page.waitForTimeout(100);
  }
  assert.fail(`Fassung ${build} ist nicht aktiv: ${names.join(", ")}`);
}

/** Sucht nach einer neuen Fassung und meldet, ob sie installiert werden konnte. */
const update = (page) => page.evaluate(async () => {
  const registration = await navigator.serviceWorker.ready;
  const found = new Promise((resolve) => registration.addEventListener("updatefound", () => resolve(registration.installing), { once: true }));
  await registration.update();
  const worker = await found;
  return new Promise((resolve) => {
    const check = () => {
      if (worker.state === "activated") resolve("aktiv");
      if (worker.state === "redundant") resolve("verworfen");
    };
    worker.addEventListener("statechange", check);
    check();
  });
});

/** Lädt neu und prüft, dass die begonnene Prüfung mit ihrer Antwort weiterläuft. */
async function resumesExam(page, label) {
  await page.reload();
  await page.locator("button:has-text('fortsetzen')").first().click();
  await page.waitForSelector(".exam-question");
  assert.equal(await page.locator(".exam-question input:checked").count(), 1, `${label}: Antwort ist verloren`);
}

async function open(context, address = BASE + "/") {
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.on("pageerror", (err) => errors.push(err.message));
  await page.goto(address);
  await page.waitForSelector(".tour-bubble");
  await page.keyboard.press("Escape");
  await page.locator(".onboarding-card-recommended .onboarding-choose-btn").click();
  await page.waitForSelector(".active-path-banner");
  return page;
}

/** Umstieg vom alten Service Worker, bei dem die erste neue Fassung nur teilweise ankommt. */
async function migrates() {
  Object.assign(site, { version: "A", oldWorker: true });
  const page = await open(await browser.newContext());
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    // Eine zweite Ausgabe unterhalb dieses Pfads nutzt noch den gemeinsamen Speicher.
    await (await caches.open("sfz-trainer")).put("/zweit/app.js", new Response("zweite Ausgabe"));
  });
  Object.assign(site, { version: "B", build: "b2", oldWorker: false, fails: (file) => file === "js/views/quiz/setup.js" ? 503 : null });
  await page.reload();
  await page.locator("text=lade die Seite neu").waitFor();
  site.fails = () => null;
  await page.reload();
  await page.waitForSelector(".active-path-banner");
  await waitForRelease(page, "b2");
  const legacy = () => page.evaluate(async () => (await (await caches.open("sfz-trainer")).keys()).map(({ url }) => new URL(url).pathname));
  for (let attempt = 0; (await legacy()).length > 1 && attempt < 50; attempt += 1) await page.waitForTimeout(100);
  assert.deepEqual(await legacy(), ["/zweit/app.js"], "Alter Speicher: nur die eigenen Dateien verschwinden");
  site.fails = () => "abbruch";
  await page.reload();
  await page.waitForSelector(".active-path-banner");
  assert.equal(await release(page), "B");
  await page.context().close();
}

try {
  browser = await chromium.launch(process.env.E2E_CHANNEL ? { channel: process.env.E2E_CHANNEL } : {});
  await migrates();
  Object.assign(site, { version: "A", build: "a1", fails: () => null });
  const context = await browser.newContext();
  const page = await open(context);
  await waitForRelease(page, "a1");

  // Eine zweite Ausgabe der App unter derselben Internetadresse behält ihren eigenen Speicher.
  const second = await context.newPage();
  await second.goto(BASE + "/zweit/");
  await waitForRelease(second, "a1", "/zweit/");
  await waitForRelease(second, "a1");
  await second.close();

  await page.goto(BASE + "/#/quiz");
  await page.locator("button:has-text('Foundations starten')").click();
  await page.locator(".exam-question input").first().check();

  // Fassung B bricht beim Laden ab: Fassung A bleibt vollständig aktiv, mit und ohne Netz.
  Object.assign(site, { version: "B", build: "b2", fails: (file) => file === "data/questions.json" ? "abbruch" : null });
  assert.equal(await update(page), "verworfen", "Unvollständige Fassung wurde aktiviert");
  await resumesExam(page, "Abgebrochenes Update");
  assert.equal(await release(page), "A", "Alte und neue Fassung sind vermischt");
  site.fails = () => "abbruch";
  await resumesExam(page, "Ohne Netz");
  assert.equal(await release(page), "A");

  // Fassung B lädt vollständig, während die Prüfung läuft.
  site.fails = () => null;
  assert.equal(await update(page), "aktiv");
  await waitForRelease(page, "b2");
  assert.equal(await page.locator(".exam-question input:checked").count(), 1, "Update stört die laufende Prüfung");
  await resumesExam(page, "Versionswechsel");
  assert.equal(await release(page), "B");

  // Ohne Stempel (lokaler Start) gilt das Netz zuerst; bei Serverfehlern hilft der Speicher.
  Object.assign(site, { version: "C", build: "lokal" });
  assert.equal(await update(page), "aktiv");
  await waitForRelease(page, "lokal");
  site.version = "D";
  await resumesExam(page, "Lokaler Start");
  assert.equal(await release(page), "D", "Lokale Änderung ist nicht sofort sichtbar");
  site.fails = () => 503;
  await resumesExam(page, "Serverfehler 503");
  assert.equal(await release(page), "C");

  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  server.closeAllConnections();
  server.close();
}
