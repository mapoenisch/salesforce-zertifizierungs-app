import assert from "node:assert/strict";
import test from "node:test";
import { shareBackup, writeToFolder } from "../sfz_app/js/autoBackup.js";
import { buildBackup, validateBackup } from "../sfz_app/js/exportImport.js";

const item = {
  contentType: "question",
  content: { id: "q1", certification: "foundations", examDomainId: "fnd-ecosystem", cefr: "B1" }
};
const base = { contentId: "q1", contentType: "question", certification: "foundations", examDomainId: "fnd-ecosystem", cefr: "B1" };
const activity = (count, day = "2026-12-22") => Array.from({ length: count }, (_, index) => ({
  ...base, id: index + 1, ts: `${day}T10:00:${String(index).padStart(2, "0")}.000Z`, isNew: index === 0, correct: true
}));
const progress = [{ ...base, repetitions: 1, intervalDays: 1, easeFactor: 2.5, nextReviewDate: "2026-12-24", lastResult: "correct", flag: null }];
const backup = (entries) => buildBackup({
  progress, activity: entries, settings: { theme: "light", certificationPath: "foundations" }, practiceTaskIds: ["task-fnd-001"]
});

/** Ordner im Speicher. Geschrieben wird wie im Browser erst mit close(). */
function folder(files = {}) {
  const store = new Map(Object.entries(files));
  return {
    store,
    async getFileHandle(name, { create = false } = {}) {
      if (!store.has(name) && !create) throw Object.assign(new Error("fehlt"), { name: "NotFoundError" });
      if (!store.has(name)) store.set(name, "");
      return {
        getFile: async () => ({ text: async () => store.get(name) }),
        createWritable: async () => {
          let text = "";
          return { write: async (part) => { text += part; }, close: async () => store.set(name, text), abort: async () => {} };
        }
      };
    }
  };
}
const read = (target, name = "salesforce-lernstand.json") => JSON.parse(target.store.get(name));

test("geschriebene Sicherung lässt sich mit gleicher Anzahl wieder einlesen", async () => {
  const target = folder();
  await writeToFolder(target, backup(activity(3)));
  const restored = validateBackup(read(target), [item]);
  assert.equal(restored.activity.length, 3);
  assert.equal(restored.progress.length, 1);
  assert.deepEqual(restored.practiceTaskState, ["task-fnd-001"]);
  assert.equal(restored.settings.certificationPath, "foundations");
});

test("die eigene ältere Sicherung wird ohne Kopie ersetzt", async () => {
  const target = folder();
  await writeToFolder(target, backup(activity(2)));
  await writeToFolder(target, backup(activity(5)));
  assert.deepEqual([...target.store.keys()], ["salesforce-lernstand.json"]);
  assert.equal(read(target).activityLog.length, 5);
});

test("ein fremder oder zurückgesetzter Lernstand geht nicht verloren", async () => {
  const other = { ...backup(activity(4, "2026-11-01")), exportedAt: "2026-11-01T12:30:00.000Z" };
  const target = folder({ "salesforce-lernstand.json": JSON.stringify(other) });
  const result = await writeToFolder(target, backup(activity(1)));
  assert.equal(read(target).activityLog.length, 1);
  assert.match(result.keptAs, /^salesforce-lernstand-alt-2026-11-01-.*\.json$/);
  assert.equal(read(target, result.keptAs).activityLog.length, 4);
});

test("eine unlesbare vorhandene Datei wird vor dem Überschreiben aufgehoben", async () => {
  const target = folder({ "salesforce-lernstand.json": "{kaputt" });
  const result = await writeToFolder(target, backup(activity(1)));
  assert.equal(target.store.get(result.keptAs), "{kaputt");
  assert.equal(read(target).activityLog.length, 1);
});

test("eine leere vorhandene Datei braucht keine Kopie", async () => {
  const target = folder({ "salesforce-lernstand.json": "" });
  assert.equal((await writeToFolder(target, backup(activity(1)))).keptAs, null);
});

test("scheitert das Schreiben, bleibt die letzte Sicherung stehen", async () => {
  const target = folder();
  await writeToFolder(target, backup(activity(2)));
  const open = target.getFileHandle;
  target.getFileHandle = async (...args) => ({
    ...(await open(...args)),
    createWritable: async () => ({ write: async () => { throw new Error("voll"); }, close: async () => {}, abort: async () => {} })
  });
  await assert.rejects(writeToFolder(target, backup(activity(3))), /voll/);
  assert.equal(read(target).activityLog.length, 2);
});

test("Teilen meldet Erfolg, Abbruch und fehlende Unterstützung getrennt", async () => {
  const file = { name: "sicherung.json" };
  const failing = (name) => ({ canShare: () => true, share: async () => { throw Object.assign(new Error(name), { name }); } });
  assert.equal(await shareBackup(file, { canShare: () => true, share: async () => {} }), "shared");
  assert.equal(await shareBackup(file, failing("AbortError")), "cancelled");
  assert.equal(await shareBackup(file, failing("NotAllowedError")), "unsupported");
  assert.equal(await shareBackup(file, {}), "unsupported");
});
