// dailyQueue.js — Zusammenstellung der Tageseinheit, genutzt von Lernmodus und Startseite.

import { state, activePlan, allLearnableContent, domainWeightMap, pathCertifications } from "./state.js";
import { dueForPath } from "./learning.js";
import { itemPatterns, patternCounts } from "./questionPatterns.js";
import { isConfidentError, isOpenError } from "./sm2.js";
import { todayISO } from "./utils.js";
import * as weeklyPlan from "./weeklyPlan.js";

const MAX_VARIANTS = 2;
// Ab diesem Rückstand (in Tageseinheiten) kommt weniger Neues dazu.
const LOAD_LIMITS = { normal: 0.65, high: 1.5 };
const EXAM_STYLE_EVERY_DAYS = 3;
const EXAM_STYLE_TYPES = ["question", "readingPassage"];
const FRESH_ROUND = ["question", "vocabulary", "vocabulary", "readingPassage", "vocabulary", "definition"];
const ESTIMATED_MINUTES = { vocabulary: 1, definition: 2, readingPassage: 4, question: 3 };

const estimatedMinutes = (item) => ESTIMATED_MINUTES[item.contentType] || 1;

/** Geschätzte Dauer mehrerer Aufgaben in Minuten. */
export const minutesFor = (items) => items.reduce((total, item) => total + estimatedMinutes(item), 0);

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
  // Kombi-Pfad: Sind die Vokabeln der Phase bekannt, rücken die übrigen Inhalte nach.
  if (!fresh.some(({ contentType }) => contentType === "vocabulary") && phaseCertifications.length < certifications.length) {
    fresh = allLearnableContent().filter(({ content }) =>
      certifications.includes(content.certification) && !state.progressByContentId.has(content.id));
  }
  // Reihenfolge: Wochenthema, dann die bisher am wenigsten geübte Frageart, dann Prüfungsgewicht.
  const practised = patternCounts(allLearnableContent(), (id) => state.progressByContentId.has(id));
  const rarest = new Map(fresh.map((item) => [item, Math.min(...itemPatterns(item).map((id) => practised.get(id)))]));
  fresh.sort((a, b) => {
    const aFocused = focusDomains.includes(a.content.examDomainId);
    const bFocused = focusDomains.includes(b.content.examDomainId);
    // Vokabeln und Definitionen haben keine Frageart (Infinity); nur ihre Reihenfolge untereinander zählt.
    const byPattern = rarest.get(a) === rarest.get(b) ? 0 : rarest.get(a) - rarest.get(b);
    return Number(bFocused) - Number(aFocused) || byPattern ||
      (weights.get(b.content.examDomainId) || 0) - (weights.get(a.content.examDomainId) || 0);
  });

  const due = dueForPath(certifications);
  const freshItems = findVariants(due, allLearnableContent().filter(({ content }) =>
    certifications.includes(content.certification)), state.progressByContentId).slice(0, MAX_VARIANTS);
  const variantIds = new Set(freshItems.map((item) => item.content.id));
  const basicsLeft = fresh.some(({ contentType }) => contentType === "vocabulary" || contentType === "definition");
  const readingNext = isReadingNext(fresh);
  freshItems.push(...mixFresh(fresh.filter((item) => !variantIds.has(item.content.id)), freshLimits(basicsLeft, target, {
    load: minutesFor(due) / state.settings.dailySessionMinutesTarget,
    day: weeklyPlan.daysBetween(state.settings.startDate, todayISO()),
    readingNext,
    crowded: isCrowded(due[0], readingNext, minutesOverride ?? state.settings.dailySessionMinutesTarget)
  })));

  return selectSessionItems(due, freshItems, minutesOverride ?? state.settings.dailySessionMinutesTarget);
}

/**
 * Tagesgrenzen für neue Inhalte. `basicsLeft`: Es gibt noch neue Vokabeln oder Definitionen.
 * Ein gestauchter Plan (`weekTarget`) verlangt mehr Vokabeln pro Tag.
 * `load`: fällige Wiederholungen in Tageseinheiten. Je größer, desto weniger Neues. Eine Aufgabe im
 * Prüfungsstil kommt auch bei hohem Rückstand jeden dritten Tag (`day`), abwechselnd Lesetext und Frage.
 * Dasselbe gilt, wenn sie den dringendsten Fehler verdrängen würde (`crowded`): An den anderen Tagen geht er vor.
 */
export function freshLimits(basicsLeft, weekTarget, { load = 0, day = 0, readingNext = false, crowded = false } = {}) {
  const planned = Math.ceil((weekTarget?.newVocabTarget ?? 0) / 7);
  const high = load > LOAD_LIMITS.high;
  const examStyle = !(high || crowded) || day % EXAM_STYLE_EVERY_DAYS === 0 ? 1 : 0;
  if (load <= LOAD_LIMITS.normal) {
    return { question: examStyle * (basicsLeft ? 2 : 4), vocabulary: Math.max(5, planned), definition: 2, readingPassage: examStyle };
  }
  return {
    question: readingNext ? 0 : examStyle,
    // Auch ohne Wochenziel geht es weiter, sonst blieben nach einer Pause Vokabeln für immer offen.
    vocabulary: Math.max(high ? 1 : 2, planned),
    definition: high ? 0 : 1,
    readingPassage: readingNext ? examStyle : 0
  };
}

/** Passen der dringendste Fehler und die nächste neue Aufgabe im Prüfungsstil nicht in dieselbe Einheit? */
function isCrowded(firstDue, readingNext, minutesTarget) {
  return Boolean(firstDue && isOpenError(firstDue.progress)) &&
    estimatedMinutes(firstDue) + ESTIMATED_MINUTES[readingNext ? "readingPassage" : "question"] > minutesTarget;
}

/** Lesetexte sind an der Reihe, solange welche offen sind und nicht mehr davon bekannt sind als Fragen. */
function isReadingNext(fresh) {
  if (!fresh.some(({ contentType }) => contentType === "readingPassage")) return false;
  const known = allLearnableContent().filter(({ content }) => state.progressByContentId.has(content.id));
  const count = (type) => known.filter(({ contentType }) => contentType === type).length;
  return count("readingPassage") <= count("question");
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
 * Steht eine neue Aufgabe im Prüfungsstil an, bleibt für sie auch bei kleinem Tagesziel Platz.
 */
export function selectSessionItems(dueCandidates, freshCandidates, minutesTarget) {
  const cost = estimatedMinutes;
  const examStyle = freshCandidates.find(({ contentType }) => EXAM_STYLE_TYPES.includes(contentType));
  const dueLimit = examStyle ? minutesTarget - cost(examStyle) : minutesTarget;
  const dueBudget = freshCandidates.length > 0 ? Math.min(Math.floor(minutesTarget * 0.65), dueLimit) : minutesTarget;

  const selectedDue = [];
  const remainingDue = [];
  let minutes = 0;

  for (const item of dueCandidates) {
    const c = cost(item);
    const fitsDueBudget = minutes + c <= dueBudget || (selectedDue.length === 0 && c <= dueLimit);
    if (fitsDueBudget) {
      selectedDue.push(item);
      minutes += c;
    } else {
      remainingDue.push(item);
    }
  }

  const selectedFresh = [];
  let reserved = minutesTarget - dueLimit;
  for (const item of freshCandidates) {
    const c = cost(item);
    if (item === examStyle) reserved = 0;
    if (minutes + c + reserved <= minutesTarget) {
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
