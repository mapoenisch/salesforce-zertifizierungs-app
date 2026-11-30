// practiceTasks.js — Lokaler Erledigt-Status der optionalen Praxisaufgaben.
// Der Status gehört zum Lernstand und wird deshalb exportiert, importiert und zurückgesetzt.

const PRACTICE_DONE_KEY = "salesforce-trainer-practice-done";

export function readDonePracticeTaskIds() {
  try {
    const raw = JSON.parse(localStorage.getItem(PRACTICE_DONE_KEY) || "[]");
    return new Set(Array.isArray(raw) ? raw.filter((id) => typeof id === "string") : []);
  } catch {
    return new Set();
  }
}

export function writeDonePracticeTaskIds(ids) {
  try {
    localStorage.setItem(PRACTICE_DONE_KEY, JSON.stringify([...ids]));
    return true;
  } catch {
    return false;
  }
}

export function setPracticeTaskDone(taskId, done) {
  const ids = readDonePracticeTaskIds();
  if (done) ids.add(taskId);
  else ids.delete(taskId);
  return writeDonePracticeTaskIds(ids);
}

export function importPracticeTaskState(ids) {
  return writeDonePracticeTaskIds(new Set(Array.isArray(ids) ? ids.filter((id) => typeof id === "string") : []));
}

export function clearPracticeTaskState() {
  try {
    localStorage.removeItem(PRACTICE_DONE_KEY);
    return true;
  } catch {
    return false;
  }
}
