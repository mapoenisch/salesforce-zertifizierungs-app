import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { restoreExamEntries } from "../sfz_app/js/examSession.js";
import { restoreBackup, validateBackup } from "../sfz_app/js/exportImport.js";
import { readDonePracticeTaskIds } from "../sfz_app/js/practiceTasks.js";
import { dailyDraftKey, dailySubmissionId, readDailyDraft } from "../sfz_app/js/sessionDrafts.js";
import { isOlderVersion } from "../sfz_app/js/utils.js";
import * as sm2 from "../sfz_app/js/sm2.js";

// Lernstand, Entwürfe und Sicherungen müssen überarbeitete und entfernte Inhalte überstehen.
const VERSION = "2027-01-10.1";
const question = (id, extra = {}) => ({
  contentType: "question",
  content: { id, certification: "foundations", examDomainId: "fnd-ecosystem", cefr: "B1", options: [{ id: "a" }, { id: "b" }], ...extra }
});

function withDraft(draft, run) {
  const previous = globalThis.localStorage;
  globalThis.localStorage = { getItem: (key) => (key === dailyDraftKey("foundations") ? JSON.stringify(draft) : null) };
  try {
    return run();
  } finally {
    globalThis.localStorage = previous;
  }
}
const daily = (ids, extra) => ({
  date: "2026-12-22", path: "foundations", queueIds: ids.map((id) => ({ id, introMode: false })), index: 0, ...extra
});

test("Laufende Prüfung behält vorhandene Fragen, wenn eine Frage entfernt wurde", () => {
  const saved = { examKeys: ["q1", "weg", "q2", "q3"], current: 2 };
  const { entries, removed, current } = restoreExamEntries(saved, [question("q1"), question("q2"), question("q3")]);
  assert.deepEqual(entries.map(({ key }) => key), ["q1", "q2", "q3"]);
  assert.equal(removed, 1);
  assert.equal(current, 1, "Die offene Frage q2 bleibt die offene Frage");
});

test("Laufende Prüfung lässt Fragen mit geänderter Lösung nur nach einem Versionswechsel entfallen", () => {
  const items = [question("q1"), question("q2", { keyChangedIn: VERSION })];
  const keys = (saved) => restoreExamEntries({ examKeys: ["q1", "q2"], ...saved }, items).entries.map(({ key }) => key);
  assert.deepEqual(keys({}), ["q1"], "Alter Entwurf ohne Version");
  assert.deepEqual(keys({ contentVersion: "2026-12-22.4" }), ["q1"]);
  assert.deepEqual(keys({ contentVersion: VERSION }), ["q1", "q2"]);
  assert.deepEqual(keys({ contentVersion: "2027-01-10.2" }), ["q1", "q2"], "Antwort entstand schon mit der neuen Lösung");
  assert.deepEqual(keys({ contentVersion: "2027-01-9.12" }), ["q1"], "Versionsteile zählen als Zahlen");
});

test("Kein Inhalt nennt eine Lösungsänderung, die neuer ist als die ausgelieferte Version", () => {
  const load = (file) => JSON.parse(fs.readFileSync(new URL(`../sfz_app/data/${file}.json`, import.meta.url), "utf8"));
  const { contentVersion } = load("manifest");
  const items = ["questions", "definitions", "vocabulary", "reading-passages", "practice-tasks"].flatMap(load);
  const ahead = items.filter(({ keyChangedIn }) => keyChangedIn && isOlderVersion(contentVersion, keyChangedIn));
  assert.deepEqual(ahead.map(({ id }) => id), []);
  assert.equal(isOlderVersion(contentVersion, "2026-12-23.1"), false, "Die Umbau-Fassung braucht eine eigene Version");
});

test("Nachgerückte Aufgabe der Tageseinheit teilt sich keinen Speicherschlüssel mit einer erledigten", () => {
  assert.notEqual(dailySubmissionId("s1", question("q1")), dailySubmissionId("s1", question("q2")));
  assert.equal(dailySubmissionId("s1", question("q1")), dailySubmissionId("s1", question("q1")));
});

test("Prüfungsentwurf findet Teilfragen weiter über den alten Index-Schlüssel", () => {
  const passage = { contentType: "readingPassage", content: { id: "r1", questions: [{ id: "r1-q1", options: [] }] } };
  assert.deepEqual(restoreExamEntries({ examKeys: ["r1#0"] }, [passage]).entries.map(({ key }) => key), ["r1#r1-q1"]);
});

test("Prüfungsentwurf ohne verbliebene Frage liefert eine leere Auswahl", () => {
  assert.deepEqual(restoreExamEntries({ examKeys: ["weg"], current: 0 }, []), { entries: [], removed: 1, current: 0 });
});

test("Tageseinheit läuft ohne entfernte Aufgaben an derselben Stelle weiter", () => {
  const draft = daily(["weg", "q1", "q2"], { index: 2, itemDraft: { selected: "a" } });
  const restored = withDraft(draft, () => readDailyDraft("2026-12-22", "foundations", [question("q1"), question("q2")]));
  assert.deepEqual(restored.queue.map(({ content }) => content.id), ["q1", "q2"]);
  assert.equal(restored.index, 1);
  assert.deepEqual(restored.itemDraft, { selected: "a" });
});

test("Tageseinheit verwirft die angefangene Antwort, wenn die offene Aufgabe entfernt wurde", () => {
  const draft = daily(["q1", "weg", "q2"], { index: 1, itemDraft: { selected: "a" } });
  const restored = withDraft(draft, () => readDailyDraft("2026-12-22", "foundations", [question("q1"), question("q2")]));
  assert.equal(restored.queue[restored.index].content.id, "q2");
  assert.deepEqual(restored.itemDraft, {});
});

test("Tageseinheit verwirft die angefangene Antwort bei geänderter Lösung", () => {
  const items = [question("q1", { keyChangedIn: VERSION })];
  const read = (contentVersion) => withDraft(daily(["q1"], { contentVersion, itemDraft: { selected: "a" } }),
    () => readDailyDraft("2026-12-22", "foundations", items)).itemDraft;
  assert.deepEqual(read("2026-12-22.4"), {});
  assert.deepEqual(read(VERSION), { selected: "a" });
  assert.deepEqual(read("2027-01-10.2"), { selected: "a" });
});

test("Tageseinheit beginnt neu, wenn keine offene Aufgabe übrig ist", () => {
  const draft = daily(["q1", "weg"], { index: 1 });
  assert.equal(withDraft(draft, () => readDailyDraft("2026-12-22", "foundations", [question("q1")])), null);
});

const backup = (records) => ({
  exportVersion: 1, trainer: "salesforce", learningProgress: records, activityLog: [], settings: { theme: "light" }
});

test("Sicherung bleibt lesbar, wenn sich das Sprachniveau eines Inhalts geändert hat", () => {
  const record = sm2.emptyProgress(question("q1").content, "question");
  const { progress } = validateBackup(backup([record]), [question("q1", { cefr: "B2" })]);
  assert.deepEqual(progress, [{ ...record, cefr: "B2" }]);
  assert.throws(() => validateBackup(backup([{ ...record, cefr: "C1" }]), [question("q1")]), /ungültig/);
});

test("Sicherung nur mit entfernten Inhalten ersetzt den vorhandenen Lernstand nicht", () => {
  const record = sm2.emptyProgress(question("weg").content, "question");
  const restored = validateBackup(backup([record]), [question("q1")]);
  assert.equal(restored.settingsOnly, true);
  assert.deepEqual(restored.skipped, { progress: 1, activity: 0 });
});

test("Sicherung nur mit entfernten Inhalten übernimmt erledigte Praxisaufgaben zusätzlich", async () => {
  const store = new Map([["salesforce-trainer-practice-done", JSON.stringify(["task-1"])]]);
  const previous = globalThis.localStorage;
  globalThis.localStorage = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) };
  try {
    const record = sm2.emptyProgress(question("weg").content, "question");
    await restoreBackup(validateBackup({ ...backup([record]), settings: {}, practiceTaskState: ["task-2"] }, []));
    assert.deepEqual([...readDonePracticeTaskIds()], ["task-1", "task-2"]);
  } finally {
    globalThis.localStorage = previous;
  }
});
