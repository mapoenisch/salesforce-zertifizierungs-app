import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import * as sm2 from "../sfz_app/js/sm2.js";
import * as plan from "../sfz_app/js/weeklyPlan.js";
import { applyReviewMark, applyReviewUnmark, dueItems, summarizeActivity, computeWeakDomains } from "../sfz_app/js/learning.js";
import { selectExamEntries, expandExamItems, aggregateExamAnswers } from "../sfz_app/js/examSession.js";
import { filterPool } from "../sfz_app/js/quizPools.js";
import { validateContent } from "../sfz_app/js/contentLoader.js";
import { selectSessionItems } from "../sfz_app/js/dailyQueue.js";
import { validateBackup } from "../sfz_app/js/exportImport.js";
import { dailyDraftKey, readDailyDraft } from "../sfz_app/js/sessionDrafts.js";
import { formatDateDE } from "../sfz_app/js/utils.js";

process.env.TZ = "Europe/Berlin";

test("erste Vokabelabfrage bleibt am nächsten lokalen Kalendertag", () => {
  assert.equal(sm2.introProgress({}, "vocabulary", new Date(2026, 10, 26, 0, 30)).nextReviewDate, "2026-11-27");
});

test("Woche beginnt auch nach einer Zeitumstellung um Mitternacht", () => {
  assert.equal(plan.getCurrentWeekNumber("2026-03-23", new Date(2026, 2, 30, 0, 30)), 2);
  assert.equal(plan.weekDateRange("2026-03-23", 1).weekEnd.getHours(), 0);
});

test("Aktivitäten nach Ende des Plans gehören zur aktuellen Woche", () => {
  const later = new Date(2026, 10, 26, 16);
  const week = plan.getCurrentWeekNumber("2026-08-01", later);
  const events = [{ ts: later.toISOString(), certification: "foundations", correct: true }];
  assert.ok(week > 12);
  assert.equal(plan.computeWeekActual(events, "2026-08-01", week, ["foundations"]).totalAnswers, 1);
});

test("Wochenempfehlung berücksichtigt auch fehlendes Reading und Vokabular", () => {
  const text = plan.buildWeeklyRecommendation({
    weekTarget: { newVocabTarget: 15, reviewsTarget: 10, readingExercisesTarget: 4 },
    weekActual: { newVocab: 0, reviews: 5, readingExercises: 0, totalAnswers: 5, accuracy: 100 },
    weakDomains: []
  });
  assert.match(text, /Vokabeln/);
  assert.match(text, /Reading/);
});

test("lange SM-2-Serien behalten ein gültiges Fälligkeitsdatum", () => {
  let progress = {};
  for (let i = 0; i < 60; i++) {
    progress = sm2.computeNextProgress(progress, { correct: true, confidence: 5 }, new Date(2026, 10, 26));
  }
  assert.match(progress.nextReviewDate, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(progress.intervalDays <= 3650);
});

test("fehlende Antwortsicherheit wird für die Statistik nicht künstlich ergänzt", () => {
  const next = sm2.computeNextProgress({}, { correct: true }, new Date(2026, 10, 26));
  assert.equal(next.confidence, null);
  assert.equal(next.responseTimeMs, null);
  assert.equal(next.flag, null);
  assert.equal(next.intervalDays, 1);
});

test("geratene Treffer bleiben in der Quote, gelten aber nicht als gefestigt", () => {
  const seeded = { repetitions: 4, intervalDays: 30, easeFactor: 2.5 };
  const next = sm2.computeNextProgress(seeded, { correct: true, confidence: 1 }, new Date(2026, 10, 26));
  assert.equal(next.lastResult, "correct");
  assert.equal(next.repetitions, 4);
  assert.equal(next.intervalDays, 3);
  assert.equal(next.flag, "later");

  const guessed = [5, 6].map((day) => ({
    contentId: "guess", ts: `2026-11-${String(day).padStart(2, "0")}T10:00:00Z`, correct: true, confidence: 1
  }));
  const sure = [5, 6].map((day) => ({
    contentId: "sure", ts: `2026-11-${String(day).padStart(2, "0")}T10:00:00Z`, correct: true, confidence: 5
  }));
  const { consolidated } = summarizeActivity([...guessed, ...sure], new Map());
  assert.equal(consolidated.has("guess"), false);
  assert.equal(consolidated.has("sure"), true);
});

test("Fälligkeit berücksichtigt Fehler, eingeplante Fragen und ältere Markierungen", () => {
  const items = ["intro", "wrong", "future", "manual", "new"].map((id) => ({ content: { id } }));
  const records = new Map([
    ["intro", { flag: "intro", nextReviewDate: "2026-11-26" }],
    ["wrong", { flag: "relearn", nextReviewDate: "2026-11-26", repetitions: 0 }],
    ["future", { flag: "later", nextReviewDate: "2026-11-27" }],
    ["manual", { flag: "later", nextReviewDate: null }],
    ["orphan", { nextReviewDate: "2026-11-24" }]
  ]);
  assert.deepEqual(dueItems(items, records, "2026-11-26").map(({ content }) => content.id), ["wrong", "manual", "intro"]);
});

test("Fehler von gestern kommen vor älteren Wiederholungen", () => {
  const due = [
    ["rest", { lastResult: "correct", nextReviewDate: "2027-01-05" }],
    ["spaeter", { lastResult: "correct", flag: "later", nextReviewDate: "2027-01-05" }],
    ["alt", { lastResult: "correct", nextReviewDate: "2027-01-01" }],
    ["fehler", { lastResult: "incorrect", flag: "relearn", nextReviewDate: "2027-01-09" }]
  ].map(([id, progress]) => ({ id, progress }));
  assert.deepEqual(sm2.prioritizeDue(due, "2027-01-10").map(({ id }) => id), ["fehler", "alt", "spaeter", "rest"]);
});

test("eine falsche Antwort zählt als bearbeitet, für Festigung zählen verschiedene Tage", () => {
  const event = (id, day, correct) => ({ contentId: id, ts: `2026-11-${String(day).padStart(2, "0")}T11:00:00Z`, correct });
  const { answered, consolidated } = summarizeActivity([
    event("a", 5, true), event("a", 5, true),
    event("b", 5, true), event("b", 6, true),
    event("c", 5, false),
    event("d", 5, true), event("d", 6, true), event("d", 7, false)
  ], new Map());
  assert.deepEqual([...answered], ["a", "b", "c", "d"]);
  assert.deepEqual([...consolidated], ["b"]);
});

test("Monatsmeilensteine summieren nur Aktivitäten bis zum Planmonat", () => {
  const weekly = Array.from({ length: 12 }, (_, i) => ({
    week: i + 1, certification: "foundations", newVocabTarget: 5, reviewsTarget: 8, readingExercisesTarget: 2
  }));
  const activity = [
    { ts: "2026-11-20T08:00:00Z", certification: "foundations", contentType: "vocabulary", isNew: true, correct: null },
    { ts: "2026-11-29T08:00:00Z", certification: "foundations", contentType: "readingPassage", isNew: false, correct: true }
  ];
  const month = plan.computeMilestoneProgress(weekly, activity, "2026-11-01", 1, "foundations", ["foundations"]);
  assert.deepEqual(month.target, { newVocabTarget: 20, reviewsTarget: 32, readingExercisesTarget: 8 });
  assert.equal(month.actual.newVocab, 1);
  assert.equal(month.actual.reviews, 0);
});

test("Prüfungsauswahl verwendet Exam-Gewichte und füllt den Filterpool auf", () => {
  const fixture = (domain, count) => Array.from({ length: count }, (_, i) => ({
    contentType: "question",
    content: { id: domain + i, examDomainId: domain }
  }));
  const weights = new Map([["a", { weightPercent: 70 }], ["b", { weightPercent: 30 }]]);
  const selection = selectExamEntries([...fixture("a", 10), ...fixture("b", 10)], weights, 10);
  assert.equal(selection.length, 10);
  assert.equal(selection.filter(({ item }) => item.content.examDomainId === "a").length, 7);
  const smallPool = selectExamEntries([...fixture("a", 1), ...fixture("b", 4)], weights, 10);
  assert.equal(smallPool.length, 5);
  assert.equal(new Set(smallPool.map(({ key }) => key)).size, 5);
});

test("Tempotraining wählt Teilfragen nach Gewicht und liefert genau zehn Fragen", () => {
  const passages = Array.from({ length: 8 }, (_, i) => ({
    contentType: "readingPassage",
    content: {
      id: `rp-${i}`,
      examDomainId: i < 6 ? "a" : "b",
      questions: [0, 1, 2].map((n) => ({ id: `rp-${i}-q${n}`, text: "Q", options: [{ id: "x", correct: true }] }))
    }
  }));
  const weights = new Map([["a", { weightPercent: 70 }], ["b", { weightPercent: 30 }]]);
  const selection = selectExamEntries(passages, weights, 10);
  assert.equal(selection.length, 10);
  assert.equal(new Set(selection.map(({ key }) => key)).size, 10);
  assert.ok(selection.every(({ key }) => /^rp-\d+#rp-\d+-q[0-2]$/.test(key)));
});

test("Teilweise beantwortete Passage wird nicht als vollständige Passage gewertet", () => {
  const passage = {
    contentType: "readingPassage",
    content: {
      id: "rp-partial",
      examDomainId: "a",
      questions: [0, 1, 2].map((n) => ({
        id: `rp-partial-q${n}`,
        text: "Q",
        options: [{ id: "x", correct: true }, { id: "y", correct: false }]
      }))
    }
  };
  const [first] = expandExamItems([passage]);
  const graded = [{ ...first, selected: new Set(["x"]), correct: true }];
  const [answer] = aggregateExamAnswers(graded);
  assert.equal(answer.partial, true);
  assert.equal(answer.answeredSubquestions, 1);
  assert.equal(answer.totalSubquestions, 3);

  const complete = expandExamItems([passage]).map((entry) => ({ ...entry, selected: new Set(["x"]), correct: true }));
  const [whole] = aggregateExamAnswers(complete);
  assert.equal(whole.partial, false);
  assert.equal(whole.correct, true);
});

test("Planstatus verlangt alle Teilziele und zählt Nachholen nach Woche 12", () => {
  const weeklyPlan = Array.from({ length: 12 }, (_, i) => ({
    week: i + 1,
    certification: "foundations",
    newVocabTarget: 1,
    reviewsTarget: 1,
    readingExercisesTarget: 1
  }));
  const reading = Array.from({ length: 12 }, (_, i) => ({
    ts: `2026-08-${String(i + 1).padStart(2, "0")}T10:00:00Z`,
    certification: "foundations",
    contentType: "readingPassage",
    isNew: false,
    correct: true
  }));
  const vocab = Array.from({ length: 12 }, (_, i) => ({
    ts: `2026-08-${String(i + 1).padStart(2, "0")}T11:00:00Z`,
    certification: "foundations",
    contentType: "vocabulary",
    isNew: true,
    correct: null
  }));
  const today = new Date(2026, 10, 30);
  const missingVocab = plan.computePlanStatus(weeklyPlan, reading, "2026-08-01", "foundations", ["foundations"], today);
  assert.equal(missingVocab.status, "behind");
  assert.doesNotMatch(missingVocab.label, /erreicht/);

  const complete = plan.computePlanStatus(weeklyPlan, [...reading, ...vocab], "2026-08-01", "foundations", ["foundations"], today);
  assert.equal(complete.status, "completed");
});

test("Am Starttag ohne Soll meldet der Plan seinen Start statt einen erfüllten Plan", () => {
  const week = [{ certification: "foundations", week: 1, newVocabTarget: 12, reviewsTarget: 10, readingExercisesTarget: 3 }];
  const first = plan.computePlanStatus(week, [], "2026-12-22", "foundations", ["foundations"], new Date(2026, 11, 22));
  assert.equal(first.status, "start");
  assert.match(first.label, /startet heute/);
});

const realPlan = JSON.parse(await readFile(new URL("../sfz_app/data/weekly-plan.json", import.meta.url), "utf8"));
const PLAN_START = "2027-01-04";
const pathCerts = { foundations: ["foundations"], administrator: ["administrator"], "administrator-full": ["foundations", "administrator"] };
const statusAfter = (days, path, activity = []) =>
  plan.computePlanStatus(realPlan, activity, PLAN_START, path, pathCerts[path], new Date(2027, 0, 4 + days, 12));

test("Rückstand ohne Lernen wächst mit der Zeit und springt ab Woche 5 nicht", () => {
  const expected = { 1: 1, 3: 3, 7: 7, 14: 14, 28: 28, 36: 29, 50: 43, 84: 77 };
  const actual = Object.fromEntries(Object.keys(expected).map((day) => [day, statusAfter(Number(day), "foundations").daysBehind]));
  assert.deepEqual(actual, expected);
});

test("Rückstand misst fehlende Vokabeln am bisherigen Vokabeltempo", () => {
  const event = (contentType, isNew) => ({
    ts: "2027-01-05T10:00:00Z", certification: "foundations", contentType, isNew, correct: isNew ? null : true
  });
  const activity = [
    ...Array.from({ length: 70 }, () => event("vocabulary", true)),
    ...Array.from({ length: 700 }, () => event("readingPassage", false))
  ];
  assert.equal(statusAfter(63, "foundations", activity).daysBehind, 5);
});

test("Rückstand ist in keinem Lernpfad größer als die Zeit seit dem Start", () => {
  for (const path of Object.keys(pathCerts)) {
    for (let day = 1; day <= 120; day++) {
      const { daysBehind } = statusAfter(day, path);
      assert.ok(daysBehind <= day, `${path}, Tag ${day}: ${daysBehind} Tage`);
    }
  }
});

test("Vormerkung stellt den vorherigen Termin oder Datensatz wieder her", () => {
  const content = { id: "v-mark", certification: "foundations", examDomainId: "fnd-ecosystem", cefr: "B1" };
  const empty = sm2.emptyProgress(content, "vocabulary");
  const tomorrow = "2026-11-27";

  const markedNew = applyReviewMark(null, empty, tomorrow);
  assert.equal(markedNew.progress.flag, "later");
  assert.equal(markedNew.progress.nextReviewDate, tomorrow);
  assert.equal(applyReviewUnmark(markedNew.progress).delete, true);

  const existing = { ...empty, nextReviewDate: "2026-12-10" };
  const markedExisting = applyReviewMark(existing, empty, tomorrow);
  assert.equal(markedExisting.progress.nextReviewDate, tomorrow);
  const restored = applyReviewUnmark(markedExisting.progress);
  assert.equal(restored.progress.flag, null);
  assert.equal(restored.progress.nextReviewDate, "2026-12-10");
  assert.equal(restored.progress.reviewMarkPrev, undefined);
});

test("Content-Validierung meldet fehlende Pflichtfelder mit Dateiname", () => {
  const content = {
    vocabulary: [{ id: "v-1" }],
    definitions: [],
    readingPassages: [],
    questions: [],
    practiceTasks: [],
    examDomains: [],
    weeklyPlan: [],
    exams: { foundations: {}, administrator: {} },
    manifest: { contentVersion: "test" }
  };
  assert.throws(() => validateContent(content), /vocabulary.*certification/);
});

test("Import validiert Version, Inhalte und leere Sicherungen und akzeptiert gemischte Altbestände", () => {
  const content = { id: "def-fnd-001", certification: "foundations", examDomainId: "fnd-ecosystem", cefr: "B1" };
  const items = [{ content, contentType: "definition" }];
  const record = sm2.emptyProgress(content, "definition");
  const legacy = { exportVersion: 1, learningProgress: [record, { certification: "hubspot-inbound-sales" }],
    activityLog: [], settings: { certificationPath: "hubspot-all", theme: "light" } };
  assert.deepEqual(validateBackup(legacy, items), {
    progress: [record],
    activity: [],
    settings: { theme: "light" },
    skipped: { progress: 0, activity: 0 },
    practiceTaskState: []
  });
  assert.throws(() => validateBackup({ ...legacy, exportVersion: 2 }, items), /Version/);
  assert.throws(() => validateBackup({ ...legacy, learningProgress: [] }, items), /keinen Salesforce-Lernstand/);

  const stale = {
    exportVersion: 1,
    trainer: "salesforce",
    learningProgress: [{ ...record, contentId: "removed-content" }],
    activityLog: [],
    settings: { theme: "light" },
    practiceTaskState: ["practice-1"]
  };
  const restored = validateBackup(stale, items);
  assert.equal(restored.progress.length, 0);
  assert.deepEqual(restored.skipped, { progress: 1, activity: 0 });
  assert.deepEqual(restored.practiceTaskState, ["practice-1"]);
});

test("Tageseinheit reserviert Budget für neue Inhalte trotz vieler fälliger Passagen", () => {
  const due = Array.from({ length: 10 }, (_, i) => ({ content: { id: "due-" + i }, contentType: "readingPassage" }));
  const fresh = Array.from({ length: 5 }, (_, i) => ({ content: { id: "voc-" + i }, contentType: "vocabulary", introMode: true }));
  const selected = selectSessionItems(due, fresh, 20);
  const dueCount = selected.filter((x) => x.content.id.startsWith("due-")).length;
  const freshCount = selected.filter((x) => x.content.id.startsWith("voc-")).length;
  assert.ok(dueCount >= 1 && dueCount <= 4);
  assert.ok(freshCount >= 1);
  const onlyDue = selectSessionItems(due, [], 20);
  assert.equal(onlyDue.length, 5);
});

test("Tempotraining fächert mehrteilige Reading-Passagen vollständig auf", () => {
  const pool = [
    {
      contentType: "readingPassage",
      content: {
        id: "rp-1",
        scenario: "Scenario",
        questions: [
          { questionText: "Q1", options: [{ id: "a", text: "A", correct: true }] },
          { questionText: "Q2", options: [{ id: "b", text: "B", correct: true }] }
        ]
      }
    },
    {
      contentType: "question",
      content: { id: "q-1", questionText: "Q3", options: [{ id: "c", text: "C", correct: true }] }
    }
  ];
  const expanded = expandExamItems(pool);
  assert.equal(expanded.length, 3);
  assert.deepEqual(expanded.map((e) => e.key), ["rp-1#0", "rp-1#1", "q-1"]);
  assert.equal(expanded[1].q.scenario, "Scenario");
});

test("Leseteilfragen behalten bei Umsortierung stabile Entwurfschlüssel", () => {
  const questions = [
    { id: "rp-q-b", text: "B", options: [{ id: "b", correct: true }] },
    { id: "rp-q-a", text: "A", options: [{ id: "a", correct: true }] }
  ];
  const passage = { contentType: "readingPassage", content: { id: "rp-stable", questions } };
  assert.deepEqual(expandExamItems([passage]).map((entry) => entry.key), ["rp-stable#rp-q-b", "rp-stable#rp-q-a"]);

  const reordered = {
    ...passage,
    content: { ...passage.content, questions: [questions[1], questions[0]] }
  };
  const expanded = expandExamItems([reordered]);
  assert.deepEqual(expanded.map((entry) => entry.key), ["rp-stable#rp-q-a", "rp-stable#rp-q-b"]);
  assert.equal(expanded[0].legacyKey, "rp-stable#0");
});

test("eine leere Salesforce-Sicherung mit Einstellungen ist wieder einlesbar", () => {
  const backup = {
    exportVersion: 1, trainer: "salesforce", learningProgress: [], activityLog: [],
    settings: { theme: "light", certificationPath: "foundations" }
  };
  assert.deepEqual(validateBackup(backup, []), {
    progress: [], activity: [], settings: backup.settings, settingsOnly: true,
    skipped: { progress: 0, activity: 0 }, practiceTaskState: []
  });
});

test("Prüfungswiederholung übernimmt bei Passagen nur die gewählten Teilfragen", async () => {
  const { reviewPracticeItems } = await import("../sfz_app/js/examSession.js");
  const questions = [{ questionText: "Falsch" }, { questionText: "Offen" }, { questionText: "Richtig" }];
  const passage = { contentType: "readingPassage", content: { id: "rp-1", questions, scenario: "Kontext" } };
  const expanded = expandExamItems([passage]);
  const [retry] = reviewPracticeItems([expanded[0]]);
  assert.equal(retry.content.id, "rp-1");
  assert.equal(retry.content.scenario, "Kontext");
  assert.deepEqual(retry.content.questions.map(({ questionText }) => questionText), ["Falsch"]);
  assert.equal(passage.content.questions.length, 3);
});

test("Tagesentwurf bleibt auch nach Tageswechsel fortsetzbar und wird entsprechend markiert", () => {
  const store = new Map();
  const prevStorage = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k)
  };
  try {
    const items = [{ content: { id: "voc-1" }, contentType: "vocabulary" }];
    store.set(dailyDraftKey("foundations"), JSON.stringify({
      date: "2026-11-27",
      path: "foundations",
      queueIds: [{ id: "voc-1", introMode: true }],
      index: 0
    }));
    const sameDay = readDailyDraft("2026-11-27", "foundations", items);
    assert.equal(sameDay.isPreviousDay, false);
    const nextDay = readDailyDraft("2026-11-28", "foundations", items);
    assert.equal(nextDay.isPreviousDay, true);
    assert.equal(nextDay.queue[0].content.id, "voc-1");
    assert.equal(readDailyDraft("2026-11-28", "administrator", items), null);
    assert.equal(formatDateDE("2026-11-27"), "27.11.2026");
  } finally {
    globalThis.localStorage = prevStorage;
  }
});

test("computeWeakDomains filtert nach Mindestanzahl und sortiert nach niedrigster Trefferquote", () => {
  const domains = new Map([["d1", { name: "Domain 1" }], ["d2", { name: "Domain 2" }], ["d3", { name: "Domain 3" }]]);
  const activity = [
    { examDomainId: "d1", correct: false }, { examDomainId: "d1", correct: false }, { examDomainId: "d1", correct: true },
    { examDomainId: "d2", correct: true }, { examDomainId: "d2", correct: true }, { examDomainId: "d2", correct: true },
    { examDomainId: "d3", correct: false }
  ];
  const { weak, practiced } = computeWeakDomains(activity, domains);
  assert.equal(practiced.length, 2);
  assert.deepEqual(weak.map((d) => [d.id, d.accuracy]), [["d1", 33]]);
});

test("filterPool grenzt nach Format, Thema und Lernstatus ein", () => {
  const baseFilters = {
    certification: "foundations", examDomainId: "all", cefr: "both",
    format: "all", difficulty: "all", errorStatus: "all"
  };
  const item = (id, contentType, examDomainId) => ({
    contentType, content: { id, certification: "foundations", examDomainId, cefr: "B1", difficulty: "easy" }
  });
  const items = [item("v1", "vocabulary", "d1"), item("q1", "question", "d1"), item("q2", "question", "d2"), item("q3", "question", "d2")];
  const progress = new Map([["q1", { lastResult: "incorrect" }], ["q2", { lastResult: "correct", flag: "later" }]]);
  const ids = (patch) => filterPool(items, { ...baseFilters, ...patch }, progress).map((entry) => entry.content.id);

  assert.deepEqual(ids({}), ["v1", "q1", "q2", "q3"]);
  assert.deepEqual(ids({ format: "question", examDomainId: "d1" }), ["q1"]);
  assert.deepEqual(ids({ errorStatus: "wrong" }), ["q1"]);
  assert.deepEqual(ids({ errorStatus: "later" }), ["q2"]);
  assert.deepEqual(ids({ errorStatus: "new" }), ["v1", "q3"]);
  assert.deepEqual(ids({ cefr: "B2" }), []);
});
