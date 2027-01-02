// weeklyPlan.js — Soll-Ist-Vergleich gegen den Lernplan (12 Wochen oder bis zum Prüfungstermin).

import { addCalendarDays, formatDateDE, isCalendarDate, todayISO } from "./utils.js";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export const GOAL_METRICS = [
  ["Neue Vokabeln", "newVocab", "newVocabTarget"],
  ["Wiederholungen", "reviews", "reviewsTarget"],
  ["Reading-Übungen", "readingExercises", "readingExercisesTarget"]
];

function calendarDay(date) {
  return Date.parse(todayISO(date) + "T00:00:00Z") / MS_PER_DAY;
}

const PLAN_WEEKS = 12;

/** Geschätzte Minuten je Einheit des Wochenplans. */
const MINUTES_PER_GOAL = { newVocabTarget: 1, reviewsTarget: 2, readingExercisesTarget: 4 };
/** Richtwerte aus einer Simulation der Tageseinheit (docs/umbauplan-2027-01-v2.2.md, Teilauftrag 4). */
const NEED_MINUTES = { dailyReview: 15, vocabulary: 7, patternTask: 6 };
/** Ab so vielen offenen Tageseinheiten an Wiederholungen gilt der Rückstand als groß. */
const BACKLOG_DAYS = 3;

/**
 * Passt den Plan eines Lernpfads an den Prüfungstermin an. Ohne Termin oder ab zwölf vollen Wochen
 * bleibt er unverändert. Sonst rücken Planwochen zusammen: Neue Vokabeln werden addiert,
 * Lesetexte und Wiederholungen behalten ungefähr ihre Last pro Woche.
 */
export function fitPlan(weeklyPlan, path, startDate, examDate) {
  const weeks = weeklyPlan.filter((week) => week.certification === path);
  if (!examDate) return weeks;
  const planWeeks = Math.max(1, Math.floor(daysBetween(startDate, examDate) / 7));
  if (planWeeks >= PLAN_WEEKS) return weeks;
  return Array.from({ length: planWeeks }, (_, index) => mergeWeeks(index + 1,
    weeks.filter(({ week }) => Math.floor((week - 1) * planWeeks / PLAN_WEEKS) === index), planWeeks));
}

function mergeWeeks(week, group, planWeeks) {
  const sum = (key) => group.reduce((total, entry) => total + entry[key], 0);
  const focusDomains = [...new Set(group.flatMap((entry) => entry.focusDomains ?? []))];
  const goal = group.findLast((entry) => entry.goal)?.goal;
  const milestone = group.findLast((entry) => entry.milestone)?.milestone ?? null;
  return {
    week,
    certification: group[0].certification,
    phase: group.some(({ phase }) => phase === "foundations") ? "foundations" : group[0].phase,
    focus: [...new Set(group.map(({ focus }) => focus))].join(" + "),
    newVocabTarget: sum("newVocabTarget"),
    reviewsTarget: Math.round(sum("reviewsTarget") * planWeeks / PLAN_WEEKS),
    // Pro Tag kommt höchstens ein Lesetext. Weniger Wochen bedeuten deshalb weniger Lesetexte.
    readingExercisesTarget: Math.round(sum("readingExercisesTarget") * planWeeks / PLAN_WEEKS),
    milestone: milestone && milestone.replace(/^Monat \d/, `Abschnitt ${getMonthForWeek(week, planWeeks)}`),
    ...(goal && { goal }),
    ...(focusDomains.length && { focusDomains })
  };
}

/** Anzahl der Planwochen eines Lernpfads. */
export function planLength(weeklyPlan, path) {
  return Math.max(0, ...weeklyPlan.filter((week) => week.certification === path).map(({ week }) => week));
}

/** Kalendertage von einem JJJJ-MM-TT-Datum bis zum anderen. */
export function daysBetween(fromISO, toISO) {
  return (Date.parse(toISO + "T00:00:00Z") - Date.parse(fromISO + "T00:00:00Z")) / MS_PER_DAY;
}

/** Meldung zu einem unbrauchbaren Prüfungstermin, sonst null. */
export function examDateError(examDate, startDate) {
  if (!isCalendarDate(examDate)) return "Ungültiges Datum. Mit „Termin entfernen“ löschst du den Termin.";
  return examDate < startDate ? "Der Prüfungstermin liegt vor dem Startdatum." : null;
}

/** Resttage und Text zum Prüfungstermin oder null ohne Termin. */
export function examCountdown(examDate, today = new Date()) {
  if (!examDate) return null;
  const days = daysBetween(todayISO(today), examDate);
  if (days === 0) return { days, text: "Heute ist deine Prüfung" };
  if (days < 0) return { days, text: `Dein Prüfungstermin war am ${formatDateDE(examDate)}` };
  return { days, text: `noch ${days} ${days === 1 ? "Tag" : "Tage"} bis zur Prüfung` };
}

/**
 * Minuten pro Tag bis zur Prüfung, auf fünf aufgerundet. Alle Vokabeln und jede Frageart sollen
 * drankommen, nicht alle Fragen. Die Minuten je Aufgabe enthalten ihre späteren Wiederholungen.
 * Ab dem Prüfungstag null.
 */
export function dailyMinutesNeeded({ examDate, openVocabulary, openPatternTasks, dueMinutes, today = new Date() }) {
  const countdown = examCountdown(examDate, today);
  if (!countdown || countdown.days <= 0) return null;
  const openMinutes = openVocabulary * NEED_MINUTES.vocabulary + openPatternTasks * NEED_MINUTES.patternTask + dueMinutes;
  return Math.ceil((NEED_MINUTES.dailyReview + openMinutes / countdown.days) / 5) * 5;
}

/** Ergänzt „Im Plan“ um einen großen Rückstand bei fälligen Wiederholungen. */
export function withBacklog(planStatus, dueMinutes, dailyMinutes) {
  const days = dueMinutes / dailyMinutes;
  if (planStatus.status !== "on-track" || days <= BACKLOG_DAYS) return planStatus;
  return {
    status: "backlog",
    label: `Plan-Status: Im Plan, aber Wiederholungen für ${Math.round(days)} Tage offen`,
    daysBehind: 0
  };
}

/** Zeitbedarf eines Lernpfads in Minuten, getrennt nach Lernplan und Praxisaufgaben. */
export function estimatePathMinutes(weeklyPlan, practiceTasks, path, certifications) {
  const plan = weeklyPlan.filter((week) => week.certification === path).reduce((total, week) => total +
    Object.entries(MINUTES_PER_GOAL).reduce((sum, [goal, minutes]) => sum + week[goal] * minutes, 0), 0);
  const practice = practiceTasks.filter((task) => certifications.includes(task.certification))
    .reduce((total, task) => total + task.estimatedMinutes, 0);
  return { plan, practice };
}

/** Aktuelle Lernwoche, auch nach dem Ende des Soll-Plans. */
export function getCurrentWeekNumber(startDateISO, today = new Date()) {
  const start = new Date(startDateISO + "T00:00:00");
  const diffDays = calendarDay(today) - calendarDay(start);
  return Math.max(1, Math.floor(diffDays / 7) + 1);
}

/**
 * Liefert den Wochen-Sollwert-Datensatz für eine Wochennummer im gewählten Lernpfad.
 * `certification` ist hier die Lernpfad-ID (settings.certificationPath): "foundations" | "administrator" | "administrator-full".
 * Jeder Wochendatensatz trägt zusätzlich ein "phase"-Feld ("foundations" | "administrator"), das angibt,
 * aus welchem Content-Pool in dieser Woche neue Inhalte gezogen werden sollen (relevant v.a. für administrator-full).
 */
export function getWeekTarget(weeklyPlan, weekNumber, certification) {
  return weeklyPlan.find((w) => w.week === weekNumber && w.certification === certification) || null;
}

/** Exportiert, da auch der Wochenrückblick (getWeekWeakDomains) den Datumsbereich einer Woche braucht. */
export function weekDateRange(startDateISO, weekNumber) {
  const start = new Date(startDateISO + "T00:00:00");
  const weekStart = addCalendarDays(start, (weekNumber - 1) * 7);
  const weekEnd = addCalendarDays(weekStart, 7);
  return { weekStart, weekEnd };
}

/**
 * Berechnet die Wochen-Ist-Werte aus dem Aktivitätslog, gefiltert auf den aktiven Lernpfad
 * (Aktivität aus einem zuvor genutzten anderen Pfad zählt nicht auf das aktuelle Wochen-Soll).
 * @param {Array} activity Einträge aus dem Aktivitätsprotokoll
 * @param {string} startDateISO
 * @param {number} weekNumber
 * @param {string[]} certifications Erlaubte binäre Content-Certifications, z. B. state.pathCertifications(path)
 *   — bei "administrator-full" sind das ["foundations","administrator"] zusammen, da Aktivitäts-Einträge
 *   immer die binäre Content-Certification tragen, nie die Lernpfad-ID selbst.
 */
export function computeWeekActual(activity, startDateISO, weekNumber, certifications) {
  const { weekStart, weekEnd } = weekDateRange(startDateISO, weekNumber);
  return computeActual(activity, weekStart, weekEnd, certifications);
}

function computeActual(activity, start, end, certifications) {
  const inWeek = activity.filter((a) => {
    if (certifications && certifications.length && !certifications.includes(a.certification)) return false;
    const ts = new Date(a.ts);
    return ts >= start && ts < end;
  });

  // "intro"-Einträge (Vokabel nur als Karteikarte kennengelernt, siehe learn.js persistIntro)
  // zählen auf newVocab, aber nicht auf Trefferquote/Antwortenzahl — sie wurden nicht aktiv beantwortet.
  const newVocab = inWeek.filter((a) => a.contentType === "vocabulary" && a.isNew).length;
  const scored = inWeek.filter((a) => typeof a.correct === "boolean");
  // Partielle Reading-Versuche zählen zur Trefferquote, aber nicht als vollständige
  // Wiederholung oder Reading-Übung. Sonst könnte eine einzelne Teilfrage ein Wochenziel erfüllen.
  const reviews = scored.filter((a) => !a.isNew && !a.partial).length;
  const readingExercises = scored.filter((a) => a.contentType === "readingPassage" && !a.partial).length;
  const correct = scored.filter((a) => a.correct).length;
  const accuracy = scored.length > 0 ? Math.round((correct / scored.length) * 100) : null;

  return { newVocab, reviews, readingExercises, totalAnswers: scored.length, accuracy };
}

/** Summiert bis zum Ende des gewählten Plandrittels (Monat oder Abschnitt), einschließlich früherer Planwochen. */
export function computeMilestoneProgress(weeklyPlan, activity, startDate, month, path, certifications) {
  const endWeek = Math.floor(month * planLength(weeklyPlan, path) / 3);
  const targets = weeklyPlan.filter((entry) => entry.certification === path && entry.week <= endWeek);
  const target = Object.fromEntries(GOAL_METRICS.map(([, , key]) =>
    [key, targets.reduce((sum, entry) => sum + entry[key], 0)]
  ));
  const start = weekDateRange(startDate, 1).weekStart;
  const end = weekDateRange(startDate, endWeek).weekEnd;
  return { target, actual: computeActual(activity, start, end, certifications) };
}

/** Ordnet eine Wochennummer ihrem Plandrittel zu (bei zwölf Wochen: Wochen 1-4 = Monat 1, usw.). */
export function getMonthForWeek(weekNumber, planWeeks = PLAN_WEEKS) {
  return Math.min(3, Math.ceil(weekNumber * 3 / planWeeks));
}

/** Ein gestauchter Plan hat keine Monate mehr, sondern drei Abschnitte. */
export function periodLabel(month, planWeeks) {
  return planWeeks < PLAN_WEEKS ? `Abschnitt ${month} von 3` : `Monat ${month}`;
}

/**
 * Findet den textuellen Meilenstein für den aktuellen Monat im gewählten Lernpfad (letzte Woche des Monats mit milestone-Feld).
 * `certification` ist hier wieder die Lernpfad-ID, wie bei getWeekTarget.
 */
export function getMonthMilestone(weeklyPlan, monthNumber, certification) {
  const planWeeks = planLength(weeklyPlan, certification);
  const weeksInMonth = weeklyPlan.filter((w) => w.certification === certification && getMonthForWeek(w.week, planWeeks) === monthNumber);
  const withMilestone = weeksInMonth.reverse().find((w) => w.milestone);
  return withMilestone ? withMilestone.milestone : null;
}

/** Messbares Ziel eines Plandrittels (das letzte darin) oder null. */
export function getMonthGoal(weeklyPlan, monthNumber, path) {
  const planWeeks = planLength(weeklyPlan, path);
  return weeklyPlan.findLast((week) => week.certification === path && week.goal &&
    getMonthForWeek(week.week, planWeeks) === monthNumber)?.goal ?? null;
}

/** Beginn eines Plandrittels. */
export function periodStart(startDate, month, planWeeks) {
  return weekDateRange(startDate, Math.floor((month - 1) * planWeeks / 3) + 1).weekStart;
}

/**
 * Schwächste Exam-Domains innerhalb der aktuellen Woche (nicht Lifetime) — Grundlage für den
 * Wochenrückblick auf der Fortschrittsseite. Braucht mind. 2 gewertete Antworten pro Domain in
 * dieser Woche, sonst ist die Aussage statistisch zu unsicher (bewusst niedrigere Schwelle als
 * die Lifetime-Schwachpunktanalyse mit >=3, da eine Woche naturgemäß weniger Datenpunkte liefert).
 * @param {Array} activity Einträge aus dem Aktivitätsprotokoll
 * @param {string} startDateISO
 * @param {number} weekNumber
 * @param {string[]} certifications
 * @param {Map} domainMap examDomainId -> Domain-Objekt (aus state.domainMap())
 */
export function getWeekWeakDomains(activity, startDateISO, weekNumber, certifications, domainMap) {
  const { weekStart, weekEnd } = weekDateRange(startDateISO, weekNumber);
  const byDomain = new Map();
  for (const a of activity) {
    if (!a.examDomainId || typeof a.correct !== "boolean") continue; // reines Vokabel-Kennenlernen zählt nicht als Trefferquote
    if (certifications && certifications.length && !certifications.includes(a.certification)) continue;
    const ts = new Date(a.ts);
    if (ts < weekStart || ts >= weekEnd) continue;
    if (!byDomain.has(a.examDomainId)) byDomain.set(a.examDomainId, { correct: 0, total: 0 });
    const entry = byDomain.get(a.examDomainId);
    entry.total += 1;
    if (a.correct) entry.correct += 1;
  }
  return [...byDomain.entries()]
    .filter(([, v]) => v.total >= 2)
    .map(([id, v]) => ({
      id,
      name: domainMap.get(id)?.name || id,
      accuracy: Math.round((v.correct / v.total) * 100),
      total: v.total
    }))
    .sort((a, b) => a.accuracy - b.accuracy);
}

/**
 * Baut eine konkrete, regelbasierte Empfehlung für den Wochenrückblick (Freitext, ein bis zwei Sätze).
 * Prüft in fester Priorität: keine Aktivität diese Woche > deutlicher Wiederholungsrückstand >
 * klarer Schwachpunkt in einer Domain > insgesamt niedrige Trefferquote > alles im Soll (Lob).
 * Bewusst regelbasiert und transparent statt eines Black-Box-Scores — passend zum Prinzip
 * "Lernindikator, keine Bestehensgarantie" aus der Lernreifeanzeige.
 * @param {{weekActual: object, weekTarget: object|null, weakDomains: Array}} params
 * @returns {string}
 */
export function buildWeeklyRecommendation({ weekActual, weekTarget, weakDomains }) {
  if (!weekActual || weekActual.totalAnswers === 0) {
    return "Diese Woche gab es noch keine gewertete Aktivität. Die heutige Einheit findest du unter „Heute“.";
  }
  const gaps = weekTarget ? GOAL_METRICS
    .filter(([, actual, target]) => weekActual[actual] < weekTarget[target])
    .map(([label, actual, target]) => `${label} (${weekActual[actual]}/${weekTarget[target]})`) : [];
  if (gaps.length) return `Beim Wochenziel sind noch offen: ${gaps.join(", ")}.`;
  if (weakDomains.length > 0 && weakDomains[0].accuracy < 60) {
    const d = weakDomains[0];
    return `Größter Schwachpunkt diese Woche: „${d.name}“ mit ${d.accuracy} % Trefferquote (${d.total} Antworten). Filtere unter „Üben & Testen“ nach diesem Thema.`;
  }
  if (weekActual.accuracy != null && weekActual.accuracy < 70) {
    return `Deine Trefferquote liegt diese Woche bei ${weekActual.accuracy} %, etwas unter dem Zielbereich. Wiederhole erst deine Fehler, bevor du neue Begriffe dazunimmst.`;
  }
  return weekTarget
    ? "Alle Wochenziele erreicht. Mit weiteren Einheiten festigst du den Stoff."
    : "Dein Lernplan ist abgeschlossen. Übe gezielt anhand deiner aktuellen Trefferquote.";
}

/**
 * Berechnet einen kompakten Plan-Status ("Im Plan" vs. "X Tage Aufholbedarf") gegen den gesamten Lernplan.
 *
 * Der Abschluss setzt die Erfüllung aller drei Teilziele voraus. „Im Plan“ vergleicht jedes
 * Teilziel einzeln mit seinem erwarteten Anteil; eine Summe kann ein fehlendes Teilziel nicht
 * mehr verdecken. Nach der letzten Planwoche zählt der aktuelle Nachholstand bis heute, nicht nur bis zum
 * historischen Planende.
 * @returns {{status: "start"|"on-track"|"behind"|"completed", label: string, daysBehind: number}}
 */
export function computePlanStatus(weeklyPlan, activity, startDateISO, path, certifications, today = new Date()) {
  const start = new Date(startDateISO + "T00:00:00");
  const elapsedDays = Math.max(0, Math.floor(calendarDay(today) - calendarDay(start)));
  const weekNumber = getCurrentWeekNumber(startDateISO, today);
  const pathWeeks = weeklyPlan.filter((w) => w.certification === path);
  const planWeeks = planLength(weeklyPlan, path);
  const totals = Object.fromEntries(GOAL_METRICS.map(([, actualKey, targetKey]) => [
    actualKey,
    pathWeeks.reduce((sum, w) => sum + w[targetKey], 0)
  ]));
  // Nachholaktivitäten nach dem Planende verbessern den Status weiterhin.
  const actualStats = computeActual(activity, start, addCalendarDays(today, 1), certifications);
  const actuals = {
    newVocab: actualStats.newVocab,
    reviews: actualStats.reviews,
    readingExercises: actualStats.readingExercises
  };
  const allMet = GOAL_METRICS.every(([, actualKey]) => actuals[actualKey] >= totals[actualKey]);

  if (weekNumber > planWeeks) {
    if (allMet) {
      return { status: "completed", label: `Plan-Status: ${planWeeks}-Wochen-Ziel erreicht (alle Teilziele)`, daysBehind: 0 };
    }
  }

  const expected = { newVocab: 0, reviews: 0, readingExercises: 0 };
  const targetDays = { newVocab: 0, reviews: 0, readingExercises: 0 }; // bisherige Tage aus Wochen mit Soll
  for (const w of pathWeeks) {
    let fraction = 0;
    if (w.week < weekNumber) fraction = 1;
    else if (w.week === weekNumber) {
      const dayInWeek = (elapsedDays % 7) + 1;
      fraction = Math.max(0, dayInWeek - 1) / 7;
    }
    if (!fraction) continue;
    for (const [, actualKey, targetKey] of GOAL_METRICS) {
      expected[actualKey] += w[targetKey] * fraction;
      if (w[targetKey] > 0) targetDays[actualKey] += fraction * 7;
    }
  }

  if (weekNumber <= planWeeks && Object.values(expected).every((value) => value <= 0)) {
    return { status: "start", label: "Plan-Status: Dein Plan startet heute", daysBehind: 0 };
  }

  const onTrack = GOAL_METRICS.every(([, actualKey]) =>
    expected[actualKey] <= 0 || actuals[actualKey] >= expected[actualKey] * 0.9
  );
  if (weekNumber <= planWeeks && onTrack) {
    return { status: "on-track", label: "Plan-Status: Im Plan (alle Teilziele)", daysBehind: 0 };
  }

  // Gemessen am bisherigen Tempo des Teilziels: So ist der Rückstand nie größer als die Zeit seit dem Start.
  let daysBehind = 1;
  for (const [, actualKey] of GOAL_METRICS) {
    const deficit = expected[actualKey] - actuals[actualKey];
    if (deficit > 0) daysBehind = Math.max(daysBehind, Math.round(deficit / expected[actualKey] * targetDays[actualKey]));
  }
  return {
    status: "behind",
    label: `Plan-Status: ${daysBehind} ${daysBehind === 1 ? "Tag" : "Tage"} Aufholbedarf (Stand heute)`,
    daysBehind
  };
}
