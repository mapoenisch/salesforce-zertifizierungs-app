// db.js — IndexedDB-Wrapper für Lernfortschritt (SM-2) und Aktivitätslog.
// Kein externes Framework, native IndexedDB-API, Promise-basiert.

import { belongsToTrainer } from "./learningScope.js";

const DB_NAME = "salesforce-trainer-db";
const DB_VERSION = 1;
const STORE_PROGRESS = "learningProgress";
const STORE_ACTIVITY = "activityLog";
const STORE_MIGRATIONS = "migrations";
const LEGACY_MIGRATION = "combined-trainer";
const SUBMISSION_PREFIX = "submission:";

let dbPromise = null;

/**
 * Öffnet (und erstellt bei Bedarf) die IndexedDB-Datenbank.
 * @returns {Promise<IDBDatabase>}
 */
export function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      db.createObjectStore(STORE_MIGRATIONS);

      if (!db.objectStoreNames.contains(STORE_PROGRESS)) {
        const progressStore = db.createObjectStore(STORE_PROGRESS, { keyPath: "contentId" });
        progressStore.createIndex("nextReviewDate", "nextReviewDate", { unique: false });
        progressStore.createIndex("certification", "certification", { unique: false });
        progressStore.createIndex("examDomainId", "examDomainId", { unique: false });
      }

      if (!db.objectStoreNames.contains(STORE_ACTIVITY)) {
        const activityStore = db.createObjectStore(STORE_ACTIVITY, { keyPath: "id", autoIncrement: true });
        activityStore.createIndex("ts", "ts", { unique: false });
      }
    };

    request.onsuccess = () => migrateLegacyData(request.result).then(() => resolve(request.result), reject);
    request.onerror = (event) => reject(event.target.error);
  }).catch((error) => {
    // Ein fehlgeschlagenes Promise darf einen späteren Startversuch im selben Tab nicht blockieren.
    dbPromise = null;
    throw error;
  });
  return dbPromise;
}

const WRITE_LOCK = "salesforce-trainer-db-write";

/**
 * Serialisiert schreibende Lernstandsvorgänge tabübergreifend, sofern der Browser die
 * Web Locks API anbietet. Ohne die API bleibt das bisherige Verhalten erhalten.
 */
export function withWriteLock(fn) {
  if (globalThis.navigator?.locks?.request) {
    return globalThis.navigator.locks.request(WRITE_LOCK, fn);
  }
  return Promise.resolve().then(fn);
}

function promisifyRequest(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// ---------- learningProgress ----------

/** Liest beide Speicher aus demselben konsistenten Datenbankstand. */
export async function readLearningData() {
  const db = await openDB();
  const transaction = db.transaction([STORE_PROGRESS, STORE_ACTIVITY], "readonly");
  return Promise.all([STORE_PROGRESS, STORE_ACTIVITY].map((name) =>
    promisifyRequest(transaction.objectStore(name).getAll())
  ));
}

/** Aktualisiert den Stand aus dem jeweils jüngsten Datensatz und protokolliert ihn atomar. */
export async function updateLearningData(updates, submissionId) {
  if (!updates.length) return;
  await withWriteLock(() => updateLearningDataUnlocked(updates, submissionId));
}

async function updateLearningDataUnlocked(updates, submissionId) {
  const db = await openDB();
  const stores = [STORE_PROGRESS, STORE_ACTIVITY];
  if (submissionId) stores.push(STORE_MIGRATIONS);
  const transaction = db.transaction(stores, "readwrite");
  const committed = commitTransaction(transaction);
  const progress = transaction.objectStore(STORE_PROGRESS);
  const activity = transaction.objectStore(STORE_ACTIVITY);
  let cause;
  let index = 0;

  function applyNext() {
    const update = updates[index++];
    if (!update) return;
    const request = progress.get(update.contentId);
    request.onsuccess = () => {
      try {
        const change = update.apply(request.result);
        if (change?.delete) {
          progress.delete(update.contentId);
        } else if (change?.progress) {
          progress.put(change.progress);
        }
        if (change?.activity) activity.add(change.activity);
        applyNext();
      } catch (error) {
        cause = error;
        transaction.abort();
      }
    };
  }

  if (submissionId) {
    // Eine Unterbrechung zwischen Datenbank-Commit und Entwurfsbereinigung darf keine Antwort doppelt zählen.
    const receipts = transaction.objectStore(STORE_MIGRATIONS);
    const key = SUBMISSION_PREFIX + submissionId;
    const receipt = receipts.get(key);
    receipt.onsuccess = () => {
      if (receipt.result) return;
      receipts.put(true, key);
      applyNext();
    };
  } else {
    applyNext();
  }
  await committed.catch((error) => { throw cause || error; });
}

function commitTransaction(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = resolve;
    transaction.onabort = () => reject(transaction.error || new Error("Speichervorgang abgebrochen."));
  });
}

async function readLegacyData() {
  const legacy = await new Promise((resolve, reject) => {
    const request = indexedDB.open("sfz-app-db");
    // Eine neue Datenbank an dieser Adresse enthält keinen alten Lernstand.
    request.onupgradeneeded = () => request.transaction.abort();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      if (request.error?.name === "AbortError") resolve(null);
      else reject(request.error);
    };
  });
  if (!legacy) return [[], []];
  try {
    const transaction = legacy.transaction([STORE_PROGRESS, STORE_ACTIVITY], "readonly");
    const records = await Promise.all([STORE_PROGRESS, STORE_ACTIVITY].map((name) =>
      promisifyRequest(transaction.objectStore(name).getAll())
    ));
    return records.map((entries) => entries.filter(belongsToTrainer));
  } finally {
    legacy.close();
  }
}

async function migrateLegacyData(db) {
  const check = db.transaction(STORE_MIGRATIONS).objectStore(STORE_MIGRATIONS);
  if (await promisifyRequest(check.get(LEGACY_MIGRATION))) return;

  const [progress, activity] = await readLegacyData();
  const transaction = db.transaction([STORE_MIGRATIONS, STORE_PROGRESS, STORE_ACTIVITY], "readwrite");
  const committed = commitTransaction(transaction);
  const markers = transaction.objectStore(STORE_MIGRATIONS);
  const marker = markers.get(LEGACY_MIGRATION);
  // Die Markierung wird mit den Daten geschrieben. Parallel geöffnete Tabs übernehmen sie nur einmal.
  marker.onsuccess = () => {
    if (marker.result) return;
    const progressStore = transaction.objectStore(STORE_PROGRESS);
    const activityStore = transaction.objectStore(STORE_ACTIVITY);
    progress.forEach((record) => progressStore.put(record));
    activity.forEach(({ id, ...record }) => activityStore.add(record));
    markers.put(true, LEGACY_MIGRATION);
  };
  await committed;
}

/**
 * Ersetzt beide Lernstand-Speicher gemeinsam.
 * `afterCommit` läuft innerhalb derselben tabübergreifenden Schreibsperre, damit
 * das Aufräumen von Entwürfen nicht zwischen zwei Lernstandsvorgänge rutscht.
 */
export async function replaceLearningData(progress, activity, afterCommit) {
  return withWriteLock(async () => {
    await replaceLearningDataUnlocked(progress, activity);
    return afterCommit?.();
  });
}

async function replaceLearningDataUnlocked(progress, activity) {
  const db = await openDB();
  const transaction = db.transaction([STORE_PROGRESS, STORE_ACTIVITY, STORE_MIGRATIONS], "readwrite");
  const committed = commitTransaction(transaction);
  const progressStore = transaction.objectStore(STORE_PROGRESS);
  const activityStore = transaction.objectStore(STORE_ACTIVITY);
  try {
    progressStore.clear();
    activityStore.clear();
    transaction.objectStore(STORE_MIGRATIONS).delete(IDBKeyRange.bound(SUBMISSION_PREFIX, SUBMISSION_PREFIX + "\uffff"));
    progress.forEach((record) => progressStore.put(record));
    activity.forEach(({ id, ...record }) => activityStore.add(record));
  } catch (error) {
    transaction.abort();
    await committed.catch(() => {});
    throw error;
  }
  await committed;
}
