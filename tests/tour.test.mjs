import assert from "node:assert/strict";
import test, { beforeEach, afterEach } from "node:test";
import { tourSteps, planTour, readTour, initTour, restartTour, endTour, markSeen } from "../sfz_app/js/tourSteps.js";

const previousStorage = globalThis.localStorage;
beforeEach(() => {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, String(value))
  };
});
afterEach(() => { globalThis.localStorage = previousStorage; });

test("Tutorial zählt beim ersten Start von der Startseite bis Heute durchgehend", () => {
  initTour(false);
  const start = planTour(readTour(), "#/onboarding");
  assert.equal(start.offset, 0);
  assert.equal(start.total, 10);
  markSeen("#/onboarding");
  const today = planTour(readTour(), "#/dashboard");
  assert.equal(today.offset, start.steps.length);
  assert.equal(today.offset + today.steps.length, start.total);
});

test("Tutorial erscheint je Ansicht nur einmal und nach dem Beenden gar nicht mehr", () => {
  initTour(false);
  markSeen("#/quiz");
  assert.equal(planTour(readTour(), "#/quiz"), null);
  assert.ok(planTour(readTour(), "#/glossary"));
  endTour();
  initTour(false);
  for (const route of Object.keys(tourSteps)) assert.equal(planTour(readTour(), route), null);
});

test("Wer schon einen Lernpfad hat, sieht das Tutorial erst nach einem Neustart in den Einstellungen", () => {
  initTour(true);
  assert.equal(planTour(readTour(), "#/dashboard"), null);
  restartTour();
  const today = planTour(readTour(), "#/dashboard");
  assert.equal(today.offset, 0);
  assert.equal(today.total, tourSteps["#/dashboard"].length);
});

test("Tutorial überspringt Schaltflächen, die gerade nicht da sind, und zählt richtig weiter", () => {
  initTour(false);
  const plan = planTour(readTour(), "#/learn", (target) => !target.includes("vocab-intro-card"));
  assert.equal(plan.total, tourSteps["#/learn"].length - 1);
  assert.equal(planTour(readTour(), "#/learn", () => false), null);
});

test("Beschädigter Tutorial-Speicher führt nicht zum Absturz", () => {
  for (const raw of ["{", "null", "7", '{"active":true,"seen":"x"}']) {
    localStorage.setItem("salesforce-trainer-tutorial", raw);
    assert.doesNotThrow(() => planTour(readTour(), "#/dashboard"));
  }
});
