// views/progress.js — Detaillierte Fortschrittsübersicht.

import { state, activePlan, allLearnableContent, domainMap, pathCertifications, refreshLearningData } from "../state.js";
import { changedSinceAnswer, computePatternStats, computePerformance, computeWeakDomains, dueForPath, keyChangesOf, markManyForReview, summarizeActivity } from "../learning.js";
import { goalResult, readExamResults } from "../examResults.js";
import { examConfig, examPassed } from "../examSession.js";
import { PATTERNS } from "../questionPatterns.js";
import * as weeklyPlan from "../weeklyPlan.js";
import { certLabel, el, clear, progressBar, formatDateDE, formatDuration, todayISO, pathLabel, termHelp } from "../utils.js";

export async function render(container, ctx) {
  clear(container);
  await refreshLearningData();
  if (ctx?.signal?.aborted) return;
  const certification = state.settings.certificationPath;
  const certifications = pathCertifications(certification);
  const domains = domainMap();
  container.appendChild(el("h1", { text: "Fortschritt" }));
  container.appendChild(el("p", { class: "active-path-banner", text: `Aktiver Lernpfad: ${pathLabel(certification)}` }));

  const activity = state.activity.filter((a) => certifications.includes(a.certification));
  const scoredActivity = activity.filter((a) => typeof a.correct === "boolean");
  const introducedCount = activity.filter((a) => a.isIntro).length;
  const total = scoredActivity.length;
  const correct = scoredActivity.filter((a) => a.correct).length;
  const accuracy = total ? Math.round((correct / total) * 100) : null;
  // Frühere Mini-Prüfungen speicherten den festen Wert 3 ohne Zeitmessung oder Modus.
  const selfReported = scoredActivity.filter((a) => !(a.mode == null && a.confidence === 3 &&
    a.responseTimeMs == null && ["question", "readingPassage"].includes(a.contentType)));
  const avgConfidence = averageOf(selfReported, "confidence");
  const avgTime = averageOf(scoredActivity, "responseTimeMs");

  // 3-Tab-Struktur für schnelle Orientierung ohne Endlos-Scrollen
  const tabDefs = [
    { id: "overview", label: "Übersicht" },
    { id: "domains", label: "Prüfungsthemen" },
    { id: "formats", label: "Formate & Meilenstein" }
  ];
  const tabBar = el("div", { class: "studio-tabs", attrs: { role: "tablist", "aria-label": "Fortschrittsbereiche" } });
  const panels = new Map();
  const tabButtons = [];

  function activateTab(activeId, focusTab = false) {
    tabButtons.forEach((btn) => {
      const selected = btn.dataset.tabId === activeId;
      btn.setAttribute("aria-selected", String(selected));
      btn.tabIndex = selected ? 0 : -1;
      btn.classList.toggle("studio-tab-active", selected);
      if (selected && focusTab) btn.focus();
    });
    for (const [id, panel] of panels) {
      panel.hidden = id !== activeId;
    }
  }

  tabDefs.forEach((def, idx) => {
    const btn = el("button", {
      class: "studio-tab" + (idx === 0 ? " studio-tab-active" : ""),
      text: def.label,
      attrs: {
        type: "button",
        role: "tab",
        id: `progress-tab-${def.id}`,
        "aria-selected": String(idx === 0),
        "aria-controls": `progress-panel-${def.id}`,
        tabindex: idx === 0 ? "0" : "-1"
      }
    });
    btn.dataset.tabId = def.id;
    btn.addEventListener("click", () => activateTab(def.id));
    btn.addEventListener("keydown", (ev) => {
      const last = tabDefs.length - 1;
      const nextIdx = {
        ArrowRight: idx === last ? 0 : idx + 1,
        ArrowLeft: idx === 0 ? last : idx - 1,
        Home: 0,
        End: last
      }[ev.key];
      if (nextIdx === undefined) return;
      ev.preventDefault();
      activateTab(tabDefs[nextIdx].id, true);
    });
    tabButtons.push(btn);
    tabBar.appendChild(btn);

    const panel = el("div", {
      class: "studio-tabpanel",
      attrs: { role: "tabpanel", id: `progress-panel-${def.id}`, "aria-labelledby": `progress-tab-${def.id}`, ...(idx !== 0 && { hidden: "" }) }
    });
    panels.set(def.id, panel);
  });

  container.appendChild(tabBar);
  const overviewPanel = panels.get("overview");
  const domainsPanel = panels.get("domains");
  const formatsPanel = panels.get("formats");
  container.append(overviewPanel, domainsPanel, formatsPanel);

  const confidenceText = (() => {
    if (avgConfidence == null) return "–";
    const threeStep = (avgConfidence + 1) / 2;
    const label = threeStep >= 2.5 ? "Sicher" : threeStep >= 1.6 ? "Mittel" : "Unsicher";
    return `${threeStep.toFixed(1)} / 3 (${label})`;
  })();

  const pathItems = allLearnableContent().filter((item) => certifications.includes(item.content.certification));
  const keyChanges = keyChangesOf(pathItems);
  const performance = computePerformance(activity, domains, keyChanges);
  const sum = (pick) => performance.reduce((value, domain) => value + pick(domain), 0);
  const firstTotal = sum((domain) => domain.tasks);
  const firstCorrect = sum((domain) => domain.firstCorrect);

  const changed = changedSinceAnswer(pathItems, activity);
  if (changed.length) overviewPanel.appendChild(renderChangedKeys(changed));

  const statsGrid = el("div", { class: "cockpit-grid" });
  statsGrid.appendChild(el("div", { class: "card" }, [
    el("h2", { text: "Leistung: Was du kannst" }),
    el("p", { text: firstTotal
      ? `Beim ersten Versuch richtig: ${firstCorrect} von ${firstTotal} Aufgaben (${Math.round(firstCorrect / firstTotal * 100)} %)`
      : "Beim ersten Versuch richtig: noch keine Antworten" }),
    el("p", { class: "item-hint", text: "Der erste Versuch sagt mehr aus als die Trefferquote, weil du die Aufgabe da noch nicht kennst." }),
    el("p", { text: accuracy != null ? `Trefferquote: ${accuracy} % (${correct} von ${total} Antworten richtig)` : "Trefferquote: noch keine Antworten" }),
    el("p", { text: `Durchschnittliche Sicherheit: ${confidenceText}` }),
    el("p", { text: `Durchschnittliche Bearbeitungszeit: ${formatDuration(avgTime)}` }),
    el("p", { class: "item-hint", text: `Vokabeln als Karteikarte kennengelernt: ${introducedCount}` })
  ]));

  // Fällige/überfällige Wiederholungen
  const today = todayISO();
  const due = dueForPath(certifications, today);
  const overdue = due.filter(({ progress }) => progress.nextReviewDate && progress.nextReviewDate < today).length;
  statsGrid.appendChild(el("div", { class: "card" }, [
    el("h2", { text: "Wiederholungen" }),
    el("p", { class: "big-number", text: String(due.length) }),
    el("p", { text: due.length === 1 ? "Inhalt ist fällig" : "Inhalte sind fällig" }),
    el("p", { class: "item-hint", text: overdue > 0 ? `Davon überfällig: ${overdue}` : "Nichts überfällig." })
  ]));
  overviewPanel.appendChild(statsGrid);

  // Zielerreichung Woche + Wochenrückblick
  const weekNumber = weeklyPlan.getCurrentWeekNumber(state.settings.startDate);
  const plan = activePlan();
  const planWeeks = weeklyPlan.planLength(plan, certification);
  const weekTarget = weeklyPlan.getWeekTarget(plan, weekNumber, certification);
  const weekActual = weeklyPlan.computeWeekActual(activity, state.settings.startDate, weekNumber, certifications);
  const monthNumber = weeklyPlan.getMonthForWeek(weekNumber, planWeeks);
  const milestone = weeklyPlan.getMonthMilestone(plan, monthNumber, certification);
  const weekWeakDomains = weeklyPlan.getWeekWeakDomains(activity, state.settings.startDate, weekNumber, certifications, domains);
  const reviewRatePercent =
    weekTarget && weekTarget.reviewsTarget > 0 ? Math.round((weekActual.reviews / weekTarget.reviewsTarget) * 100) : null;
  const recommendation = weeklyPlan.buildWeeklyRecommendation({ weekActual, weekTarget, weakDomains: weekWeakDomains });

  const weekGoalCard = el("div", { class: "card" });
  weekGoalCard.appendChild(el("h2", { text: `Aktivität in Woche ${weekNumber}: Soll und Ist` }));
  weekGoalCard.appendChild(el("p", { class: "item-hint", text: "Zeigt, ob du den Plan erfüllst. Wie gut du den Stoff beherrschst, steht unter „Leistung“." }));
  for (const [label, actual, target] of weeklyPlan.GOAL_METRICS) {
    if (weekTarget) {
      if (weekTarget[target] === 0 && weekActual[actual] === 0) {
        weekGoalCard.appendChild(el("p", { class: "item-hint soll-empty", text: `${label}: Kein Soll in dieser Woche` }));
      } else {
        weekGoalCard.appendChild(progressBar(targetPercent(weekActual[actual], weekTarget[target]), `${label} · ${weekActual[actual]}/${weekTarget[target]}`));
      }
    } else {
      weekGoalCard.appendChild(el("p", { text: `${label} · ${weekActual[actual]} diese Woche` }));
    }
  }
  overviewPanel.appendChild(weekGoalCard);

  const weekReviewCard = el("div", { class: "card" });
  weekReviewCard.appendChild(el("h2", { text: `Woche ${weekNumber}: Rückblick & Empfehlung` }));
  weekReviewCard.appendChild(el("p", {
    text: weekActual.accuracy != null
      ? `Trefferquote diese Woche: ${weekActual.accuracy} % aus ${weekActual.totalAnswers} Antworten`
      : "Trefferquote diese Woche: noch keine Antworten"
  }));
  weekReviewCard.appendChild(el("p", {
    text:
      reviewRatePercent != null
        ? `Wiederholungsquote: ${reviewRatePercent} % des Wochenziels erreicht (${weekActual.reviews}/${weekTarget.reviewsTarget} Wiederholungen)`
        : `Wiederholungen diese Woche: ${weekActual.reviews} (kein Soll)`
  }));
  if (weekWeakDomains.length > 0) {
    weekReviewCard.appendChild(el("p", { text: "Schwächste Themen diese Woche:" }));
    const list = el("ul");
    weekWeakDomains.slice(0, 3).forEach((w) => list.appendChild(el("li", { text: `${w.name}: ${w.accuracy} % (${w.total} Antworten)` })));
    weekReviewCard.appendChild(list);
  }
  weekReviewCard.appendChild(el("p", { class: "milestone" }, [el("strong", { text: "Empfehlung: " }), document.createTextNode(recommendation)]));
  weekReviewCard.appendChild(el("p", { class: "item-hint", text: "Wochenziel, Trefferquote und Themen-Abdeckung sind Lernindikatoren, keine Garantie für das Bestehen der Prüfung." }));
  overviewPanel.appendChild(weekReviewCard);

  // Lernreife: tatsächlich berechneter Indikator über alle Inhalte des aktiven Pfads.
  const readinessStats = summarizeActivity(activity, state.progressByContentId, keyChanges);
  const pathContent = allLearnableContent().filter((item) => certifications.includes(item.content.certification));
  const masteredCount = pathContent.filter((item) => readinessStats.consolidated.has(item.content.id)).length;
  const readinessPercent = pathContent.length ? Math.round((masteredCount / pathContent.length) * 100) : 0;
  overviewPanel.appendChild(el("div", { class: "card" }, [
    el("h2", { text: "Lernreife-Indikator" }),
    progressBar(readinessPercent, `Gefestigt: ${masteredCount}/${pathContent.length} Inhalte`),
    el("p", {
      class: "item-hint",
      text: "Gefestigt gilt ein Inhalt nach richtigen Antworten an zwei verschiedenen Kalendertagen seit dem letzten Fehler. Der Wert ist ein Lernindikator, keine Bestehensgarantie."
    })
  ]));

  // Tab 2: Domain-Abdeckung + Schwachpunktanalyse
  const all = allLearnableContent().filter((i) => certifications.includes(i.content.certification));
  const { answered, consolidated } = summarizeActivity(activity, state.progressByContentId, keyChanges);
  const domainCard = el("div", { class: "card" });
  domainCard.appendChild(el("div", { class: "card-head-row" }, [
    el("h2", { text: "Themen-Abdeckung (nach offizieller Gewichtung)" }),
    termHelp("Prüfungsthema", "Prüfungsthemen (englisch: exam domains) sind die offiziellen Themenbereiche der Prüfung. Der Prüfungsanteil zeigt, wie stark der Bereich im Exam Guide gewichtet ist.")
  ]));
  domainCard.appendChild(el("p", {
    class: "item-hint domain-coverage-legend",
    text: "Prüfungsanteil = Gewichtung im offiziellen Exam Guide. Bearbeitet = mindestens einmal geübt. Als gefestigt gilt eine Aufgabe nach richtigen Antworten an zwei verschiedenen Kalendertagen seit dem letzten Fehler."
  }));
  const sortedDomains = [...domains.values()]
    .filter((d) => certifications.includes(d.certification))
    .sort((a, b) => b.weightPercent - a.weightPercent)
    .map((domain) => ({ domain, items: all.filter((i) => i.content.examDomainId === domain.id) }))
    .filter(({ items }) => items.length > 0);

  const renderCoverageBar = ({ domain, items }) => {
    const attempted = items.filter((i) => answered.has(i.content.id)).length;
    const mastered = items.filter((i) => consolidated.has(i.content.id)).length;
    const pct = Math.round((mastered / items.length) * 100);
    const row = el("div", { class: "domain-coverage-item" });
    row.appendChild(el("div", { class: "domain-coverage-head" }, [
      el("span", { class: "domain-coverage-name", text: domain.name }),
      el("span", { class: "meta-pill domain-weight-pill", text: `Prüfungsanteil: ${domain.weightPercent} %` })
    ]));
    row.appendChild(el("p", {
      class: "domain-coverage-stats",
      text: `Bearbeitet: ${attempted}/${items.length} · Gefestigt (an 2 Tagen richtig): ${mastered}/${items.length} (${pct} %)`
    }));
    const bar = progressBar(pct);
    const track = bar.querySelector(".progress-bar-track");
    track?.setAttribute("aria-label", `${domain.name}: ${mastered} von ${items.length} gefestigt (${pct} %), Prüfungsanteil ${domain.weightPercent} %`);
    row.appendChild(bar);
    return row;
  };

  sortedDomains.slice(0, 4).forEach((entry) => domainCard.appendChild(renderCoverageBar(entry)));
  if (sortedDomains.length > 4) {
    const more = el("details", { class: "domain-more" }, [
      el("summary", { text: `Weitere ${sortedDomains.length - 4} Prüfungsthemen anzeigen` })
    ]);
    sortedDomains.slice(4).forEach((entry) => more.appendChild(renderCoverageBar(entry)));
    domainCard.appendChild(more);
  }
  domainsPanel.appendChild(domainCard);

  domainsPanel.appendChild(renderPatterns(computePatternStats(activity, pathItems, keyChanges), ctx));
  if (performance.length) domainsPanel.appendChild(renderPerformance(performance, domains));

  // Schwachpunktanalyse (direkt anklickbar zum gezielten Üben)
  const weakCard = el("div", { class: "card" });
  weakCard.appendChild(el("h2", { text: "Schwachpunktanalyse" }));
  const { weak, practiced } = computeWeakDomains(activity, domains);

  if (weak.length === 0) {
    weakCard.appendChild(el("p", {
      class: "item-hint",
      text: practiced.length > 0
        ? "Alle bisher geübten Themen liegen bei mindestens 80 % Trefferquote. Aktuell kein Schwachpunkt erkannt."
        : "Noch nicht genug Daten für eine Schwachpunktanalyse (mindestens 3 Antworten pro Thema nötig)."
    }));
  } else {
    const list = el("ul", { class: "weak-links-list" });
    weak.forEach((w) => {
      const btn = el("button", {
        class: "weak-link-btn",
        text: `${w.name} üben: ${w.accuracy} % aus ${w.total} Antworten`,
        attrs: { type: "button" }
      });
      btn.addEventListener("click", () => ctx.navigate(`#/quiz?domain=${encodeURIComponent(w.id)}`));
      list.appendChild(el("li", {}, [btn]));
    });
    weakCard.appendChild(list);
  }
  domainsPanel.appendChild(weakCard);

  // Tab 3: Formate & Monatsmeilenstein
  const formats = el("div", { class: "card" }, [el("h2", { text: "Fortschritt je Übungsformat" })]);
  for (const [title, types] of [
    ["Vokabel im Kontext", ["vocabulary"]],
    ["Definitions-Matching", ["definition"]],
    ["Szenario und Reading", ["readingPassage", "question"]]
  ]) {
    const items = all.filter((item) => types.includes(item.contentType));
    const done = items.filter((item) => answered.has(item.content.id)).length;
    formats.appendChild(progressBar(done / Math.max(1, items.length) * 100, `${title} · ${done}/${items.length} bearbeitet`));
  }
  formatsPanel.appendChild(formats);

  const monthly = weeklyPlan.computeMilestoneProgress(
    plan, activity, state.settings.startDate, monthNumber, certification, certifications
  );
  const milestoneCard = el("div", { class: "card" });
  milestoneCard.appendChild(el("h2", { text: `${weeklyPlan.periodLabel(monthNumber, planWeeks)} · kumulierter Stand zum Meilenstein` }));
  const goal = weeklyPlan.getMonthGoal(plan, monthNumber, certification);
  const examResults = readExamResults().filter((result) => result.path === certification);
  if (goal) {
    const since = weeklyPlan.periodStart(state.settings.startDate, monthNumber, planWeeks);
    milestoneCard.append(...renderGoal(goal, goalResult(goal, { results: examResults, activity, path: certification, since }), ctx));
  }
  if (milestone) milestoneCard.appendChild(el("p", { class: "milestone", text: milestone }));
  milestoneCard.appendChild(el("h3", { text: "Aktivität" }));
  for (const [label, actual, target] of weeklyPlan.GOAL_METRICS) {
    if (monthly.target[target] === 0 && monthly.actual[actual] === 0) {
      milestoneCard.appendChild(el("p", { class: "item-hint soll-empty", text: `${label}: Kein Soll in diesem ${planWeeks < 12 ? "Abschnitt" : "Monat"}` }));
    } else {
      milestoneCard.appendChild(progressBar(targetPercent(monthly.actual[actual], monthly.target[target]), `${label} · ${monthly.actual[actual]}/${monthly.target[target]}`));
    }
  }
  formatsPanel.append(milestoneCard, renderExamHistory(examResults));
}

const GOAL_TEXTS = {
  practice: { where: "bei Übungsfragen", open: "Gezielt üben öffnen", mode: "practice" },
  mini: { where: "im Tempotraining", open: "Tempotraining öffnen", mode: "mini" },
  foundations: { where: "in der Vollprüfung Foundations", open: "Vollprüfung öffnen", mode: "full" },
  administrator: { where: "in der Vollprüfung Administrator", open: "Vollprüfung öffnen", mode: "full" }
};
const resultDate = ({ ts }) => formatDateDE(todayISO(new Date(ts)));

/** Ziel des Meilensteins neben dem letzten Ergebnis. Ohne Ergebnis führt ein Knopf zur passenden Übungsart. */
function renderGoal({ type, percent, certification }, result, ctx) {
  const { where, open, mode } = GOAL_TEXTS[type];
  const target = `Ziel: ${percent} % ${certification ? `bei ${certLabel(certification)}-Übungsfragen` : where}`;
  if (!result) {
    return [
      el("p", { class: "milestone-goal", text: `${target} · Noch kein Ergebnis` }),
      el("button", {
        class: "secondary-btn", text: open, attrs: { type: "button" },
        on: { click: () => ctx.navigate(`#/quiz?mode=${mode}`) }
      })
    ];
  }
  const current = type === "practice"
    ? `bisher ${result.percent} % aus ${result.answers} ${result.answers === 1 ? "Antwort" : "Antworten"}`
    : `zuletzt ${result.percent} % am ${resultDate(result)}`;
  return [el("p", { class: "milestone-goal", text: `${target} · ${current}` })];
}

/** Die letzten zehn Prüfungen des Lernpfads. */
function renderExamHistory(results) {
  const line = (result) => {
    const { label, passing } = examConfig(result.type, state.content.exams);
    const score = `${result.percent} % (${result.correct} von ${result.total})`;
    const limit = passing == null ? ""
      : `Bestehensgrenze ${passing} % ${examPassed(result.correct, result.total, passing) ? "erreicht" : "nicht erreicht"}`;
    return el("li", { text: [resultDate(result), label, score, limit].filter(Boolean).join(" · ") });
  };
  return el("section", { class: "card", attrs: { "aria-labelledby": "exam-history-title" } }, [
    el("h2", { text: "Deine Prüfungen", attrs: { id: "exam-history-title" } }),
    results.length
      ? el("ul", { class: "exam-history" }, results.slice(0, 10).map(line))
      : el("p", { class: "item-hint", text: "Noch keine Prüfung abgegeben." }),
    el("p", { class: "item-hint", text: "Ergebnisse sind ein Lernindikator, keine Bestehensgarantie. Prüfungen vor Version 2.1 fehlen hier, weil nur ihre Antworten gespeichert wurden." })
  ]);
}

/** Leistung je Prüfungsthema, das wichtigste Thema zuerst. */
/** Wie gut klappt es je Frageart, und wo scheitert es am Englisch? */
function renderPatterns(stats, ctx) {
  const statsText = ({ practised, rated, firstCorrect, languageSlips }) => !practised ? "Noch nicht geübt" : [
    `${practised} geübt`,
    rated && `${firstCorrect} von ${rated} beim ersten Mal richtig`,
    languageSlips && `${languageSlips}-mal am Englisch gescheitert`
  ].filter(Boolean).join(", ");
  return el("div", { class: "card" }, [
    el("h2", { text: "Fragearten" }),
    el("p", { class: "item-hint", text: "Prüfungsfragen sind nach wenigen Mustern gebaut. Wer das Muster erkennt, liest die Frage schneller und sicherer." }),
    el("ul", { class: "pattern-list" }, stats.map((entry) => {
      const { label } = PATTERNS.find(({ id }) => id === entry.id);
      return el("li", {}, [
        el("div", {}, [el("strong", { text: label }), el("p", { text: statsText(entry) })]),
        el("button", {
          class: "secondary-btn",
          text: "Gezielt üben",
          attrs: { type: "button", "aria-label": `Gezielt üben: ${label}` },
          on: { click: () => ctx.navigate(`#/quiz?pattern=${entry.id}`) }
        })
      ]);
    }))
  ]);
}

function renderPerformance(performance, domains) {
  const weight = ({ id }) => domains.get(id)?.weightPercent ?? 0;
  const errorText = ({ confident, language, other }) => [
    confident && `${confident} sicher, aber falsch`,
    language && `${language} am Englisch gescheitert`,
    other && `${other} ${other === 1 ? "sonstiger" : "sonstige"}`
  ].filter(Boolean).join(", ") || "keine";
  return el("div", { class: "card" }, [
    el("h2", { text: "Leistung je Thema" }),
    el("p", { class: "item-hint", text: "„Sicher, aber falsch“ kommt am nächsten Tag wieder, wenn möglich zusammen mit einer neuen Aufgabe zum selben Thema." }),
    ...[...performance].sort((a, b) => weight(b) - weight(a)).map((domain) => el("section", { class: "domain-performance" }, [
      el("h3", { text: domain.name, attrs: { lang: "en" } }),
      el("dl", { class: "session-plan-list" }, [
        ["Erster Versuch richtig", !domain.tasks ? "noch keine ganze Aufgabe beantwortet" : `${domain.firstCorrect} von ${domain.tasks} Aufgaben (${Math.round(domain.firstCorrect / domain.tasks * 100)} %)`],
        ["Unsicher, aber richtig", `${domain.unsureHits} ${domain.unsureHits === 1 ? "Antwort" : "Antworten"}`],
        ["Fehler", errorText(domain.errors)],
        ["Zuletzt wiederholt", domain.lastReview ? formatDateDE(todayISO(new Date(domain.lastReview))) : "noch nicht"]
      ].map(([label, text]) => el("div", {}, [el("dt", { text: label }), el("dd", { text })])))
    ]))
  ]);
}

/** Frühere Antworten auf eine inzwischen korrigierte Lösung sagen nichts über den Wissensstand aus. */
function renderChangedKeys(changed) {
  const one = changed.length === 1;
  const done = "Vorgemerkt. Du bekommst sie in einer der nächsten Lerneinheiten.";
  const marked = changed.every(({ content }) => state.progressByContentId.get(content.id)?.flag === "later");
  const status = el("p", { text: marked ? done : "", attrs: { role: "status", tabindex: "-1" } });
  const button = el("button", {
    class: "secondary-btn",
    text: one ? "Aufgabe vormerken" : "Aufgaben vormerken",
    attrs: { type: "button" },
    on: {
      click: async () => {
        try {
          await markManyForReview(changed);
          button.hidden = true;
          status.textContent = done;
          status.focus();
        } catch {
          status.textContent = "Das Vormerken hat nicht geklappt. Versuche es noch einmal.";
        }
      }
    }
  });
  return el("section", { class: "card", attrs: { "aria-labelledby": "changed-keys-title" } }, [
    el("h2", { text: "Korrigierte Lösungen", attrs: { id: "changed-keys-title" } }),
    el("p", { text: `Bei ${one ? "einer Aufgabe" : `${changed.length} Aufgaben`}, die du schon beantwortet hast, war die hinterlegte Lösung falsch oder ungenau und wurde korrigiert. Deine früheren Antworten darauf zählen nicht mehr bei den ersten Versuchen und der Leistung je Thema.` }),
    el("details", { class: "text-details" }, [
      el("summary", { text: one ? "Aufgabe ansehen" : "Aufgaben ansehen" }),
      el("ul", {}, changed.map(({ content }) => el("li", {
        text: content.questionText || content.questions?.[0]?.text || content.term, attrs: { lang: "en" }
      })))
    ]),
    marked ? null : button,
    status
  ]);
}

function averageOf(activity, key) {
  const values = activity.map((event) => event[key]).filter(Number.isFinite);
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

function targetPercent(actual, target) {
  return target > 0 ? actual / target * 100 : actual > 0 ? 100 : 0;
}
