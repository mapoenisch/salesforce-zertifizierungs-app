// views/onboarding.js — Pflicht-Auswahl des Lernpfads beim ersten Start (oder nach Reset).
// Wird von app.js erzwungen angezeigt, solange state.settings.certificationPath nicht gesetzt ist.

import { saveSettings } from "../state.js";
import { getExams } from "../contentLoader.js";
import { el, clear } from "../utils.js";

const PATHS = [
  {
    id: "foundations",
    title: "Foundations",
    subtitle: "Einstieg ohne Salesforce-Vorkenntnisse",
    badge: "Empfohlen für Einsteiger",
    recommended: true,
    examKey: "foundations",
    buttonLabel: "Foundations wählen",
    focus: "12 Wochen Foundations · Leseübungen überwiegend B1."
  },
  {
    id: "administrator",
    title: "Administrator",
    subtitle: "Für Lernende mit Foundations-Grundwissen",
    examKey: "administrator",
    buttonLabel: "Administrator wählen",
    focus: "12 Wochen Administrator · B1- & B2-Leseübungen."
  },
  {
    id: "administrator-full",
    title: "Administrator inklusive Foundations",
    subtitle: "Für den Einstieg in beide Themen",
    examKey: "administrator",
    buttonLabel: "Kombi-Pfad wählen",
    focus: "5 Wochen Grundlagen, 7 Wochen Administration · Leseübungen auf B1 und B2."
  }
];

export async function render(container, ctx) {
  clear(container);
  const exams = await getExams();
  container.appendChild(el("h1", { text: "Wähle deinen Lernpfad" }));
  container.appendChild(el("p", {
    class: "onboarding-lead",
    text: "12 Wochen, etwa 20 bis 40 Minuten pro Tag. Du kannst den Pfad später wechseln; dein Lernfortschritt bleibt erhalten."
  }));

  const cards = el("div", { class: "onboarding-cards" });
  for (const path of PATHS) {
    const choose = el("button", { class: "primary-btn onboarding-choose-btn", text: path.buttonLabel, attrs: { type: "button" } });
    choose.addEventListener("click", () => {
      saveSettings({ certificationPath: path.id });
      ctx.navigate("#/dashboard");
    });
    const card = el("section", {
      class: `onboarding-card${path.recommended ? " onboarding-card-recommended" : ""}`,
      attrs: { "aria-labelledby": `onboarding-${path.id}` }
    });
    if (path.badge) card.appendChild(el("p", { class: "onboarding-badge", text: path.badge }));
    else card.appendChild(el("p", { class: "onboarding-badge onboarding-badge-empty", text: "Empfohlen", attrs: { "aria-hidden": "true" } }));
    card.appendChild(el("h2", { text: path.title, attrs: { id: `onboarding-${path.id}` } }));
    card.appendChild(el("p", { class: "onboarding-fit", text: path.subtitle }));
    card.appendChild(el("p", { class: "onboarding-focus", text: path.focus }));
    card.appendChild(choose);
    card.appendChild(examDetails(exams[path.examKey]));
    cards.appendChild(card);
  }
  container.appendChild(cards);
}

function examDetails(exam) {
  const { name, questions, unscoredQuestions = 0, minutes, passing, fee, retakeFee, guide, experienceNote } = exam;
  const retake = retakeFee ? `${retakeFee} USD` : "kostenlos";
  const unscored = unscoredQuestions ? ` plus bis zu ${unscoredQuestions} ungewertete` : "";
  const facts = [
    `${questions} gewertete Multiple-Choice-Fragen${unscored} · ${minutes} Minuten`,
    `${passing} % Bestehensgrenze in der englischen Prüfung`,
    `${fee} USD Prüfungsgebühr, Wiederholung ${retake} (jeweils ggf. zzgl. Steuern)`,
    "Salesforce nennt keine formale Prüfungsvoraussetzung."
  ];
  if (experienceNote) facts.push(experienceNote);

  return el("details", { class: "onboarding-details" }, [
    el("summary", { text: "Prüfungsdetails" }),
    el("p", { text: name, attrs: { lang: "en" } }),
    el("ul", {}, facts.map((text) => el("li", { text }))),
    el("a", {
      text: "Offizieller Exam Guide",
      attrs: { href: guide, target: "_blank", rel: "noopener", "aria-label": `Offizieller Exam Guide · ${name}` }
    })
  ]);
}
