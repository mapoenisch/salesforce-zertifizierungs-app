// readingHelp.js — Lesehilfe zu einer englischen Prüfungsfrage: Fragesatz, Frageart, Lesetipp.

import { PATTERNS, patternOf } from "./questionPatterns.js";
import { el } from "./utils.js";
import { openExamEnglishModal } from "./views/examEnglish.js";

/** Löst die eigentliche Frage aus dem Text: letzter Satz mit Fragezeichen samt Zusatz wie „(Choose two.)“, sonst der letzte Satz. */
export function askSentence(text) {
  const sentences = text.trim().split(/(?<=[.!?]["”']?)\s+(?=["“]?[A-Z])/);
  const index = sentences.findLastIndex((sentence) => sentence.includes("?"));
  return sentences.slice(index).join(" ");
}

/** Zugeklappte Lesehilfe. Sie erklärt den Aufbau der Frage und verrät keine Antwort. */
export function readingHelp({ type, text, scenario }) {
  const id = patternOf({ type, text, scenario });
  const { label, tip } = PATTERNS.find((pattern) => pattern.id === id);
  const guideBtn = el("button", {
    class: "secondary-btn compact-link-btn",
    text: "Leitfaden Prüfungsenglisch öffnen",
    attrs: { type: "button" },
    on: { click: () => openExamEnglishModal(guideBtn, "Zurück zur Aufgabe") }
  });
  return el("details", { class: "text-details reading-help" }, [
    el("summary", { text: "Lesehilfe" }),
    el("p", {}, [
      el("strong", { text: "Die eigentliche Frage: " }),
      el("span", { text: askSentence(text), attrs: { lang: "en" } })
    ]),
    el("p", {}, [el("strong", { text: `Frageart: ${label}. ` }), document.createTextNode(tip)]),
    guideBtn
  ]);
}
