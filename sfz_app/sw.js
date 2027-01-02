// Offline-Lernen. Jede Fassung der App liegt vollständig in einem eigenen Speicher und wird erst
// aktiv, wenn alle Dateien geladen sind. Bricht das Laden ab, läuft die bisherige Fassung weiter.
const CONTENT_VERSION = "2027-01-02.2"; // wie contentVersion in data/manifest.json
const BUILD = "lokal"; // Die Veröffentlichung setzt hier ihre Kennung ein (.github/workflows/pages.yml).
// Speicher gelten für die ganze Internetadresse. Der Pfad im Namen trennt mehrere Ausgaben der App.
const LEGACY_CACHE = "sfz-trainer";
const SCOPE = new URL("./", self.location.href);
const PREFIX = `${LEGACY_CACHE} ${SCOPE.pathname} `;
const CACHE = `${PREFIX}${CONTENT_VERSION}-${BUILD}`;
// Beim lokalen Start gilt das Netz zuerst, damit geänderte Dateien sofort sichtbar sind.
const NETWORK_FIRST = BUILD === "lokal";
const FILES = [
  "./",
  "index.html",
  "app.js",
  "styles.css",
  "assets/logo-gross.webp",
  "assets/logo.png",
  "data/definitions.json",
  "data/exam-domains.json",
  "data/exams.json",
  "data/manifest.json",
  "data/practice-tasks.json",
  "data/questions.json",
  "data/reading-passages.json",
  "data/vocabulary.json",
  "data/weekly-plan.json",
  "js/autoBackup.js",
  "js/backupReminder.js",
  "js/confusables.js",
  "js/contentLoader.js",
  "js/dailyQueue.js",
  "js/db.js",
  "js/examResults.js",
  "js/examSession.js",
  "js/exportImport.js",
  "js/glossaryTerms.js",
  "js/itemRenderer.js",
  "js/learning.js",
  "js/learningScope.js",
  "js/practiceTasks.js",
  "js/questionPatterns.js",
  "js/quizPools.js",
  "js/readingHelp.js",
  "js/sessionDrafts.js",
  "js/sm2.js",
  "js/state.js",
  "js/themeInit.js",
  "js/tour.js",
  "js/tourSteps.js",
  "js/utils.js",
  "js/views/dashboard.js",
  "js/views/examEnglish.js",
  "js/views/glossary.js",
  "js/views/learn.js",
  "js/views/onboarding.js",
  "js/views/practice.js",
  "js/views/progress.js",
  "js/views/quiz.js",
  "js/views/quiz/examRun.js",
  "js/views/quiz/navigation.js",
  "js/views/quiz/practiceRun.js",
  "js/views/quiz/results.js",
  "js/views/quiz/setup.js",
  "js/views/settings.js",
  "js/weeklyPlan.js"
];

self.addEventListener("install", (event) => {
  // "reload" umgeht den Zwischenspeicher des Browsers, sonst gerieten alte Dateien in die neue Fassung.
  const requests = FILES.map((file) => new Request(file, { cache: "reload" }));
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(requests)).then(() => self.skipWaiting()));
});

/** Aus dem früheren gemeinsamen Speicher verschwinden nur die eigenen Dateien, auch wenn eine andere Ausgabe darunter liegt. */
async function clearLegacyCache() {
  if (!(await caches.has(LEGACY_CACHE))) return;
  const cache = await caches.open(LEGACY_CACHE);
  await Promise.all(FILES.map((file) => cache.delete(file, { ignoreSearch: true })));
  if (!(await cache.keys()).length) await caches.delete(LEGACY_CACHE);
}

async function activate() {
  const outdated = (await caches.keys()).filter((name) => name.startsWith(PREFIX) && name !== CACHE);
  await Promise.all([...outdated.map((name) => caches.delete(name)), clearLegacyCache()]);
  await self.clients.claim();
}

self.addEventListener("activate", (event) => {
  event.waitUntil(activate());
});

async function respond(request) {
  const stored = await (await caches.open(CACHE)).match(request, { ignoreSearch: true });
  if (stored && !NETWORK_FIRST) return stored;
  try {
    const response = await fetch(request);
    return response.status >= 500 && stored ? stored : response;
  } catch {
    return stored || Response.error();
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(respond(request));
});
