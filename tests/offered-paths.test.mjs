import assert from "node:assert/strict";
import { test } from "node:test";

const SETTINGS = "salesforce-trainer-settings";
const store = new Map([[SETTINGS, JSON.stringify({ theme: "light", certificationPath: "administrator-full" })]]);
globalThis.localStorage = {
  getItem: (key) => store.get(key) ?? null,
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key)
};

const { isOfferedContent, offeredPaths, supportedPath } = await import("../sfz_app/js/learningScope.js");
const { state } = await import("../sfz_app/js/state.js");
const { validateBackup } = await import("../sfz_app/js/exportImport.js");
const { tourSteps } = await import("../sfz_app/js/tourSteps.js");
const sm2 = await import("../sfz_app/js/sm2.js");

test("Nur Foundations wird angeboten", () => {
  assert.deepEqual(offeredPaths, ["foundations"]);
  assert.equal(supportedPath("foundations"), "foundations");
  assert.equal(supportedPath("administrator"), null);
  assert.equal(supportedPath("administrator-full"), null);
});

test("Inhalte abgeschalteter Pfade gelten als nicht angeboten", () => {
  assert.equal(isOfferedContent({ certification: "foundations" }), true);
  assert.equal(isOfferedContent({ certification: "administrator" }), false);
});

test("Wer einen abgeschalteten Pfad hatte, wählt neu und bekommt einen Hinweis", () => {
  assert.equal(state.settings.certificationPath, null);
  assert.equal(state.settings.theme, "light");
  assert.equal(state.pathPaused, true);
});

test("Sicherung mit abgeschaltetem Pfad behält den Administrator-Lernstand", () => {
  const content = { id: "def-adm-001", certification: "administrator", examDomainId: "adm-automation", cefr: "B1" };
  const record = sm2.emptyProgress(content, "definition");
  const backup = {
    exportVersion: 1, trainer: "salesforce", learningProgress: [record], activityLog: [],
    settings: { theme: "dark", certificationPath: "administrator" }
  };
  const restored = validateBackup(backup, [{ content, contentType: "definition" }]);
  assert.equal(restored.progress.length, 1);
  assert.deepEqual(restored.settings, { theme: "dark" });
  assert.throws(() => validateBackup({ ...backup, settings: { certificationPath: "unbekannt" } },
    [{ content, contentType: "definition" }]), /Einstellungen/);
});

test("Sicherung mit unmöglicher Zertifizierung gilt als beschädigt", () => {
  const content = { id: "def-fnd-001", certification: "foundations", examDomainId: "fnd-ecosystem", cefr: "B1" };
  const other = { ...content, id: "def-fnd-002" };
  const items = [content, other].map((entry) => ({ content: entry, contentType: "definition" }));
  const [good, bad] = [content, other].map((entry) => sm2.emptyProgress(entry, "definition"));
  const backup = (record) => ({ exportVersion: 1, trainer: "salesforce", learningProgress: [good, record], activityLog: [] });
  assert.throws(() => validateBackup(backup({ ...bad, certification: "kaputt" }), items), /Eintrag 2/);
  // Entfernte Inhalte sind keine Beschädigung und werden nur übersprungen.
  assert.equal(validateBackup(backup({ ...bad, contentId: "entfernt" }), items).skipped.progress, 1);
});

test("Umsortierte Aufgaben behalten beim Import ihren Lernstand", () => {
  const content = { id: "def-fnd-001", certification: "foundations", examDomainId: "fnd-ecosystem", cefr: "B1" };
  const record = sm2.emptyProgress({ ...content, certification: "administrator", examDomainId: "adm-automation" }, "definition");
  const restored = validateBackup({ exportVersion: 1, trainer: "salesforce", learningProgress: [record], activityLog: [] },
    [{ content, contentType: "definition" }]);
  assert.equal(restored.skipped.progress, 0);
  assert.equal(restored.progress[0].certification, "foundations");
  assert.equal(restored.progress[0].examDomainId, "fnd-ecosystem");
});

test("Tour nennt keine abgeschalteten Pfade", () => {
  assert.doesNotMatch(JSON.stringify(tourSteps), /Administrator|Lernpfad wechseln/);
});
