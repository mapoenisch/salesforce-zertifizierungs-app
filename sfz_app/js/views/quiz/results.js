// views/quiz/results.js — Auswertung einer abgegebenen Prüfung.

import { domainMap, pathCertifications, state } from "../../state.js";
import { scenarioTranslation } from "../../itemRenderer.js";
import { el, focusContent } from "../../utils.js";
import { examPassed, newQuestionsText, reviewPracticeItems, scoredResults, summarizeExamDomains, summarizeNewQuestions } from "../../examSession.js";
import { startFreePractice } from "./practiceRun.js";

const THRESHOLDS = {
  foundations: "62 % (Foundations, 40 Fragen)",
  administrator: "68 % (Administrator, 60 Fragen)"
};

/** Nur die Grenzen der Prüfungen, die zum gewählten Lernpfad gehören. */
function pathThresholds() {
  return pathCertifications(state.settings.certificationPath).map((certification) => THRESHOLDS[certification]).join(" bzw. ");
}

/** Zeigt das Ergebnis in `host`. `stored`: Entwurf gesichert, `saveError`: Lernstand nicht gespeichert. */
export function renderExamResults({ runHost, host, exam, graded, score, optionOrderByKey, expired, stored, saveError, showSetup, navigate }) {
  const answered = graded.filter(({ selected }) => selected.size);
  const wrong = answered.filter(({ correct }) => !correct);
  const open = graded.filter(({ selected }) => !selected.size);
  // Ungewertete Fragen zählen für den Lernstand und die Wiederholung, nicht für das Ergebnis.
  const scored = scoredResults(graded);
  const extra = graded.filter((entry) => !entry.scored);
  const scoredWrong = scoredResults(wrong);
  const scoredOpen = scoredResults(open);
  const { correct: correctCount, percent: pct } = score;
  const newQuestions = newQuestionsText(summarizeNewQuestions(graded));
  const resultTitle = el("h1", { text: expired ? "Zeit abgelaufen: Ergebnisse" : `${exam.label} ausgewertet` });

  // 1) Ergebnis
  const scoreCard = el("section", { class: "card studio-celebration-card exam-result-section" }, [
    el("p", {
      class: "big-number",
      text: `${correctCount} von ${scored.length}`,
      attrs: { "aria-label": `${correctCount} von ${scored.length} richtig` }
    }),
    el("p", { text: `Prüfungsergebnis · alle ${extra.length ? "gewerteten " : ""}Fragen: ${pct} %` }),
    ...(exam.passing == null ? [] : [el("p", { class: "exam-score", text: passingText(exam, correctCount, scored.length) })]),
    ...(newQuestions ? [el("p", { text: newQuestions })] : []),
    el("p", {
      class: "item-hint",
      text: exam.passing != null
        ? `Lernindikator, keine Bestehensgarantie: Die Fragen sind selbst formuliert.${unscoredText(extra)}`
        : `Orientierungswert: Offizielle Bestehensgrenze ${pathThresholds()}. Hinweis: Dieses Ergebnis beruht auf einer kleinen Stichprobe (${graded.length} Fragen).`
    })
  ]);

  // 2) Beobachtung — nur belegbare Fakten, keine Ursachen-Vermutungen
  const observationItems = [
    `${answered.length} von ${graded.length} Fragen beantwortet`,
    `${scoredWrong.length} falsche Antwort${scoredWrong.length === 1 ? "" : "en"}${extra.length ? " in der Wertung" : ""}`
  ];
  if (scoredOpen.length) {
    observationItems.push(`${scoredOpen.length} ${extra.length ? "gewertete Fragen " : ""}unbeantwortet, sie zählen im Ergebnis als nicht richtig`);
  }
  const wrongByDomain = new Map();
  for (const entry of scoredWrong) {
    const id = entry.item.content.examDomainId;
    wrongByDomain.set(id, (wrongByDomain.get(id) || 0) + 1);
  }
  const domains = domainMap();
  const topDomain = [...wrongByDomain.entries()].sort((a, b) => b[1] - a[1])[0];
  if (topDomain && topDomain[1] >= 2) {
    observationItems.push(`In diesem Versuch lagen ${topDomain[1]} Fehler im Bereich „${domains.get(topDomain[0])?.name || topDomain[0]}“`);
  }
  const observationCard = el("section", { class: "card exam-result-section" }, [
    el("h2", { text: "Beobachtung" }),
    el("ul", { class: "exam-observation-list" }, observationItems.map((text) => el("li", { text })))
  ]);

  const domainCard = el("section", { class: "card exam-result-section" }, [
    el("h2", { text: "Ergebnis je Thema" }),
    el("p", { class: "item-hint", text: exam.passing == null
      ? "Schwächstes Thema zuerst. In Klammern steht der Anteil an der echten Prüfung. Bei wenigen Fragen je Thema nur ein grober Hinweis."
      : "Schwächstes Thema zuerst. In Klammern steht der Anteil an der echten Prüfung." }),
    el("ul", { class: "exam-observation-list" }, summarizeExamDomains(graded).map(({ id, correct, total }) =>
      el("li", { text: `${domains.get(id)?.name || id} (${domains.get(id)?.weightPercent ?? "?"} %): ${correct} von ${total} richtig` })))
  ]);

  // 3) Nächste Aktion
  const resultActions = el("div", { class: "exam-actions exam-result-actions" });
  const back = el("button", {
    class: "secondary-btn", text: "Zur Übungsauswahl",
    attrs: { type: "button" }, on: { click: () => showSetup() }
  });
  if (!wrong.length && !open.length) {
    resultActions.appendChild(el("button", {
      class: "primary-btn",
      text: "Weiterlernen",
      attrs: { type: "button" },
      on: { click: () => navigate("#/learn") }
    }));
  } else {
    resultActions.appendChild(el("button", {
      class: "primary-btn",
      text: wrong.length ? "Fehler gezielt üben" : "Offene Fragen üben",
      attrs: { type: "button" },
      on: { click: () => startFreePractice(runHost, reviewPracticeItems(wrong.length ? wrong : open), showSetup, wrong.length ? "Gezielte Wiederholung" : "Offene Fragen") }
    }));
    if (wrong.length && open.length) {
      resultActions.appendChild(el("button", {
        class: "secondary-btn",
        text: "Offene Fragen üben",
        attrs: { type: "button" },
        on: { click: () => startFreePractice(runHost, reviewPracticeItems(open), showSetup, "Offene Fragen") }
      }));
    }
  }
  resultActions.appendChild(back);

  host.replaceChildren(...[resultTitle, scoreCard, resultActions, domainCard, observationCard].filter(Boolean));
  if (expired) host.appendChild(el("p", { class: "item-hint", text: "Die Zeit ist abgelaufen. Deine bisherigen Antworten wurden ausgewertet." }));
  if (saveError) {
    host.appendChild(el("p", { attrs: { role: "alert" }, text: stored
      ? "Dein Ergebnis ist sichtbar. Öffne die Prüfungsansicht erneut, um das Speichern zu wiederholen."
      : "Dein Ergebnis ist sichtbar. Der Lernstand konnte nicht gespeichert werden." }));
  }

  // 4) Detailübersicht
  host.appendChild(el("h2", { text: "Antworten ansehen" }));
  for (const [label, results] of [["Falsch", wrong], ["Offen", open], ["Richtig", graded.filter(({ correct }) => correct)]]) {
    if (!results.length) continue;
    const group = el("details", { class: "exam-review-group" }, [el("summary", { text: `${label} (${results.length})` })]);
    group.open = label === "Falsch";
    results.forEach((result) => {
      const topic = domains.get(result.item.content.examDomainId)?.name;
      group.appendChild(renderExamReview(result, optionOrderByKey.get(result.key), topic));
    });
    host.appendChild(group);
  }
  focusContent(resultTitle, { page: true });
}

function passingText({ passing }, correct, total) {
  const verdict = examPassed(correct, total, passing) ? "Bestehensgrenze erreicht" : "Bestehensgrenze nicht erreicht";
  return `${verdict}: ${Math.ceil(passing * total / 100)} von ${total} nötig (${passing} %)`;
}

/** Erst nach der Abgabe erkennbar: Wie viele Fragen liefen ohne Wertung mit? */
function unscoredText(extra) {
  if (!extra.length) return "";
  const correct = extra.filter((entry) => entry.correct).length;
  return ` Wie in der echten Prüfung liefen Fragen ohne Wertung mit, hier ${extra.length} (davon ${correct} richtig). Sie sind unten mit „ohne Wertung“ gekennzeichnet und zählen nur für deinen Lernstand.`;
}

function renderExamReview({ q, index, selected, correct, scored }, optionOrder = null, topic = "") {
  const label = !selected.size ? "Unbeantwortet" : correct ? "Richtig" : "Falsch";
  const detail = el("details", { class: "exam-review" });
  detail.appendChild(el("summary", {}, [
    document.createTextNode([`Frage ${index + 1}`, label, scored ? "" : "ohne Wertung", topic].filter(Boolean).join(" · ")),
    el("span", { class: "exam-review-question", text: q.questionText || q.text, attrs: { lang: "en" } })
  ]));
  if (q.scenario) detail.appendChild(el("p", { class: "item-scenario", text: q.scenario, attrs: { lang: "en" } }));
  if (q.scenarioDe) detail.appendChild(scenarioTranslation(q.scenarioDe));
  detail.appendChild(el("p", { class: "item-question", text: q.questionText || q.text, attrs: { lang: "en" } }));
  const deText = q.questionTextDe || q.textDe;
  if (deText) detail.appendChild(el("p", { class: "item-question-de", text: deText, attrs: { lang: "de" } }));
  if (q.germanExplanation) detail.appendChild(el("p", { text: q.germanExplanation }));
  const optionById = new Map(q.options.map((option) => [option.id, option]));
  const orderedOptions = (optionOrder || q.options.map((option) => option.id))
    .map((id) => optionById.get(id)).filter(Boolean);
  orderedOptions.forEach((option) => {
    const verdict = option.correct ? "Richtige Option" : "Falsche Option";
    detail.appendChild(el("p", { class: "option-explanation" }, [
      el("strong", { text: option.text, attrs: { lang: "en" } }),
      document.createTextNode(` · ${verdict}${selected.has(option.id) ? " · von dir gewählt" : ""}`),
      el("br"),
      document.createTextNode(option.explanation || "")
    ]));
  });
  return detail;
}
