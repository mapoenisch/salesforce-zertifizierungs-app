import { paths } from "./learningScope.js";
import { isCalendarDate, isOlderVersion } from "./utils.js";

// Entwürfe bleiben lokal und werden getrennt vom abgeschlossenen Lernstand gespeichert.
// Die Namen ohne Lernpfad stammen aus der alten Version. Neue Entwürfe tragen den Lernpfad im Namen.
export const DAILY_DRAFT = "sfz_daily_session_v1";
export const EXAM_DRAFT = "sfz_mini_exam_v1";
export const FULL_EXAM_DRAFT = "sfz_full_exam_v1";

export function dailyDraftKey(path) {
  return `${DAILY_DRAFT}:${path}`;
}

/** Tempotraining und Vollprüfung überschreiben sich nicht gegenseitig, verschiedene Lernpfade auch nicht. */
export function examDraftKey(type, path) {
  return `${type && type !== "mini" ? FULL_EXAM_DRAFT : EXAM_DRAFT}:${path}`;
}

/**
 * Entwürfe aus der alten Version ziehen an den Platz ihres Lernpfads um. Ist er belegt, bleibt der alte
 * Entwurf liegen: An seinen Platz schreibt niemand mehr.
 */
export async function adoptLegacyDrafts() {
  for (const legacyKey of [DAILY_DRAFT, EXAM_DRAFT, FULL_EXAM_DRAFT]) {
    const saved = readDraft(legacyKey);
    if (!paths.includes(saved?.path)) continue;
    const key = legacyKey === DAILY_DRAFT ? dailyDraftKey(saved.path) : examDraftKey(saved.type, saved.path);
    await withDraftLock(key, () => {
      // Während des Wartens kann der alte Entwurf gelöscht worden sein.
      const unchanged = JSON.stringify(readDraft(legacyKey)) === JSON.stringify(saved);
      if (unchanged && !readDraft(key) && writeDraft(key, saved)) writeDraft(legacyKey, null);
    });
  }
}

/** Prüfen und Schreiben gehören zusammen, sonst kommt ein anderer Tab dazwischen. */
export async function withDraftLock(key, run) {
  return globalThis.navigator?.locks?.request ? navigator.locks.request(key, run) : run();
}

export function readDraft(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}

export function writeDraft(key, draft) {
  try {
    if (draft) localStorage.setItem(key, JSON.stringify(draft));
    else localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export function clearSessionDrafts() {
  const keys = paths.flatMap((path) => [dailyDraftKey(path), examDraftKey("mini", path), examDraftKey("full", path)]);
  return [DAILY_DRAFT, EXAM_DRAFT, FULL_EXAM_DRAFT, ...keys].map((key) => writeDraft(key, null)).every(Boolean);
}

export function newSessionId() {
  return Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-");
}

/**
 * Liest die unterbrochene Tageseinheit. Seit dem Pausieren entfernte Aufgaben entfallen, die
 * Position rückt entsprechend nach. Die angefangene Antwort gilt nur für dieselbe Aufgabe mit
 * unveränderter Lösung.
 */
export function readDailyDraft(date, path, items) {
  const draft = readDraft(dailyDraftKey(path));
  if (!draft || draft.path !== path || !Array.isArray(draft.queueIds) || !isCalendarDate(draft.date)) {
    return null;
  }

  const byId = new Map(items.map((item) => [item.content.id, item]));
  const index = draft.index ?? 0;
  if (!Number.isInteger(index) || index < 0 || index >= draft.queueIds.length) return null;
  const restored = draft.queueIds.map((entry) => {
    const item = byId.get(entry?.id);
    return item && { ...item, introMode: Boolean(entry.introMode) };
  });
  const queue = restored.filter(Boolean);
  const position = restored.slice(0, index).filter(Boolean).length;
  if (position >= queue.length) return null;
  const open = restored[index];
  const answerValid = open && !(open.content.keyChangedIn && isOlderVersion(draft.contentVersion, open.content.keyChangedIn));
  return {
    ...draft, queue, index: position, isPreviousDay: draft.date !== date,
    itemDraft: answerValid ? draft.itemDraft : {}
  };
}

/**
 * Kennung gegen doppeltes Speichern. Sie hängt am Inhalt, nicht an der Position: Entfällt eine
 * Aufgabe, rückt die nächste auf und würde sonst als bereits gespeichert gelten.
 */
export function dailySubmissionId(sessionId, item) {
  return `daily:${sessionId}:${item.content.id}`;
}
