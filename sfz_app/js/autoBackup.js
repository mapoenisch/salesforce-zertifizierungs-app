// autoBackup.js — Sicherung ohne Handarbeit: in einen einmal gewählten Ordner (Chrome und Edge
// am Computer) oder über das Teilen-Menü (Safari, iOS, Firefox auf Android).
//
// Gewählt wird ein Ordner und keine Datei: Der Dialog „Speichern unter“ leert eine vorhandene
// Datei schon bei der Auswahl. Eine alte Sicherung wäre dann verloren, bevor wir sie lesen können.

import { createBackup } from "./exportImport.js";
import { markExported } from "./backupReminder.js";

const FILE_NAME = "salesforce-lernstand.json";
const STATUS_KEY = "sfz-auto-backup";
const DB_NAME = "salesforce-trainer-backup";
const STORE = "handles";
const FOLDER = "folder";
const ACCESS = { mode: "readwrite" };

export function isAutoBackupSupported() {
  return typeof globalThis.showDirectoryPicker === "function" && Boolean(globalThis.indexedDB);
}

/** `null` ohne gewählten Ordner, sonst `{ state: "ok" | "permission" | "error", at, keptAs }`. */
export function readAutoBackupStatus() {
  try {
    return JSON.parse(localStorage.getItem(STATUS_KEY));
  } catch {
    return null;
  }
}

function writeStatus(status) {
  try {
    if (status) localStorage.setItem(STATUS_KEY, JSON.stringify(status));
    else localStorage.removeItem(STATUS_KEY);
  } catch {
    // Der Status ist nur Anzeige, die Sicherung selbst hängt nicht daran.
  }
}

/** Zugriff auf den gemerkten Ordner. Nur die Datenbank des Browsers kann ihn aufbewahren. */
async function handleStore(mode, run) {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE, mode);
      const request = run(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

/** Öffnet die Ordnerauswahl und sichert sofort. Ein Abbruch wirft `AbortError`. */
export async function chooseBackupFolder() {
  const folder = await globalThis.showDirectoryPicker({ id: "sfz-sicherung", ...ACCESS });
  await withBackupLock(() => handleStore("readwrite", (store) => store.put(folder, FOLDER)));
  return writeBackupNow({ ask: true });
}

/** Wartet eine laufende Sicherung ab, sonst schaltet deren Status die Automatik wieder ein. */
export function stopAutoBackup() {
  return withBackupLock(async () => {
    await handleStore("readwrite", (store) => store.delete(FOLDER));
    writeStatus(null);
  });
}

/** Zwei Tabs sichern, wählen und beenden nacheinander, sonst könnte der ältere Stand gewinnen. */
function withBackupLock(run) {
  return navigator.locks?.request ? navigator.locks.request(STATUS_KEY, run) : run();
}

/**
 * Schreibt den aktuellen Lernstand in den gewählten Ordner. Wirft nie: Eine fehlgeschlagene
 * Sicherung darf das Lernen nicht stören, sie steht im Status. `ask` fragt nach der Erlaubnis und
 * ist nur direkt nach einem Klick möglich.
 */
export async function writeBackupNow({ ask = false } = {}) {
  if (!isAutoBackupSupported() || (!ask && !readAutoBackupStatus())) return null;
  return withBackupLock(async () => {
    const previous = readAutoBackupStatus();
    let status;
    try {
      const folder = await handleStore("readonly", (store) => store.get(FOLDER));
      if (!folder) return null;
      let access = await folder.queryPermission(ACCESS);
      if (access !== "granted" && ask) access = await folder.requestPermission(ACCESS);
      if (access === "granted") {
        const { keptAs } = await writeToFolder(folder, await createBackup());
        status = { state: "ok", at: new Date().toISOString(), keptAs };
        markExported();
      } else {
        status = { state: "permission", at: previous?.at ?? null, keptAs: null };
      }
    } catch {
      status = { state: "error", at: previous?.at ?? null, keptAs: null };
    }
    writeStatus(status);
    return status;
  });
}

/**
 * Ersetzt die Sicherung im Ordner. Enthält die vorhandene Datei etwas, das hier fehlt (anderes
 * Gerät, gelöschter Lernstand), oder ist sie unlesbar, bleibt sie als Kopie liegen.
 */
export async function writeToFolder(folder, backup) {
  const existing = await readText(folder, FILE_NAME);
  let keptAs = null;
  if (existing.trim() && !isOlderCopy(existing, backup)) {
    keptAs = await copyName(folder, existing);
    await writeText(folder, keptAs, existing);
  }
  await writeText(folder, FILE_NAME, JSON.stringify(backup, null, 2));
  return { keptAs };
}

async function readText(folder, name) {
  try {
    return await (await (await folder.getFileHandle(name)).getFile()).text();
  } catch (error) {
    if (error.name === "NotFoundError") return "";
    throw error;
  }
}

/** Der Browser tauscht die Datei erst bei close() aus. Bis dahin bleibt die alte Fassung erhalten. */
async function writeText(folder, name, text) {
  const writable = await (await folder.getFileHandle(name, { create: true })).createWritable();
  try {
    await writable.write(text);
  } catch (error) {
    await writable.abort().catch(() => {});
    throw error;
  }
  await writable.close();
}

/**
 * Name für die Kopie. Je Gerät genügt eine: Eine ältere Kopie desselben Lernstands wird ersetzt, eine
 * mit anderem Inhalt nie.
 */
async function copyName(folder, text) {
  const kept = parse(text);
  const source = String(kept?.backupSource ?? "").replace(/\W/g, "").slice(0, 8);
  for (let number = 1; ; number += 1) {
    const name = `salesforce-lernstand-alt-${source || stamp(text)}${number > 1 ? `-${number}` : ""}.json`;
    const present = await readText(folder, name);
    if (!present.trim() || present === text || (Array.isArray(kept?.activityLog) && isOlderCopy(present, kept))) return name;
  }
}

function parse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * Steckt alles aus der vorhandenen Datei auch in der neuen Sicherung? Bei der eigenen Sicherung zählen
 * nur Antworten und Prüfungsergebnisse: Vormerkungen und Häkchen kann man selbst wieder entfernen.
 */
function isOlderCopy(text, backup) {
  const old = parse(text);
  if (!Array.isArray(old?.activityLog) || !Array.isArray(old.learningProgress)) return false;
  if (!containsAll(backup.activityLog.map(withoutId), old.activityLog.map(withoutId))) return false;
  if (!containsAll(sessionIds(backup.examResults), sessionIds(old.examResults))) return false;
  return (Boolean(old.backupSource) && old.backupSource === backup.backupSource) ||
    (containsAll(backup.learningProgress ?? [], old.learningProgress) && containsAll(backup.practiceTaskState ?? [], old.practiceTaskState));
}

/** Eine nachgeholte Auswertung ersetzt ihr Ergebnis, deshalb zählt nur, welche Prüfungen enthalten sind. */
function sessionIds(results) {
  return (Array.isArray(results) ? results : []).map((entry) => entry?.sessionId ?? null);
}

/** Die laufende Nummer vergibt jede Datenbank selbst. */
function withoutId(entry) {
  const { id, ...rest } = entry ?? {};
  return rest;
}

function containsAll(entries, wanted) {
  const counts = new Map();
  for (const entry of entries) counts.set(JSON.stringify(entry), (counts.get(JSON.stringify(entry)) || 0) + 1);
  return (Array.isArray(wanted) ? wanted : []).every((entry) => {
    const left = counts.get(JSON.stringify(entry)) || 0;
    counts.set(JSON.stringify(entry), left - 1);
    return left > 0;
  });
}

function stamp(text) {
  const time = Date.parse(parse(text)?.exportedAt);
  return new Date(Number.isNaN(time) ? Date.now() : time).toISOString().slice(0, 19).replace(/[T:]/g, "-");
}

// ---------- Teilen ----------

export function isShareSupported() {
  try {
    return Boolean(navigator.canShare?.({ files: [new File(["{}"], FILE_NAME, { type: "application/json" })] }));
  } catch {
    return false;
  }
}

/** Ergebnis: "shared", "cancelled" oder "unsupported" (dann bleibt der Download). */
export async function shareBackup(file, target = navigator) {
  const data = { files: [file] };
  if (!target.canShare?.(data)) return "unsupported";
  try {
    await target.share(data);
    return "shared";
  } catch (error) {
    return error.name === "AbortError" ? "cancelled" : "unsupported";
  }
}
