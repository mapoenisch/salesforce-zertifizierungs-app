import assert from "node:assert/strict";
import fs from "node:fs";
import { afterEach, beforeEach, test } from "node:test";
import { examConfig } from "../sfz_app/js/examSession.js";
import * as drafts from "../sfz_app/js/sessionDrafts.js";

const { DAILY_DRAFT, EXAM_DRAFT, FULL_EXAM_DRAFT, adoptLegacyDrafts, clearSessionDrafts, dailyDraftKey, examDraftKey, readDraft } = drafts;
const PATHS = ["foundations", "administrator", "administrator-full"];
const previousStorage = globalThis.localStorage;
let store;

beforeEach(() => {
  store = new Map();
  globalThis.localStorage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key)
  };
});
afterEach(() => { globalThis.localStorage = previousStorage; });

test("Kurztest heißt Tempotraining", () => {
  assert.equal(examConfig("mini", {}).label, "Tempotraining");
});

test("jede Prüfungsart und jeder Lernpfad hat einen eigenen Speicherplatz", () => {
  assert.equal(examDraftKey(undefined, "foundations"), examDraftKey("mini", "foundations"));
  assert.equal(examDraftKey("foundations", "administrator-full"), examDraftKey("administrator", "administrator-full"));
  const keys = PATHS.flatMap((path) => [dailyDraftKey(path), examDraftKey("mini", path), examDraftKey(path, path)]);
  assert.equal(new Set(keys).size, 9);
  for (const legacy of [DAILY_DRAFT, EXAM_DRAFT, FULL_EXAM_DRAFT]) assert.ok(!keys.includes(legacy));
});

test("Entwürfe aus der alten Version ziehen an den Platz ihres Lernpfads um", async () => {
  const daily = { path: "administrator-full", queueIds: [{ id: "q1" }] };
  const mini = { path: "foundations", examKeys: ["q1"] };
  const full = { type: "administrator", path: "administrator", examKeys: ["q2"], answers: [["q2", ["a"]]] };
  store.set(DAILY_DRAFT, JSON.stringify(daily));
  store.set(EXAM_DRAFT, JSON.stringify(mini));
  store.set(FULL_EXAM_DRAFT, JSON.stringify(full));
  await adoptLegacyDrafts();
  assert.deepEqual(readDraft(dailyDraftKey("administrator-full")), daily);
  assert.deepEqual(readDraft(examDraftKey("mini", "foundations")), mini);
  assert.deepEqual(readDraft(examDraftKey("administrator", "administrator")), full);
  assert.equal(store.size, 3);
});

test("eine Vollprüfung im früher gemeinsamen Platz wird als Vollprüfung übernommen", async () => {
  store.set(EXAM_DRAFT, JSON.stringify({ type: "foundations", path: "foundations", examKeys: ["q1"] }));
  await adoptLegacyDrafts();
  assert.deepEqual(readDraft(examDraftKey("foundations", "foundations")).examKeys, ["q1"]);
  assert.equal(readDraft(EXAM_DRAFT), null);
});

test("ist der neue Platz belegt oder nicht beschreibbar, bleibt der alte Entwurf liegen", async () => {
  const key = examDraftKey("foundations", "foundations");
  store.set(key, JSON.stringify({ type: "foundations", path: "foundations", examKeys: ["neu"] }));
  store.set(EXAM_DRAFT, JSON.stringify({ type: "foundations", path: "foundations", examKeys: ["alt"] }));
  await adoptLegacyDrafts();
  assert.deepEqual(readDraft(key).examKeys, ["neu"]);
  assert.deepEqual(readDraft(EXAM_DRAFT).examKeys, ["alt"]);

  store.delete(key);
  globalThis.localStorage.setItem = () => { throw new Error("voll"); };
  await adoptLegacyDrafts();
  assert.deepEqual(readDraft(EXAM_DRAFT).examKeys, ["alt"]);
});

test("ein während des Wartens gelöschter alter Entwurf kommt nicht zurück", async () => {
  store.set(EXAM_DRAFT, JSON.stringify({ path: "foundations", examKeys: ["q1"] }));
  const previous = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { locks: { request: async (key, run) => { store.clear(); return run(); } } } });
  try {
    await adoptLegacyDrafts();
    assert.equal(store.size, 0);
  } finally {
    Object.defineProperty(globalThis, "navigator", previous);
  }
});

test("ein importierter Lernstand räumt die Entwürfe aller Lernpfade und der alten Version weg", () => {
  const keys = PATHS.flatMap((path) => [dailyDraftKey(path), examDraftKey("mini", path), examDraftKey(path, path)]);
  for (const key of [DAILY_DRAFT, EXAM_DRAFT, FULL_EXAM_DRAFT, ...keys]) store.set(key, "{}");
  assert.equal(clearSessionDrafts(), true);
  assert.equal(store.size, 0);
});

test("der alte Name taucht in der App nicht mehr auf", () => {
  for (const file of ["js/tourSteps.js", "js/views/quiz/setup.js", "js/views/quiz/examRun.js", "js/views/quiz/results.js", "js/examSession.js"]) {
    const source = fs.readFileSync(new URL(`../sfz_app/${file}`, import.meta.url), "utf8");
    assert.doesNotMatch(source, /Mini-Prüfung/, file);
  }
});
