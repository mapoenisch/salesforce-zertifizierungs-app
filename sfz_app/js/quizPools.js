// quizPools.js — DOM-freie Auswahl und Filter der Aufgaben für Üben und Prüfungen.

import { itemPatterns } from "./questionPatterns.js";
import { state } from "./state.js";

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
    if (filters.pattern && filters.pattern !== "all" && !itemPatterns(i).includes(filters.pattern)) return false;
    const progress = progressById.get(c.id);
    if (filters.errorStatus === "wrong" && progress?.lastResult !== "incorrect") return false;
    if (filters.errorStatus === "later" && progress?.flag !== "later") return false;
    if (filters.errorStatus === "new" && progress) return false;
    return true;
  });
}
