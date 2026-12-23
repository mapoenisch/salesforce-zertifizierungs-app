// Offline-Lernen. Erst das Netz, bei fehlender Verbindung die zuletzt geladene Fassung:
// So bleiben Inhalte nach Updates aktuell, ohne dass eine Versionsnummer gepflegt werden muss.
const CACHE = "sfz-trainer";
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
  "js/examSession.js",
  "js/exportImport.js",
  "js/itemRenderer.js",
  "js/learning.js",
  "js/learningScope.js",
  "js/practiceTasks.js",
  "js/quizPools.js",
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
  "js/views/settings.js",
  "js/weeklyPlan.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)));
        }
        return response;
      })
      .catch(async () => (await (await caches.open(CACHE)).match(request, { ignoreSearch: true })) || Response.error())
  );
});
