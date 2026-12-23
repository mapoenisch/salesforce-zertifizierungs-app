// views/onboarding.js — Pflicht-Auswahl des Lernpfads beim ersten Start (oder nach Reset).
// Wird von app.js erzwungen angezeigt, solange state.settings.certificationPath nicht gesetzt ist.

import { offeredPaths } from "../learningScope.js";
import { pathCertifications, saveSettings, state } from "../state.js";
import { getExams, getPracticeTasks, getWeeklyPlan } from "../contentLoader.js";
import { estimatePathMinutes } from "../weeklyPlan.js";
import { el, clear, startLogo } from "../utils.js";

// Foundations ist die Prüfung am Ende der Weiterbildung und damit der Standardweg.
const RECOMMENDED_PATH = {
  id: "foundations",
  title: "Platform Foundations",
  subtitle: "Deine Prüfung am Ende der Weiterbildung",
  badge: "Empfohlen",
  examKey: "foundations",
  buttonLabel: "Mit Foundations starten",
  focus: "12 Wochen, ohne Vorkenntnisse. Leseübungen überwiegend auf B1."
};

const LATER_PATHS = [
  {
    id: "administrator",
    title: "Administrator",
    subtitle: "Der nächste Schritt nach der Foundations-Prüfung",
    examKey: "administrator",
    buttonLabel: "Administrator wählen",
    focus: "12 Wochen, setzt Foundations-Wissen voraus. Leseübungen auf B1 und B2."
  },
  {
    id: "administrator-full",
    title: "Administrator inklusive Foundations",
    subtitle: "Wenn die Administrator-Prüfung schon jetzt dein Ziel ist",
    examKey: "administrator",
    buttonLabel: "Kombi-Pfad wählen",
    focus: "5 Wochen Grundlagen, 7 Wochen Administration. Leseübungen auf B1 und B2."
  }
];

export async function render(container, ctx) {
  clear(container);
  const laterOffered = LATER_PATHS.some((path) => offeredPaths.includes(path.id));
  const [exams, weeklyPlan, practiceTasks] = await Promise.all([getExams(), getWeeklyPlan(), getPracticeTasks()]);
  const effort = (path) => effortText(estimatePathMinutes(weeklyPlan, practiceTasks, path.id, pathCertifications(path.id)));
  container.appendChild(el("div", { class: "start-intro" }, [
    startLogo(),
    el("div", {}, [
      el("h1", { text: laterOffered ? "Wähle deinen Lernpfad" : "Dein Lernpfad" }),
      el("p", {
        class: "onboarding-lead",
        text: laterOffered
          ? "12 Wochen, zum Start mit 30 Minuten pro Tag. Du kannst Tagesziel und Pfad später wechseln; dein Lernfortschritt bleibt erhalten."
          : "12 Wochen, zum Start mit 30 Minuten pro Tag. Das Tagesziel kannst du später in den Einstellungen ändern."
      }),
      state.pathPaused ? el("p", {
        class: "onboarding-lead",
        text: "Die Administrator-Pfade sind vorübergehend abgeschaltet und werden überarbeitet. Dein bisheriger Lernfortschritt bleibt gespeichert."
      }) : null
    ])
  ]));

  container.appendChild(pathCard(RECOMMENDED_PATH, exams, ctx, effort(RECOMMENDED_PATH), { recommended: true }));
  container.appendChild(el("section", { class: "onboarding-later", attrs: { "aria-labelledby": "onboarding-later" } }, [
    el("h2", { text: "Für später: Administrator", attrs: { id: "onboarding-later" } }),
    el("p", {
      class: "onboarding-lead",
      text: "Empfohlen, wenn du als Salesforce-Administrator arbeiten möchtest. Für die Prüfung am Ende der Weiterbildung brauchst du diese Pfade nicht."
    }),
    el("div", { class: "onboarding-cards" }, LATER_PATHS.map((path) => pathCard(path, exams, ctx, effort(path))))
  ]));
}

function effortText({ plan, practice }) {
  return `Zeitbedarf: rund ${Math.round(plan / 60)} Stunden Lernplan, dazu ${practice} Minuten Praxisaufgaben. Vollprüfungen kommen hinzu.`;
}

function pathCard(path, exams, ctx, effort, { recommended = false } = {}) {
  const paused = !offeredPaths.includes(path.id);
  return el("section", {
    class: `onboarding-card${recommended ? " onboarding-card-recommended" : ""}${paused ? " onboarding-card-paused" : ""}`,
    attrs: { "aria-labelledby": `onboarding-${path.id}` }
  }, [
    paused ? el("p", { class: "onboarding-badge", text: "Under construction", attrs: { lang: "en" } }) : null,
    path.badge ? el("p", { class: "onboarding-badge", text: path.badge }) : null,
    el(recommended ? "h2" : "h3", { text: path.title, attrs: { id: `onboarding-${path.id}` } }),
    el("p", { class: "onboarding-fit", text: path.subtitle }),
    el("p", { class: "onboarding-focus", text: path.focus }),
    el("p", { class: "onboarding-focus", text: effort }),
    el("button", {
      class: `${recommended ? "primary-btn" : "secondary-btn"} onboarding-choose-btn`,
      text: paused ? "Zurzeit nicht wählbar" : path.buttonLabel,
      attrs: { type: "button", ...(paused && { disabled: "" }) },
      on: {
        click: () => {
          saveSettings({ certificationPath: path.id });
          ctx.navigate("#/dashboard");
        }
      }
    }),
    examDetails(exams[path.examKey])
  ]);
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
