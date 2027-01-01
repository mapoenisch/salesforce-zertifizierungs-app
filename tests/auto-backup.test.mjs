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

test("Prüfungsergebnisse ohne Antworten gehen nicht verloren", async () => {
  const result = (sessionId) => ({
    sessionId, type: "mini", path: "foundations", ts: "2027-01-12T10:00:00.000Z", correct: 0, total: 10, percent: 0
  });
  const mine = (ids, backupSource = "a") => ({ ...backup([]), backupSource, examResults: ids.map(result) });
  const target = folder();
  await writeToFolder(target, mine(["a1"]));
  assert.equal((await writeToFolder(target, mine(["a1", "a2"]))).keptAs, null, "eigener neuerer Stand braucht keine Kopie");

  const { keptAs } = await writeToFolder(target, mine(["b1"], "b"));
  assert.deepEqual(read(target, keptAs).examResults.map(({ sessionId }) => sessionId), ["a1", "a2"]);

  // Auch eine schon vorhandene Kopie wird nur ersetzt, wenn der neuere Stand ihre Ergebnisse enthält.
  await writeToFolder(target, mine(["a3"]));
  const second = await writeToFolder(target, mine(["b1"], "b"));
  assert.notEqual(second.keptAs, keptAs);
  assert.equal(read(target, keptAs).examResults.length, 2);
});

test("Vormerkungen und Praxis-Häkchen ohne Antworten gehen nicht verloren", async () => {
  const other = { ...backup([]), backupSource: "anderes-geraet" };
  const empty = { ...backup([]), learningProgress: [], practiceTaskState: [], backupSource: "dieses-geraet" };
  for (const part of ["learningProgress", "practiceTaskState"]) {
    const target = folder({ "salesforce-lernstand.json": JSON.stringify({ ...empty, [part]: other[part], backupSource: "anderes-geraet" }) });
    const { keptAs } = await writeToFolder(target, empty);
    assert.equal(read(target, keptAs)[part].length, 1, part);
  }
});

test("zwei Antworten mit gleichem Zeitpunkt zählen einzeln", async () => {
  const [first] = activity(1);
  const both = backup([first, { ...first, id: 2, contentId: "q2" }]);
  const target = folder({ "salesforce-lernstand.json": JSON.stringify(both) });
  assert.ok((await writeToFolder(target, backup([first]))).keptAs);
});

test("in der eigenen Sicherung entfernte Vormerkungen brauchen keine Kopie", async () => {
  const own = { ...backup(activity(2)), backupSource: "dieses-geraet" };
  const target = folder({ "salesforce-lernstand.json": JSON.stringify(own) });
  const next = { ...own, learningProgress: [], practiceTaskState: [] };
  assert.equal((await writeToFolder(target, next)).keptAs, null);
});

test("eine Sicherung mit beschädigtem Fortschritt bleibt als Kopie liegen", async () => {
  const own = { ...backup(activity(2)), backupSource: "dieses-geraet" };
  const target = folder({ "salesforce-lernstand.json": JSON.stringify({ ...own, learningProgress: "kaputt" }) });
  const { keptAs } = await writeToFolder(target, own);
  assert.equal(read(target, keptAs).learningProgress, "kaputt");
});

test("zwei aufgehobene Stände mit gleichem Zeitpunkt überschreiben sich nicht", async () => {
  const other = (count) => JSON.stringify({ ...backup(activity(count, "2026-11-01")), exportedAt: "2026-11-01T12:30:00.000Z" });
  const target = folder({ "salesforce-lernstand.json": other(4) });
  const first = await writeToFolder(target, backup(activity(1)));
  target.store.set("salesforce-lernstand.json", other(3));
  const second = await writeToFolder(target, backup(activity(1)));
  assert.equal(read(target, first.keptAs).activityLog.length, 4);
  assert.equal(read(target, second.keptAs).activityLog.length, 3);
});

test("zwei Geräte im selben Ordner: je Gerät bleibt eine aktuelle Kopie", async () => {
  const device = (source, day, count) => ({ ...backup(activity(count, day)), backupSource: source, exportedAt: new Date().toISOString() });
  const target = folder();
  for (let round = 1; round <= 4; round += 1) {
    await writeToFolder(target, device("111-1", "2026-11-01", round));
    await writeToFolder(target, device("222-2", "2026-11-02", round));
  }
  assert.equal(target.store.size, 3);
  assert.equal(read(target, "salesforce-lernstand-alt-1111.json").activityLog.length, 4);
  assert.equal(read(target, "salesforce-lernstand-alt-2222.json").activityLog.length, 3);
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
