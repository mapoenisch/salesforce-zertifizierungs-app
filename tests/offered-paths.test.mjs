import assert from "node:assert/strict";
import { test } from "node:test";

const SETTINGS = "salesforce-trainer-settings";
const store = new Map([[SETTINGS, JSON.stringify({ theme: "light", certificationPath: "administrator-full" })]]);
globalThis.localStorage = {
  getItem: (key) => store.get(key) ?? null,
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key)
};

const { isOfferedContent, isPausedPath, offeredPaths, supportedPath } = await import("../sfz_app/js/learningScope.js");
const { state } = await import("../sfz_app/js/state.js");
const { validateBackup } = await import("../sfz_app/js/exportImport.js");
const { tourSteps } = await import("../sfz_app/js/tourSteps.js");
const sm2 = await import("../sfz_app/js/sm2.js");

test("Alle drei Lernpfade sind wählbar", () => {
  assert.deepEqual(offeredPaths, ["foundations", "administrator", "administrator-full"]);
  for (const path of offeredPaths) {
    assert.equal(supportedPath(path), path);
    assert.equal(isPausedPath(path), false);
  }
  assert.equal(supportedPath("unbekannt"), null);
  assert.equal(isPausedPath("unbekannt"), false);
});

test("Inhalte beider Zertifizierungen werden angeboten", () => {
  assert.equal(isOfferedContent({ certification: "foundations" }), true);
  assert.equal(isOfferedContent({ certification: "administrator" }), true);
});

test("Ein gespeicherter Kombi-Pfad bleibt beim Start erhalten", () => {
  assert.equal(state.settings.certificationPath, "administrator-full");
  assert.equal(state.settings.theme, "light");
  assert.equal(state.pathPaused, false);
});

test("Ein Lernpfad lässt sich weiterhin pausieren", () => {
  const all = offeredPaths.splice(1);
  try {
    assert.equal(supportedPath("administrator"), null);
    assert.equal(isPausedPath("administrator-full"), true);
  } finally {
    offeredPaths.push(...all);
  }
});

test("Sicherung mit Administrator-Pfad stellt Pfad und Lernstand wieder her", () => {
  const content = { id: "def-adm-001", certification: "administrator", examDomainId: "adm-automation", cefr: "B1" };
  const record = sm2.emptyProgress(content, "definition");
  const items = [{ content, contentType: "definition" }];
  for (const certificationPath of ["administrator", "administrator-full"]) {
    const backup = {
      exportVersion: 1, trainer: "salesforce", learningProgress: [record], activityLog: [],
      settings: { theme: "dark", certificationPath }
    };
    const restored = validateBackup(backup, items);
    assert.deepEqual(restored.progress, [record]);
    assert.deepEqual(restored.settings, { theme: "dark", certificationPath });
  }
  const unknown = {
    exportVersion: 1, trainer: "salesforce", learningProgress: [record], activityLog: [],
    settings: { certificationPath: "unbekannt" }
  };
  assert.throws(() => validateBackup(unknown, items), /Einstellungen/);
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

test("Tour nennt die Administrator-Pfade und den Pfadwechsel", () => {
  assert.match(tourSteps["#/onboarding"].at(-1).text, /Administrator-Pfade.*Wechseln kannst du jederzeit/);
  assert.ok(tourSteps["#/settings"].some((step) => step.title === "Lernpfad wechseln"));
});
