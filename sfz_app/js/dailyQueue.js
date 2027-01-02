// dailyQueue.js — Zusammenstellung der Tageseinheit, genutzt von Lernmodus und Startseite.

import { state, activePlan, allLearnableContent, domainWeightMap, pathCertifications } from "./state.js";
import { dueForPath } from "./learning.js";
import { isConfidentError } from "./sm2.js";
import * as weeklyPlan from "./weeklyPlan.js";

const SESSION_LIMITS = { due: 10, variants: 2 };
const FRESH_ROUND = ["question", "vocabulary", "vocabulary", "readingPassage", "vocabulary", "definition"];
const ESTIMATED_MINUTES = { vocabulary: 1, definition: 2, readingPassage: 4, question: 3 };

const estimatedMinutes = (item) => ESTIMATED_MINUTES[item.contentType] || 1;

export function buildQueue(minutesOverride) {
  const path = state.settings.certificationPath;
  const certifications = pathCertifications(path);
  const weights = domainWeightMap();
  const weekNumber = weeklyPlan.getCurrentWeekNumber(state.settings.startDate);
  const target = weeklyPlan.getWeekTarget(activePlan(), weekNumber, path);
  const phaseCertifications = target ? [target.phase] : certifications;
  const focusDomains = target?.focusDomains || [];
  let fresh = allLearnableContent().filter(({ content }) =>
    phaseCertifications.includes(content.certification) && !state.progressByContentId.has(content.id));
  if (fresh.length === 0 && phaseCertifications.length < certifications.length) {
    fresh = allLearnableContent().filter(({ content }) =>
      certifications.includes(content.certification) && !state.progressByContentId.has(content.id));
  }
  fresh.sort((a, b) => {
    const aFocused = focusDomains.includes(a.content.examDomainId);
    const bFocused = focusDomains.includes(b.content.examDomainId);
    return Number(bFocused) - Number(aFocused) ||
      (weights.get(b.content.examDomainId) || 0) - (weights.get(a.content.examDomainId) || 0);
  });

  const due = dueForPath(certifications).slice(0, SESSION_LIMITS.due);
  const freshItems = findVariants(due, allLearnableContent().filter(({ content }) =>
    certifications.includes(content.certification)), state.progressByContentId).slice(0, SESSION_LIMITS.variants);
  const variantIds = new Set(freshItems.map((item) => item.content.id));
  const basicsLeft = fresh.some(({ contentType }) => contentType === "vocabulary" || contentType === "definition");
  freshItems.push(...mixFresh(fresh.filter((item) => !variantIds.has(item.content.id)), freshLimits(basicsLeft, target)));

  return selectSessionItems(due, freshItems, minutesOverride ?? state.settings.dailySessionMinutesTarget);
}

/**
 * Tagesgrenzen für neue Inhalte. `basicsLeft`: Es gibt noch neue Vokabeln oder Definitionen.
 * Ein gestauchter Plan (`weekTarget`) verlangt mehr Vokabeln pro Tag.
 */
export function freshLimits(basicsLeft, weekTarget) {
  const vocabulary = Math.max(5, Math.ceil((weekTarget?.newVocabTarget ?? 0) / 7));
  return { question: basicsLeft ? 2 : 6, vocabulary, definition: 3, readingPassage: 1 };
}

/** Mischt neue Inhalte reihum, damit kein Format das Zeitbudget allein verbraucht. */
export function mixFresh(fresh, limits) {
  const pools = new Map(Object.entries(limits).map(([type, limit]) =>
    [type, fresh.filter((item) => item.contentType === type).slice(0, limit)]));
  const mixed = [];
  while ([...pools.values()].some((pool) => pool.length > 0)) {
    for (const type of FRESH_ROUND) {
      const item = pools.get(type).shift();
      if (item) mixed.push({ ...item, introMode: type === "vocabulary" });
    }
  }
  return mixed;
}

/**
 * Balanciert fällige Wiederholungen und neue Inhalte innerhalb des Tagesbudgets (Minuten),
 * damit lange Wiederholungs-Warteschlangen neue Inhalte in Runde 1 nicht vollständig verdrängen.
 */
export function selectSessionItems(dueCandidates, freshCandidates, minutesTarget) {
  const cost = estimatedMinutes;
  const dueBudget = freshCandidates.length > 0 ? Math.floor(minutesTarget * 0.65) : minutesTarget;

  const selectedDue = [];
  const remainingDue = [];
  let minutes = 0;

  for (const item of dueCandidates) {
    const c = cost(item);
    const fitsDueBudget = minutes + c <= dueBudget || (selectedDue.length === 0 && minutes + c <= minutesTarget);
    if (fitsDueBudget && minutes + c <= minutesTarget) {
      selectedDue.push(item);
      minutes += c;
    } else {
      remainingDue.push(item);
    }
  }

  const selectedFresh = [];
  for (const item of freshCandidates) {
    const c = cost(item);
    if (minutes + c <= minutesTarget) {
      selectedFresh.push(item);
      minutes += c;
    }
  }

  for (const item of remainingDue) {
    const c = cost(item);
    if (minutes + c <= minutesTarget) {
      selectedDue.push(item);
      minutes += c;
    }
  }

  return [...selectedDue, ...selectedFresh];
}

/**
 * Wer sicher war und trotzdem falsch lag, soll nicht nur dieselbe Aufgabe auswendig lernen: Zu jedem
 * solchen Thema kommt eine noch unbekannte Aufgabe mit gleichem `topicKey` dazu. Vokabeln scheiden
 * aus, weil sie zuerst als Karte erscheinen und nichts abfragen.
 */
export function findVariants(due, pool, practicedIds) {
  const topics = new Set(due.filter(({ progress }) => isConfidentError(progress)).map(({ content }) => content.topicKey).filter(Boolean));
  return [...topics].flatMap((topic) => pool.find(({ content, contentType }) =>
    content.topicKey === topic && contentType !== "vocabulary" && !practicedIds.has(content.id)) ?? []);
}

/** Fasst eine Einheit für die Vorschau zusammen. `practicedIds` kennzeichnet Wiederholungen. */
export function describeQueue(queue, practicedIds) {
  const fresh = queue.filter((item) => !practicedIds.has(item.content.id));
  const terms = (type) => fresh.filter((item) => item.contentType === type).map((item) => item.content.term);
  return {
    total: queue.length,
    minutes: queue.reduce((sum, item) => sum + estimatedMinutes(item), 0),
    repeats: queue.length - fresh.length,
    vocabulary: terms("vocabulary"),
    definitions: terms("definition"),
    questions: fresh.filter((item) => item.contentType === "question").length,
    readings: fresh.filter((item) => item.contentType === "readingPassage").length
  };
}
