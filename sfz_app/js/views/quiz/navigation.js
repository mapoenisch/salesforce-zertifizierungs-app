// views/quiz/navigation.js — Weg durch die Prüfung: Vor und Zurück, Fragenübersicht und Kurzansicht.

import { el } from "../../utils.js";

export function createExamNavigation(examQuestions, goTo) {
  const prev = el("button", { class: "secondary-btn", attrs: { type: "button" } }, [
    el("kbd", { class: "keycap", text: "←", attrs: { "aria-hidden": "true" } }),
    document.createTextNode(" Zurück")
  ]);
  const next = el("button", { class: "secondary-btn", attrs: { type: "button" } }, [
    document.createTextNode("Weiter "),
    el("kbd", { class: "keycap", text: "→", attrs: { "aria-hidden": "true" } })
  ]);
  const jumpSummary = el("summary", {
    class: "exam-jump-summary",
    text: "Fragenübersicht"
  });
  const jumpList = el("div", { class: "exam-jump-list" });
  const jumpDetails = el("details", { class: "exam-jump-details" }, [jumpSummary, jumpList]);
  const jump = el("nav", { class: "exam-jump", attrs: { "aria-label": "Fragenübersicht" } }, [jumpDetails]);
  const questionButtons = examQuestions.map((_, index) => {
    const button = el("button", { class: "secondary-btn", text: String(index + 1), attrs: { type: "button" } });
    button.addEventListener("click", () => goTo(index));
    jumpList.appendChild(button);
    return button;
  });
  const navigation = el("div", { class: "quiz-nav exam-nav-bar" }, [prev, next]);

  function openOverview() {
    jumpDetails.open = true;
    jumpSummary.focus({ preventScroll: true });
    // Oben ausrichten: Bei 65 Fragen ist die Übersicht höher als der Bildschirm, zentriert läge ihr Anfang unter der Leiste.
    jump.scrollIntoView({ block: "start" });
  }

  function markAnswers(current, answers) {
    for (const [index, button] of questionButtons.entries()) {
      const answered = answers.has(examQuestions[index].key);
      button.setAttribute("aria-label", `Frage ${index + 1}, ${answered ? "beantwortet" : "offen"}`);
      button.classList.toggle("exam-jump-answered", answered);
      if (index === current) button.setAttribute("aria-current", "step");
      else button.removeAttribute("aria-current");
    }
  }

  function showPosition(current) {
    const isLast = current === examQuestions.length - 1;
    prev.disabled = current === 0;
    next.disabled = isLast;
    next.className = isLast ? "secondary-btn" : "primary-btn";
    navigation.classList.toggle("exam-nav-sticky", !isLast);
  }

  return { prev, next, jump, navigation, openOverview, markAnswers, showPosition };
}

/** Kurzansicht für schmale Geräte: erscheint, sobald der Anfang der Frage unter der Leiste verschwindet. */
export function createQuestionPeek(stats, qHost) {
  const peekLabel = el("span", { class: "exam-peek-label" });
  const peekBody = el("div", { class: "exam-peek-body" });
  const peek = el("details", { class: "exam-peek", attrs: { hidden: "" } }, [el("summary", {}, [peekLabel]), peekBody]);
  stats.appendChild(peek);

  const updatePeek = () => {
    const question = qHost.querySelector(".fallakte-question");
    const gone = Boolean(question) && question.getBoundingClientRect().top < stats.getBoundingClientRect().bottom - 8;
    if (gone === !peek.hidden) return;
    peek.open = false;
    peek.hidden = !gone;
  };

  /** `caseParagraph` ist bei Fragen ohne Fall leer. */
  function show(number, questionText, caseParagraph) {
    peek.open = false;
    peekLabel.replaceChildren(`Frage ${number}: `, el("span", { text: questionText, attrs: { lang: "en" } }));
    peekBody.replaceChildren(...(caseParagraph ? [caseParagraph] : []));
  }

  return { updatePeek, show };
}
