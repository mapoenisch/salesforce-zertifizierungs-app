// quizPools.js — DOM-freie Filter- und Pool-Logik für Üben und Mini-Prüfung.

import { state } from "./state.js";
import { expandExamItems, isExamEligible, MIN_EXAM_ITEMS, MINI_EXAM_COUNT } from "./examSession.js";

export { MIN_EXAM_ITEMS, MINI_EXAM_COUNT };

export function allQuizItems() {
  const { vocabulary, definitions, readingPassages, questions } = state.content;
  return [
    ...vocabulary.map((c) => ({ content: c, contentType: "vocabulary" })),
    ...definitions.map((c) => ({ content: c, contentType: "definition" })),
    ...readingPassages.map((c) => ({ content: c, contentType: "readingPassage" })),
    ...questions.map((c) => ({ content: c, contentType: "question" }))
  ];
}

export function filterPool(items, filters, progressById = state.progressByContentId) {
  return items.filter((i) => {
    const c = i.content;
    if (filters.certification !== "both" && c.certification !== filters.certification) return false;
    if (filters.examDomainId !== "all" && c.examDomainId !== filters.examDomainId) return false;
    if (filters.cefr !== "both" && c.cefr !== filters.cefr) return false;
    if (filters.format !== "all") {
      if (filters.format === "readingPassage-single") {
        if (i.contentType !== "readingPassage" || (c.questions?.length || 0) !== 1) return false;
      } else if (filters.format === "readingPassage-multi") {
        if (i.contentType !== "readingPassage" || (c.questions?.length || 0) <= 1) return false;
      } else if (i.contentType !== filters.format) {
        return false;
      }
    }
    if (filters.difficulty !== "all" && c.difficulty !== filters.difficulty) return false;
    const progress = progressById.get(c.id);
    if (filters.errorStatus === "wrong" && progress?.lastResult !== "incorrect") return false;
    if (filters.errorStatus === "later" && progress?.flag !== "later") return false;
    if (filters.errorStatus === "new" && progress) return false;
    return true;
  });
}

function formatQuestionCountLabel(count) {
  return `${count} Frage${count === 1 ? "" : "n"}`;
}

/** Berechnet verfügbare Aufgaben und konkrete Filterhinweise getrennt für Gezielt üben und Mini-Prüfung. */
export function summarizeQuizPools(items, filters, domains, {
  progressById = state.progressByContentId,
  limit = MINI_EXAM_COUNT,
  defaultFilters = null
} = {}) {
  const practicePool = filterPool(items, filters, progressById);
  const examAll = items.filter(isExamEligible);
  const examPool = filterPool(examAll, filters, progressById);
  // Zähleinheit für die Mini-Prüfung ist die sichtbare Frage, nicht die Passage.
  const examEntryCount = expandExamItems(examPool).length;
  const examRunnable = examEntryCount >= MIN_EXAM_ITEMS;
  const examQuestionCount = examRunnable ? Math.min(limit, examEntryCount) : 0;
  const examHasMultiPart = examPool.some((item) => (item.content.questions?.length || 1) > 1);

  let examReason = "";
  let examFix = null;
  if (!examRunnable) {
    if (filters.format === "vocabulary" || filters.format === "definition") {
      const fmtName = filters.format === "vocabulary" ? "Vokabel im Kontext" : "Definitions-Matching";
      examReason = `„${fmtName}“ gibt es nur bei Gezielt üben. Die Mini-Prüfung nutzt Szenario-Fragen und Reading-Passagen.`;
      const fixedCount = expandExamItems(filterPool(examAll, { ...filters, format: "all" }, progressById)).length;
      if (fixedCount >= MIN_EXAM_ITEMS) {
        examFix = { label: "Format für Mini-Prüfung auf prüfbare Fragen umstellen", patch: { format: "all" } };
      } else if (defaultFilters) {
        examFix = { label: "Filter zurücksetzen", patch: { ...defaultFilters } };
      }
    } else {
      examReason = examEntryCount === 0
        ? "Keine Szenario-Fragen oder Reading-Passagen für den aktuellen Filter."
        : `Nur ${formatQuestionCountLabel(examEntryCount)} im aktuellen Filter — für eine Mini-Prüfung sind mindestens ${MIN_EXAM_ITEMS} nötig.`;
      if (defaultFilters) {
        examFix = { label: "Filter zurücksetzen", patch: { ...defaultFilters } };
      }
    }
  }

  return {
    practiceCount: practicePool.length,
    examEligibleCount: examEntryCount,
    examQuestionCount,
    examHasMultiPart,
    examRunnable,
    examReason,
    examFix
  };
}
