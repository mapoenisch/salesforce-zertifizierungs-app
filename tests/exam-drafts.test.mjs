import assert from "node:assert/strict";
import fs from "node:fs";
import { afterEach, beforeEach, test } from "node:test";
import { examConfig } from "../sfz_app/js/examSession.js";
import * as drafts from "../sfz_app/js/sessionDrafts.js";

const { DAILY_DRAFT, EXAM_DRAFT, clearSessionDrafts, readDraft } = drafts;
const FULL = "sfz_full_exam_v1";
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

test("Vollprüfung und Tempotraining haben getrennte Speicherplätze", () => {
  assert.equal(drafts.examDraftKey("mini"), EXAM_DRAFT);
  assert.equal(drafts.examDraftKey(undefined), EXAM_DRAFT);
  assert.equal(drafts.examDraftKey("foundations"), FULL);
  assert.equal(drafts.examDraftKey("administrator"), FULL);
});

test("eine laufende Vollprüfung aus der alten Version wird übernommen", () => {
  const saved = { type: "foundations", examKeys: ["q1"], deadline: 1, answers: [["q1", ["a"]]] };
  store.set(EXAM_DRAFT, JSON.stringify(saved));
  drafts.adoptLegacyFullExam();
  assert.deepEqual(readDraft(FULL), saved);
  assert.equal(readDraft(EXAM_DRAFT), null);
});

test("ein alter Kurztest-Entwurf bleibt an seinem Platz", () => {
  for (const type of [undefined, "mini"]) {
    store.set(EXAM_DRAFT, JSON.stringify({ type, examKeys: ["q1"] }));
    drafts.adoptLegacyFullExam();
    assert.deepEqual(readDraft(EXAM_DRAFT).examKeys, ["q1"]);
    assert.equal(readDraft(FULL), null);
  }
});

test("eine schon laufende Vollprüfung wird nicht durch einen alten Entwurf ersetzt", () => {
  store.set(FULL, JSON.stringify({ type: "foundations", examKeys: ["neu"] }));
  store.set(EXAM_DRAFT, JSON.stringify({ type: "foundations", examKeys: ["alt"] }));
  drafts.adoptLegacyFullExam();
  assert.deepEqual(readDraft(FULL).examKeys, ["neu"]);
});

test("lässt sich der neue Platz nicht beschreiben, bleibt der alte Entwurf erhalten", () => {
  store.set(EXAM_DRAFT, JSON.stringify({ type: "administrator", examKeys: ["q1"] }));
  globalThis.localStorage.setItem = () => { throw new Error("voll"); };
  drafts.adoptLegacyFullExam();
  assert.deepEqual(readDraft(EXAM_DRAFT).examKeys, ["q1"]);
});

test("ein importierter Lernstand räumt alle drei Entwürfe weg", () => {
  for (const key of [DAILY_DRAFT, EXAM_DRAFT, FULL]) store.set(key, "{}");
  assert.equal(clearSessionDrafts(), true);
  assert.equal(store.size, 0);
});

test("der alte Name taucht in der App nicht mehr auf", () => {
  for (const file of ["js/tourSteps.js", "js/views/quiz/setup.js", "js/views/quiz/examRun.js", "js/views/quiz/results.js", "js/examSession.js"]) {
    const source = fs.readFileSync(new URL(`../sfz_app/${file}`, import.meta.url), "utf8");
    assert.doesNotMatch(source, /Mini-Prüfung/, file);
  }
});
