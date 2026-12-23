// views/practice.js — Nach Exam-Domain gruppierte Liste der optionalen Praxisaufgaben.

import { state, domainMap, pathCertifications, refreshLearningData } from "../state.js";
import { readDonePracticeTaskIds, setPracticeTaskDone } from "../practiceTasks.js";
import { el, clear, certLabel } from "../utils.js";

const DIFFICULTY_LABELS = { easy: "leicht", medium: "mittel", hard: "schwer" };

export async function render(container, ctx) {
  clear(container);
  await refreshLearningData();
  if (ctx?.signal?.aborted) return;

  const certifications = pathCertifications(state.settings.certificationPath);
  const domains = domainMap();
  const tasks = state.content.practiceTasks.filter((task) => certifications.includes(task.certification));
  const done = readDonePracticeTaskIds();

  container.appendChild(el("h1", { text: "Praxisaufgaben" }));
  container.appendChild(el("p", {
    class: "item-hint",
    text: "Optionale Übungen für Trailhead Playground oder Developer Edition. Was du abhakst, gehört zu deinem Lernstand und ist beim Export, Import und Zurücksetzen dabei."
  }));

  const summary = el("p", { class: "active-filter-count practice-count" });
  const updateSummary = () => {
    const completed = tasks.filter((task) => done.has(task.id)).length;
    summary.textContent = `${completed} von ${tasks.length} erledigt`;
  };
  updateSummary();
  container.appendChild(summary);

  if (!tasks.length) {
    container.appendChild(el("p", { text: "Für den aktiven Lernpfad sind keine Praxisaufgaben hinterlegt." }));
    return;
  }

  const byDomain = new Map();
  for (const task of tasks) {
    if (!byDomain.has(task.examDomainId)) byDomain.set(task.examDomainId, []);
    byDomain.get(task.examDomainId).push(task);
  }
  const ordered = [...byDomain.entries()].sort((a, b) =>
    (domains.get(b[0])?.weightPercent || 0) - (domains.get(a[0])?.weightPercent || 0));

  for (const [domainId, domainTasks] of ordered) {
    const domain = domains.get(domainId);
    const card = el("section", { class: "card practice-domain-card" });
    card.appendChild(el("div", { class: "card-head-row" }, [
      el("h2", { text: domain?.name || domainId }),
      domain?.weightPercent != null ? el("span", { class: "meta-pill", text: `Prüfungsanteil: ${domain.weightPercent} %` }) : null
    ]));
    card.appendChild(el("p", { class: "item-hint", text: `${certLabel(domainTasks[0].certification)} · ${domainTasks.length} Aufgabe${domainTasks.length === 1 ? "" : "n"}` }));

    for (const task of domainTasks) {
      const checkbox = el("input", {
        attrs: { type: "checkbox", id: `practice-${task.id}` }
      });
      checkbox.checked = done.has(task.id);
      checkbox.addEventListener("change", () => {
        setPracticeTaskDone(task.id, checkbox.checked);
        if (checkbox.checked) done.add(task.id);
        else done.delete(task.id);
        updateSummary();
      });
      const row = el("article", { class: "practice-task" }, [
        el("label", { class: "practice-task-check", attrs: { for: `practice-${task.id}` } }, [
          checkbox,
          el("span", { text: "Erledigt" })
        ]),
        el("h3", { text: task.title }),
        el("p", { text: task.instructions }),
        task.hint ? el("p", { class: "practice-task-hint" }, [
          el("strong", { text: "Hinweis: " }), document.createTextNode(task.hint)
        ]) : null,
        task.steps?.length ? taskSteps(task) : null,
        el("p", { class: "item-hint", text: `${task.environment} · ca. ${task.estimatedMinutes} Min. · ${DIFFICULTY_LABELS[task.difficulty] || task.difficulty}` }),
        el("p", { class: "item-hint", text: `Quelle: ${task.source}` })
      ]);
      row.classList.toggle("practice-task-done", checkbox.checked);
      checkbox.addEventListener("change", () => row.classList.toggle("practice-task-done", checkbox.checked));
      card.appendChild(row);
    }
    container.appendChild(card);
  }
}

/** Schrittfolge und Selbstkontrolle, zunächst zugeklappt. */
function taskSteps({ steps, verificationCriteria = [] }) {
  return el("details", { class: "text-details" }, [
    el("summary", { text: "Schritt für Schritt" }),
    el("ol", {}, steps.map((text) => el("li", { text }))),
    verificationCriteria.length ? el("p", {}, [el("strong", { text: "Geschafft, wenn:" })]) : null,
    verificationCriteria.length ? el("ul", {}, verificationCriteria.map((text) => el("li", { text }))) : null
  ]);
}
