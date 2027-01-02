import { state, allLearnableContent, refreshLearningData } from "./state.js";
import { updateLearningData } from "./db.js";
import { itemPatterns, patternsIn } from "./questionPatterns.js";
import { computeNextProgress, emptyProgress, introProgress, isConfidentError, prioritizeDue } from "./sm2.js";
import { addCalendarDays, isOlderVersion, todayISO } from "./utils.js";

/** Dieselbe Aufgabenmenge für Einheiten und Anzeigen, einschließlich früherer Markierungen ohne Datum. */
export function dueItems(items, progressById, today) {
  const due = [];
  for (const item of items) {
    const progress = progressById.get(item.content.id);
    if (!progress) continue;
    if (progress.nextReviewDate ? progress.nextReviewDate <= today : progress.flag === "later") {
      due.push({ ...item, progress });
    }
  }
  return prioritizeDue(due, today);
}

export function dueForPath(certifications, today = todayISO()) {
  const items = allLearnableContent().filter(({ content }) => certifications.includes(content.certification));
  return dueItems(items, state.progressByContentId, today);
}

/**
 * Speichert Antworten als gemeinsamen Fortschritts- und Aktivitätsstand.
 *
 * Partielle Reading-Versuche (nicht alle Teilfragen einer Passage beantwortet) werden nur
 * als Aktivität protokolliert. Sie erzeugen bewusst keinen SM-2-Fortschritt und können
 * dadurch weder als „gefestigt“ gelten noch ein vollständiges Reading-Ziel erfüllen.
 */
export async function saveAnswers(answers, submissionId) {
  const now = new Date();
  // Mit der Inhaltsversion lässt sich später erkennen, ob eine Antwort vor einer Korrektur entstand.
  const contentVersion = state.content?.manifest?.contentVersion ?? null;
  await updateLearningData(answers.map(({ item, result, mode, partial }) => {
    const isPartial = Boolean(partial || result.partial);
    return {
      contentId: item.content.id,
      apply(existing) {
        if (isPartial) {
          const base = existing || emptyProgress(item.content, item.contentType);
          return {
            progress: null,
            activity: {
              contentId: base.contentId,
              contentType: base.contentType,
              certification: base.certification,
              examDomainId: base.examDomainId,
              ts: now.toISOString(),
              mode,
              isNew: !existing,
              isIntro: false,
              correct: result.correct,
              confidence: result.confidence ?? null,
              responseTimeMs: result.responseTimeMs ?? null,
              partial: true,
              answeredSubquestions: result.answeredSubquestions ?? null,
              totalSubquestions: result.totalSubquestions ?? null,
              languageSlip: Boolean(!result.correct && result.languageSlip),
              contentVersion
            }
          };
        }
        if (item.introMode && existing) return null;
        const base = existing || emptyProgress(item.content, item.contentType);
        const progress = item.introMode
          ? introProgress(item.content, item.contentType, now)
          : { ...base, ...computeNextProgress(base, result, now) };
        const { contentId, contentType, certification, examDomainId } = progress;
        return {
          progress,
          activity: {
            contentId, contentType, certification, examDomainId,
            ts: now.toISOString(),
            mode,
            isNew: !existing || (!existing.lastResult && existing.flag === "later" && existing.intervalDays === 0),
            isIntro: Boolean(item.introMode),
            correct: progress.lastResult == null ? null : result.correct,
            confidence: progress.confidence,
            responseTimeMs: progress.responseTimeMs,
            languageSlip: Boolean(progress.languageSlip),
            contentVersion
          }
        };
      }
    };
  }), submissionId);
  await refreshLearningData();
}

/**
 * Reine Abbildung einer Vormerkung. `fallback` ist der leere Fortschritt des Inhalts.
 * Die vorherige Terminlage wird mitgespeichert, damit das Entfernen den Ausgangszustand
 * wiederherstellen kann (insbesondere bei zuvor unbekannten Inhalten).
 */
export function applyReviewMark(existing, fallback, tomorrow) {
  if (existing?.flag === "later") return null;
  const base = existing || fallback;
  const date = existing?.nextReviewDate;
  return {
    progress: {
      ...base,
      flag: "later",
      nextReviewDate: date && date < tomorrow ? date : tomorrow,
      reviewMarkPrev: existing
        ? { existed: true, flag: existing.flag ?? null, nextReviewDate: existing.nextReviewDate ?? null }
        : { existed: false }
    }
  };
}

/** Entfernt eine Vormerkung und stellt den vorherigen Zustand wieder her. */
export function applyReviewUnmark(existing) {
  if (!existing || existing.flag !== "later") return null;
  const prev = existing.reviewMarkPrev;
  if (prev?.existed === false) return { delete: true };
  const { reviewMarkPrev, ...rest } = existing;
  return {
    progress: {
      ...rest,
      flag: prev ? prev.flag ?? null : null,
      nextReviewDate: prev ? prev.nextReviewDate ?? null : rest.nextReviewDate
    }
  };
}

export async function markForReview(item, now = new Date()) {
  return markManyForReview([item], now);
}

export async function markManyForReview(items, now = new Date()) {
  if (!items.length) return;
  const tomorrow = todayISO(addCalendarDays(now, 1));
  await updateLearningData(items.map((item) => ({
    contentId: item.content.id,
    apply(existing) {
      return applyReviewMark(existing, emptyProgress(item.content, item.contentType), tomorrow);
    }
  })));
  await refreshLearningData();
}

export async function unmarkForReview(item) {
  await updateLearningData([{
    contentId: item.content.id,
    apply: (existing) => applyReviewUnmark(existing)
  }]);
  await refreshLearningData();
}

export function computeWeakDomains(activity, domains, { minAnswers = 3, threshold = 80 } = {}) {
  const byDomain = new Map();
  for (const a of activity) {
    if (!a.examDomainId || typeof a.correct !== "boolean") continue;
    if (!byDomain.has(a.examDomainId)) byDomain.set(a.examDomainId, { correct: 0, total: 0 });
    const entry = byDomain.get(a.examDomainId);
    entry.total += 1;
    if (a.correct) entry.correct += 1;
  }
  const practiced = [...byDomain.entries()]
    .filter(([, v]) => v.total >= minAnswers)
    .map(([id, v]) => ({
      id,
      name: domains.get(id)?.name || id,
      accuracy: Math.round((v.correct / v.total) * 100),
      total: v.total
    }));
  const weak = practiced
    .filter((d) => d.accuracy < threshold)
    .sort((a, b) => a.accuracy - b.accuracy);
  return { weak, practiced };
}

const isOutdated = (id, version, keyChanges) => keyChanges.has(id) && isOlderVersion(version, keyChanges.get(id));

/** Inhalts-ID → Version, in der die Lösung geändert wurde. */
export const keyChangesOf = (items) =>
  new Map(items.filter(({ content }) => content.keyChangedIn).map(({ content }) => [content.id, content.keyChangedIn]));

/** „Gefestigt“ gilt nur für die aktuelle Lösung (`keyChanges`), „bearbeitet“ zählt jede Antwort. */
export function summarizeActivity(activity, progressById, keyChanges = new Map()) {
  const answered = new Set();
  const correctDays = new Map();
  const ordered = activity.filter((event) => typeof event.correct === "boolean")
    .sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));

  for (const { contentId, contentVersion, correct, ts, confidence, partial } of ordered) {
    answered.add(contentId);
    if (isOutdated(contentId, contentVersion, keyChanges)) continue;
    // Partielle Passagen und „geratene“ Treffer sind kein Beleg für gefestigtes Wissen.
    if (partial || !correct || confidence === 1) {
      if (!correct) correctDays.delete(contentId);
      continue;
    }
    const date = new Date(ts);
    if (!Number.isFinite(date.getTime())) continue;
    if (!correctDays.has(contentId)) correctDays.set(contentId, new Set());
    correctDays.get(contentId).add(todayISO(date));
  }

  for (const [id, progress] of progressById) {
    if (progress.lastResult) answered.add(id);
    if (progress.lastResult === "incorrect") correctDays.delete(id);
  }
  const consolidated = new Set([...correctDays].filter(([, days]) => days.size >= 2).map(([id]) => id));
  return { answered, consolidated };
}

const byTime = (a, b) => Date.parse(a.ts) - Date.parse(b.ts);

/** Bereits beantwortete Inhalte, deren Lösung danach korrigiert wurde. Erst eine neue, vollständige Antwort hebt den Hinweis auf. */
export function changedSinceAnswer(items, activity) {
  const latest = new Map();
  for (const event of activity.filter(({ correct }) => typeof correct === "boolean").sort(byTime)) {
    if (!event.partial || !latest.has(event.contentId)) latest.set(event.contentId, event);
  }
  return items.filter(({ content }) => content.keyChangedIn && latest.has(content.id) &&
    isOlderVersion(latest.get(content.id).contentVersion, content.keyChangedIn));
}

/**
 * Leistung je Prüfungsthema: Es zählt der erste Versuch jeder Aufgabe, denn Wiederholungen derselben
 * Aufgabe messen auch das Gedächtnis. Antworten auf eine später korrigierte Lösung (`keyChanges`:
 * Inhalts-ID → Version) bleiben außen vor. Einzelne Teilfragen einer Lesepassage zählen nur bei den
 * Fehlern und unsicheren Treffern, nicht als Versuch der ganzen Aufgabe.
 */
export function computePerformance(activity, domains, keyChanges = new Map()) {
  const byDomain = new Map();
  const seen = new Set();
  const answers = activity.filter(({ contentId, contentVersion, correct, examDomainId }) => examDomainId &&
    typeof correct === "boolean" && !isOutdated(contentId, contentVersion, keyChanges));
  for (const event of answers.sort(byTime)) {
    const { contentId, examDomainId: id } = event;
    if (!byDomain.has(id)) {
      byDomain.set(id, {
        id, name: domains.get(id)?.name || id, tasks: 0, firstCorrect: 0, unsureHits: 0,
        errors: { confident: 0, language: 0, other: 0 }, lastReview: null
      });
    }
    const domain = byDomain.get(id);
    if (event.partial) {
      // Die Aufgabe als Ganzes ist damit noch nicht beantwortet.
    } else if (seen.has(contentId)) {
      domain.lastReview = event.ts;
    } else {
      seen.add(contentId);
      domain.tasks += 1;
      if (event.correct) domain.firstCorrect += 1;
    }
    if (event.correct && event.confidence != null && event.confidence <= 2) domain.unsureHits += 1;
    if (!event.correct) domain.errors[event.languageSlip ? "language" : isConfidentError(event) ? "confident" : "other"] += 1;
  }
  return [...byDomain.values()];
}

/**
 * Leistung je Frageart. `rated`, `firstCorrect` und `languageSlips` gelten nur für Aufgaben mit genau
 * einer Frage: Bei Lesetexten mit mehreren Fragen ist nur das Gesamtergebnis gespeichert.
 */
export function computePatternStats(activity, items, keyChanges = new Map()) {
  const patternsById = new Map(items.map((item) => [item.content.id, itemPatterns(item)]));
  const stats = new Map(patternsIn(items).map(({ id }) => [id, { id, practised: 0, rated: 0, firstCorrect: 0, languageSlips: 0 }]));
  const seen = new Set();
  const answers = activity.filter(({ contentId, contentVersion, correct, partial }) => patternsById.has(contentId) &&
    typeof correct === "boolean" && !partial && !isOutdated(contentId, contentVersion, keyChanges));
  for (const { contentId, correct, languageSlip } of answers.sort(byTime)) {
    const patterns = patternsById.get(contentId);
    const single = patterns.length === 1 ? stats.get(patterns[0]) : null;
    if (single && !correct && languageSlip) single.languageSlips += 1;
    if (seen.has(contentId)) continue;
    seen.add(contentId);
    for (const id of new Set(patterns)) stats.get(id).practised += 1;
    if (!single) continue;
    single.rated += 1;
    if (correct) single.firstCorrect += 1;
  }
  return [...stats.values()];
}

/**
 * Inhalte, die schon einmal dran waren. Teilweise beantwortete Lesetexte haben keinen Lernstand, nur eine
 * Aktivität. In Prüfungen offen gelassene Fragen stehen nur im Prüfungsergebnis (`openIds`, ab v2.2).
 */
export function knownContentIds(activity, progressById, examResults = []) {
  const openIds = examResults.flatMap((result) => Array.isArray(result.openIds) ? result.openIds : []);
  return new Set([...progressById.keys(), ...activity.map(({ contentId }) => contentId), ...openIds]);
}
