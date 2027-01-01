// JSON-Sicherung für Lernfortschritt, Aktivitätsprotokoll und Einstellungen.

import { readLearningData, replaceLearningData } from "./db.js";
import { belongsToTrainer, isPausedPath, supportedPath } from "./learningScope.js";
import { state, allLearnableContent, saveSettings, refreshLearningData } from "./state.js";
import { isCalendarDate, todayISO } from "./utils.js";
import { clearExamResults, importExamResults, isExamResult, readExamResults } from "./examResults.js";
import { examDateError } from "./weeklyPlan.js";
import { clearSessionDrafts, newSessionId } from "./sessionDrafts.js";
import { markExported } from "./backupReminder.js";
import {
  clearPracticeTaskState,
  importPracticeTaskState,
  readDonePracticeTaskIds
} from "./practiceTasks.js";

const EXPORT_VERSION = 1;
const TRAINER = "salesforce";
const SOURCE_KEY = "sfz-backup-source";
const LEGACY_CERTIFICATIONS = ["hubspot-sales-software", "hubspot-inbound-sales", "hubspot-frictionless-sales"];

/** Inhalt einer Sicherung. Entwürfe laufender Prüfungen und Einheiten gehören nicht dazu. */
export function buildBackup({ progress, activity, settings, practiceTaskIds, examResults, backupSource }) {
  return {
    exportVersion: EXPORT_VERSION,
    trainer: TRAINER,
    exportedAt: new Date().toISOString(),
    backupSource,
    settings,
    practiceTaskState: [...practiceTaskIds],
    examResults,
    learningProgress: progress,
    activityLog: activity
  };
}

/** Zufällige Kennung dieses Lernstands. Sie wechselt, wenn der Lernstand gelöscht oder ersetzt wird. */
function backupSource() {
  try {
    const source = localStorage.getItem(SOURCE_KEY) || newSessionId();
    localStorage.setItem(SOURCE_KEY, source);
    return source;
  } catch {
    return undefined;
  }
}

function forgetBackupSource() {
  try {
    localStorage.removeItem(SOURCE_KEY);
  } catch {
    // Ohne localStorage gibt es keine Kennung.
  }
}

export async function createBackup() {
  const [progress, activity] = await readLearningData();
  return buildBackup({
    progress, activity, settings: state.settings, practiceTaskIds: readDonePracticeTaskIds(),
    examResults: readExamResults(), backupSource: backupSource()
  });
}

export async function createBackupFile() {
  return new File([JSON.stringify(await createBackup(), null, 2)], `${TRAINER}-lernstand-${todayISO()}.json`, { type: "application/json" });
}

export async function exportData() {
  downloadBackup(await createBackupFile());
}

export function downloadBackup(file) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
  markExported();
}

export async function readBackup(file) {
  const text = await file.text();
  let payload;
  try {
    payload = JSON.parse(text);
  } catch {
    throw new Error("Die Datei ist kein gültiges JSON.");
  }
  return validateBackup(payload, allLearnableContent());
}

export function validateBackup(payload, items) {
  if (!payload || !Array.isArray(payload.learningProgress) ||
      (payload.activityLog != null && !Array.isArray(payload.activityLog))) {
    throw new Error("Die Datei hat nicht das erwartete Format eines Lernstand-Exports.");
  }
  if (payload.trainer != null && payload.trainer !== TRAINER) {
    throw new Error("Die Sicherung stammt aus einer anderen Zertifizierungs-App.");
  }
  if (payload.exportVersion !== EXPORT_VERSION) {
    throw new Error("Diese Version der Lernstandsicherung wird nicht unterstützt.");
  }

  const catalog = new Map(items.map((item) => [item.content.id, item]));
  const progressResult = validateRecords(payload.learningProgress, catalog, false, payload.trainer == null);
  const activityResult = validateRecords(payload.activityLog || [], catalog, true, payload.trainer == null);
  const { progress, skipped: skippedProgress } = progressResult;
  const { activity, skipped: skippedActivity } = activityResult;
  const skipped = { progress: skippedProgress, activity: skippedActivity };
  const practiceTaskState = validatePracticeTaskState(payload.practiceTaskState);
  const exams = validateExamResults(payload.examResults);

  if (!progress.length && !activity.length) {
    if (payload.trainer === TRAINER) {
      const settings = validateSettings(payload.settings, false);
      if (skipped.progress || skipped.activity) {
        // Ohne einen einzigen passenden Eintrag darf die Sicherung den vorhandenen Lernstand nicht leeren.
        return { progress, activity, settings, settingsOnly: true, skipped, practiceTaskState, ...exams };
      }
      if (Object.keys(settings).length) {
        return { progress, activity, settings, settingsOnly: true, skipped, practiceTaskState, ...exams };
      }
    }
    throw new Error("Die Sicherung enthält keinen Salesforce-Lernstand. Dein vorhandener Lernstand bleibt erhalten.");
  }
  return {
    progress,
    activity,
    settings: validateSettings(payload.settings, payload.trainer == null),
    skipped,
    practiceTaskState,
    ...exams
  };
}

function validatePracticeTaskState(state) {
  if (state == null) return [];
  if (!Array.isArray(state) || state.some((id) => typeof id !== "string")) {
    throw new Error("Der Praxisaufgaben-Status in der Sicherung ist ungültig.");
  }
  return state;
}

/** Sicherungen bis v2.0 kennen das Feld nicht: Dann fehlt es auch im Ergebnis. */
function validateExamResults(examResults) {
  if (examResults == null) return {};
  if (!Array.isArray(examResults) || !examResults.every(isExamResult)) {
    throw new Error("Die Prüfungsergebnisse in der Sicherung sind ungültig.");
  }
  return { examResults };
}

/**
 * Filtert Datensätze, deren Inhalt im aktuellen Katalog fehlt (z. B. nach einer
 * Inhaltsbereinigung) und meldet sie als übersprungen, statt den ganzen Import zu blockieren.
 */
function validateRecords(records, catalog, activity, legacy) {
  const ids = new Set();
  const kept = [];
  let skipped = 0;
  records.forEach((record, index) => {
    if (legacy && LEGACY_CERTIFICATIONS.includes(record?.certification)) return;

    const item = catalog.get(record?.contentId);
    const id = activity ? record?.id : record?.contentId;
    const section = activity ? "Aktivitätsprotokoll" : "Fortschritt";
    // Bekannter Inhalt mit unmöglicher Zertifizierung: Die Datei ist beschädigt, nicht nur älter.
    if (item && !belongsToTrainer(record)) {
      throw new Error(`${section}, Eintrag ${index + 1}: Aufgaben-ID oder Datensatz ist ungültig.`);
    }
    if (!item || item.contentType !== record.contentType) {
      skipped += 1;
      return;
    }
    if (ids.has(id) || !validMeasurements(record) ||
        (activity ? !validActivity(record) : !validProgress(record))) {
      throw new Error(`${section}, Eintrag ${index + 1}: Aufgaben-ID oder Datensatz ist ungültig.`);
    }
    ids.add(id);
    // Thema und Sprachniveau gehören zum Inhalt und können sich mit einer Überarbeitung ändern.
    const { certification, examDomainId, cefr } = item.content;
    kept.push({ ...record, certification, examDomainId, ...(record.cefr != null && { cefr }) });
  });
  return { progress: kept, activity: kept, skipped };
}

function validMeasurements(record) {
  return (record.confidence == null || (Number.isInteger(record.confidence) &&
    record.confidence >= 1 && record.confidence <= 5)) &&
    (record.responseTimeMs == null || (Number.isFinite(record.responseTimeMs) && record.responseTimeMs >= 0));
}

function validActivity(record) {
  return Number.isSafeInteger(record.id) && record.id > 0 &&
    typeof record.ts === "string" && Number.isFinite(Date.parse(record.ts)) &&
    typeof record.isNew === "boolean" &&
    (record.isIntro === true ? record.correct == null : typeof record.correct === "boolean") &&
    (record.isIntro == null || typeof record.isIntro === "boolean");
}

function validProgress(record) {
  return (record.cefr == null || ["B1", "B2"].includes(record.cefr)) &&
    Number.isSafeInteger(record.repetitions) && record.repetitions >= 0 &&
    Number.isSafeInteger(record.intervalDays) && record.intervalDays >= 0 &&
    Number.isFinite(record.easeFactor) && record.easeFactor >= 1.3 &&
    (record.nextReviewDate == null || isCalendarDate(record.nextReviewDate)) &&
    (record.lastResult == null || ["correct", "incorrect"].includes(record.lastResult)) &&
    (record.flag == null || ["intro", "later", "relearn"].includes(record.flag));
}

function validateSettings(settings, legacy) {
  if (settings == null) return {};
  if (typeof settings !== "object" || Array.isArray(settings)) throw new Error("Die Einstellungen sind ungültig.");

  const path = supportedPath(settings.certificationPath);
  const { theme, startDate, examDate, dailySessionMinutesTarget: minutes } = settings;
  const legacyPath = legacy && [...LEGACY_CERTIFICATIONS, "hubspot-all"].includes(settings.certificationPath);
  if ((settings.certificationPath != null && !path && !legacyPath && !isPausedPath(settings.certificationPath)) ||
      (theme != null && !["dark", "light"].includes(theme)) ||
      (startDate != null && !isCalendarDate(startDate)) ||
      (examDate != null && examDateError(examDate, startDate ?? "")) ||
      (minutes != null && (!Number.isInteger(minutes) || minutes < 5 || minutes > 120))) {
    throw new Error("Ein oder mehrere Werte in den Einstellungen sind ungültig.");
  }
  return {
    ...(path && { certificationPath: path }),
    ...(theme != null && { theme }),
    ...(startDate != null && { startDate }),
    ...(examDate !== undefined && { examDate }),
    ...(minutes != null && { dailySessionMinutesTarget: minutes })
  };
}

/** Aufruf erst nach der angezeigten Vorschau und Bestätigung. */
export async function restoreBackup({ progress, activity, settings, settingsOnly, practiceTaskState = [], examResults = [] }) {
  let draftsCleared = true;
  if (!settingsOnly) {
    const afterCommit = await replaceLearningData(progress, activity, () => {
      const cleared = clearSessionDrafts();
      importPracticeTaskState(practiceTaskState);
      forgetBackupSource();
      return { draftsCleared: cleared };
    });
    draftsCleared = afterCommit.draftsCleared;
    await refreshLearningData();
  } else if (practiceTaskState.length) {
    // Der vorhandene Lernstand bleibt, deshalb kommen die Häkchen nur hinzu.
    importPracticeTaskState([...readDonePracticeTaskIds(), ...practiceTaskState]);
  }
  const resultsSaved = !examResults.length || importExamResults(examResults);
  return { settingsSaved: restoreSettings(settings), draftsCleared, resultsSaved };
}

export async function resetAllProgress() {
  const afterCommit = await replaceLearningData([], [], () => {
    const cleared = clearSessionDrafts();
    clearPracticeTaskState();
    const resultsCleared = clearExamResults();
    forgetBackupSource();
    return { draftsCleared: cleared, resultsCleared };
  });
  await refreshLearningData();
  return { settingsSaved: restoreSettings({ startDate: todayISO() }), ...afterCommit };
}

function restoreSettings(settings) {
  if (!Object.keys(settings).length) return true;
  try {
    saveSettings(settings);
    return true;
  } catch {
    // Die beiden Lernstandspeicher sind bereits gemeinsam geschrieben.
    return false;
  }
}
