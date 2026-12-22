// Der Lernstand liegt nur in diesem Browser. Dieses Modul bittet um dauerhaften
// Speicher und erinnert nach 7 Tagen ohne Sicherung an den Export.

const LAST_EXPORT_KEY = "sfz-last-export";
const REMIND_AFTER_MS = 7 * 86400000;

export function backupReminderDue(activity, lastExportAt, now = new Date()) {
  const times = activity.map((event) => Date.parse(event.ts)).filter(Number.isFinite);
  if (times.length === 0) return false;
  const exported = Date.parse(lastExportAt);
  if (Number.isNaN(exported)) return now - Math.min(...times) >= REMIND_AFTER_MS;
  return now - exported >= REMIND_AFTER_MS && times.some((time) => time > exported);
}

export function readLastExport() {
  try {
    return localStorage.getItem(LAST_EXPORT_KEY);
  } catch {
    return null;
  }
}

export function markExported() {
  try {
    localStorage.setItem(LAST_EXPORT_KEY, new Date().toISOString());
  } catch {
    // Ohne localStorage bleibt nur der wiederholte Hinweis.
  }
}

/** Bittet den Browser, den Lernstand nicht automatisch zu löschen. Eine Ablehnung ist kein Fehler. */
export function requestPersistentStorage() {
  navigator.storage?.persist?.().catch(() => {});
}
