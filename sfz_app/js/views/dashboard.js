// views/dashboard.js — Startseite mit Tagesaktion, Wochen-Soll/Ist, Fortschritt und Schwachpunkten.

import { state, activePlan, allLearnableContent, domainMap, pathCertifications, refreshLearningData } from "../state.js";
import { dueForPath, summarizeActivity, computeWeakDomains } from "../learning.js";
import { buildQueue, describeQueue, minutesFor } from "../dailyQueue.js";
import * as weeklyPlan from "../weeklyPlan.js";
import { el, clear, progressBar, pathLabel, certLabel, termHelp, todayISO, formatDateDE, startLogo } from "../utils.js";

import { dailyDraftKey, readDailyDraft, readDraft, writeDraft } from "../sessionDrafts.js";
import { restartTour } from "../tourSteps.js";
import { readAutoBackupStatus, writeBackupNow } from "../autoBackup.js";
import { backupReminderDue, readLastExport, requestPersistentStorage } from "../backupReminder.js";

export async function render(container, ctx) {
  clear(container);

  await refreshLearningData();
  if (ctx.signal.aborted) return;
  const certification = state.settings.certificationPath;
  const certifications = pathCertifications(certification);
  const dailyDraft = readDailyDraft(todayISO(), certification, allLearnableContent());
  const due = dueForPath(certifications);
  const dueCount = due.length;

  const weekNumber = weeklyPlan.getCurrentWeekNumber(state.settings.startDate);
  const plan = activePlan();
  const weekTarget = weeklyPlan.getWeekTarget(plan, weekNumber, certification);
  const planStatus = weeklyPlan.withBacklog(
    weeklyPlan.computePlanStatus(plan, state.activity, state.settings.startDate, certification, certifications),
    minutesFor(due),
    state.settings.dailySessionMinutesTarget
  );

  const all = allLearnableContent().filter((i) => certifications.includes(i.content.certification));
  const pathActivity = state.activity.filter((a) => certifications.includes(a.certification));
  const { answered } = summarizeActivity(pathActivity, state.progressByContentId);
  const scoredCount = pathActivity.filter((a) => typeof a.correct === "boolean").length;
  const coldStart = scoredCount === 0;

  container.appendChild(el("div", { class: "view-header-row" }, [
    el("h1", { text: "Heute" }),
    weekLine(weekTarget ? `Woche ${weekNumber}/${weeklyPlan.planLength(plan, certification)}` : `Woche ${weekNumber}`)
  ]));

  if (coldStart) {
    container.appendChild(withLogo(renderColdStartHero(ctx, { weekTarget, dailyDraft })));
    container.append(...renderSessionPlan(dailyDraft, dueCount));
  } else {
    container.appendChild(withLogo(renderHero(ctx, {
      weekTarget, dueCount, pathActivity, scoredCount, dailyDraft
    })));
    container.append(...renderSessionPlan(dailyDraft, dueCount));
    container.appendChild(renderCockpit({ certifications, all, answered, dueCount }));
  }

  if (!coldStart) requestPersistentStorage();
  const autoBackup = readAutoBackupStatus();
  if (autoBackup && autoBackup.state !== "ok") {
    container.appendChild(renderBackupPaused(autoBackup));
  } else if (backupReminderDue(state.activity, readLastExport())) {
    container.appendChild(renderBackupReminder(ctx));
  }

  // Pfad und Planstatus sind Kontext, nicht die Hauptaktion: unter der Tageseinheit.
  container.appendChild(el("div", { class: "dashboard-banner-row dashboard-meta-row" }, [
    el("p", { class: "active-path-banner", text: `Aktiver Lernpfad: ${pathLabel(certification)}` }),
    el("p", { class: `plan-status-pill plan-status-${planStatus.status}`, text: planStatus.label }),
    planStatus.status === "backlog"
      ? el("p", { class: "plan-status-hint", text: "Die App bringt gerade weniger Neues, bis du aufgeholt hast. Eine zweite Runde am Tag hilft." })
      : null
  ]));
  container.appendChild(footerLinks(ctx));
}

/** Planwoche und, falls eingetragen, die Zeit bis zur Prüfung. */
function weekLine(weekText) {
  const countdown = weeklyPlan.examCountdown(state.settings.examDate);
  if (!countdown || countdown.days > 0) {
    return el("p", { class: "dashboard-week", text: [weekText, countdown?.text].filter(Boolean).join(" · ") });
  }
  if (countdown.days === 0) return el("p", { class: "dashboard-week", text: countdown.text });
  return el("p", { class: "dashboard-week" }, [
    document.createTextNode(`${countdown.text}. `),
    el("a", { text: "Termin ändern", attrs: { href: "#/settings" } })
  ]);
}

function renderBackupReminder(ctx) {
  return el("section", { class: "card", attrs: { "aria-label": "Sicherung" } }, [
    el("p", { text: "Dein Lernstand liegt nur in diesem Browser. Die letzte Sicherung ist über eine Woche her oder fehlt noch." }),
    el("button", {
      class: "secondary-btn",
      text: "Jetzt sichern",
      attrs: { type: "button" },
      on: { click: () => ctx.navigate("#/settings") }
    })
  ]);
}

/** Der Browser kann die Ordner-Erlaubnis nach einem Neustart zurücknehmen. Ein Klick erneuert sie. */
function renderBackupPaused({ state: reason }) {
  const reasonText = {
    permission: "Automatische Sicherung ist angehalten: Der Browser braucht wieder deine Erlaubnis für den Ordner.",
    error: "Automatische Sicherung ist angehalten: Die letzte Sicherung konnte nicht geschrieben werden. Prüfe, ob der Ordner noch vorhanden ist."
  };
  const text = el("p", { text: reasonText[reason], attrs: { role: "status" } });
  const card = el("section", { class: "card", attrs: { "aria-label": "Sicherung" } }, [
    text,
    el("button", {
      class: "secondary-btn",
      text: "Sicherung fortsetzen",
      attrs: { type: "button" },
      on: {
        click: async (event) => {
          const button = event.currentTarget;
          const status = await writeBackupNow({ ask: true });
          if (status?.state === "ok") {
            text.textContent = "Dein Lernstand ist wieder gesichert.";
            button.remove();
          } else {
            text.textContent = status ? reasonText[status.state] : "Der Ordner ist nicht mehr gemerkt. Wähle ihn in den Einstellungen neu aus.";
          }
        }
      }
    })
  ]);
  return card;
}

// ---------- Tagesfokus ----------

/** Setzt das Logo links neben den Inhalt der Hauptkarte. */
function withLogo(card) {
  const content = el("div", { class: "dashboard-hero-content" });
  content.append(...card.childNodes);
  card.append(startLogo(), content);
  return card;
}

function appendDraftResumeControls(card, ctx, dailyDraft, defaultLabel) {
  const resumable = Boolean(dailyDraft);
  const heroBtn = el("button", {
    class: "primary-btn hero-btn",
    text: resumable ? "Einheit fortsetzen" : defaultLabel,
    attrs: { type: "button" }
  });
  heroBtn.addEventListener("click", () => ctx.navigate("#/learn"));
  const actions = el("div", { class: "dashboard-hero-actions" }, [heroBtn]);

  if (dailyDraft?.isPreviousDay) {
    actions.appendChild(el("button", {
      class: "secondary-btn",
      text: "Für heute neu starten",
      attrs: { type: "button" },
      on: {
        click: () => {
          // Ein anderer Tab kann inzwischen neu gestartet haben: Dessen Einheit wird fortgesetzt, nicht ersetzt.
          const key = dailyDraftKey(dailyDraft.path);
          const latest = readDraft(key);
          if (latest?.sessionId === dailyDraft.sessionId && latest?.revision === dailyDraft.revision) writeDraft(key, null);
          ctx.navigate("#/learn");
        }
      }
    }));
  }
  actions.appendChild(el("button", {
    class: "secondary-btn",
    text: "Tutorial ansehen",
    attrs: { type: "button", "data-tour": "tutorial" },
    on: {
      click: () => {
        restartTour();
        ctx.navigate("#/dashboard");
      }
    }
  }));
  card.appendChild(actions);

  if (dailyDraft) {
    const position = `Aufgabe ${dailyDraft.index + 1} von ${dailyDraft.queue.length}`;
    card.appendChild(el("p", {
      class: "item-hint dashboard-draft-hint",
      text: dailyDraft.isPreviousDay
        ? `Pausierte Einheit vom ${formatDateDE(dailyDraft.date)} · ${position}`
        : `Weiter bei ${position}`
    }));
  }
}

function renderHero(ctx, { weekTarget, dueCount, pathActivity, scoredCount, dailyDraft }) {
  const heroCard = el("section", { class: "card dashboard-hero-card", attrs: { "aria-label": "Tagesfokus" } });
  heroCard.appendChild(el("h2", { text: "Tagesfokus" }));
  heroCard.appendChild(el("p", { class: "dashboard-focus-text", text: weekTarget?.focus ?? "Nach dem Lernplan" }));

  const defaultLabel = dueCount === 0
    ? "Neue Inhalte üben"
    : `Heutige Einheit starten (${dueCount} fällig)`;
  appendDraftResumeControls(heroCard, ctx, dailyDraft, defaultLabel);

  const { weak, practiced } = computeWeakDomains(pathActivity, domainMap());
  if (weak.length > 0) {
    const topWeak = weak[0];
    const focusBtn = el("button", {
      class: "secondary-btn dashboard-focus-btn",
      text: "Gezielt üben",
      attrs: { type: "button" }
    });
    focusBtn.addEventListener("click", () => ctx.navigate(`#/quiz?domain=${encodeURIComponent(topWeak.id)}`));
    heroCard.appendChild(el("div", { class: "dashboard-focus" }, [
      el("p", {
        class: "item-hint dashboard-focus-metric",
        text: `Schwachpunkt: ${topWeak.name} · ${topWeak.accuracy} % Trefferquote aus ${topWeak.total} Antworten`
      }),
      focusBtn
    ]));
  } else if (practiced.length > 0) {
    heroCard.appendChild(el("p", {
      class: "item-hint dashboard-unlock-hint",
      text: "Alle bisher geübten Themen liegen bei mindestens 80 % Trefferquote."
    }));
  } else {
    const remaining = Math.max(0, 3 - scoredCount);
    heroCard.appendChild(el("p", {
      class: "item-hint dashboard-unlock-hint",
      text: remaining > 0
        ? `Noch ${remaining} beantwortete Frage${remaining === 1 ? "" : "n"} bis zur Schwachpunktanalyse.`
        : "Beantworte mindestens 3 Fragen zu einem Thema für die Schwachpunktanalyse."
    }));
  }
  return heroCard;
}

function renderColdStartHero(ctx, { weekTarget, dailyDraft }) {
  const card = el("section", {
    class: "card dashboard-hero-card",
    attrs: { "aria-label": "Erste Einheit" }
  });
  card.appendChild(el("h2", { text: dailyDraft ? "Deine Einheit ist pausiert" : "Starte mit einer kurzen Runde" }));
  if (weekTarget) card.appendChild(el("p", { class: "dashboard-focus-text", text: weekTarget.focus }));
  appendDraftResumeControls(card, ctx, dailyDraft, "Erste Einheit starten");
  return card;
}

// ---------- Vorschau der nächsten Einheit ----------

/** Umfang, Zeit und Inhalte der Einheit, die der Startknopf öffnet. Ohne Aufgaben entfällt die Karte. */
function renderSessionPlan(dailyDraft, dueCount) {
  const queue = dailyDraft ? dailyDraft.queue.slice(dailyDraft.index) : buildQueue();
  const plan = describeQueue(queue, state.progressByContentId);
  if (!plan.total) return [];
  const repeats = plan.repeats
    ? `${plan.repeats} ${plan.repeats === 1 ? "Aufgabe" : "Aufgaben"}${dueCount > plan.repeats ? ` von ${dueCount} fälligen` : ""}`
    : "Keine fällig";
  const rows = [
    ["Wiederholungen", repeats],
    ["Neue Vokabeln", plan.vocabulary.join(", "), "en"],
    ["Neue Definitionen", plan.definitions.join(", "), "en"],
    ["Neue Fragen", plan.questions ? `${plan.questions} ${plan.questions === 1 ? "Prüfungsfrage" : "Prüfungsfragen"}` : ""],
    ["Neue Lesetexte", plan.readings ? `${plan.readings} mit Fragen` : ""]
  ].filter(([, text]) => text);
  return [el("section", { class: "card session-plan", attrs: { "aria-labelledby": "session-plan-title" } }, [
    el("div", { class: "card-head-row" }, [
      el("h2", { text: dailyDraft ? "Das kommt noch" : "Das steckt in der Einheit", attrs: { id: "session-plan-title" } }),
      el("p", { class: "session-plan-size", text: `${plan.total} ${plan.total === 1 ? "Aufgabe" : "Aufgaben"}, rund ${plan.minutes} Minuten` })
    ]),
    el("dl", { class: "session-plan-list" }, rows.map(([label, text, lang]) => el("div", {}, [
      el("dt", { text: label }),
      el("dd", { text, attrs: lang ? { lang } : {} })
    ])))
  ])];
}

// ---------- Status-Reihe ----------

function renderCockpit({ certifications, all, answered, dueCount }) {
  const statusGrid = el("div", { class: "cockpit-grid" });

  const dueCard = el("div", { class: "card" });
  dueCard.appendChild(el("div", { class: "card-head-row" }, [
    el("h2", { text: "Fällige Wiederholungen" }),
    termHelp("SM-2", "SM-2 ist ein einfacher Abstandsalgorithmus: richtig beantwortete Inhalte werden in größeren Abständen wiederholt, falsche Antworten kommen schnell zurück.")
  ]));
  if (dueCount > 0) {
    dueCard.append(
      el("p", { class: "big-number", text: String(dueCount) }),
      el("p", { class: "big-number-label", text: dueCount === 1 ? "Inhalt fällig heute" : "Inhalte fällig heute" }),
      el("p", { class: "item-hint", text: "Diese Inhalte stehen nach SM-2 (Abstandslernen) zur Wiederholung an." })
    );
  } else {
    dueCard.append(
      el("p", { class: "due-clear", text: "Nichts fällig" }),
      el("p", { class: "item-hint", text: "Gute Gelegenheit für neue Inhalte aus deinem Lernplan." })
    );
  }
  statusGrid.appendChild(dueCard);

  const overviewCard = el("div", { class: "card" });
  overviewCard.appendChild(el("div", { class: "card-head-row" }, [
    el("h2", { text: "Abdeckung nach Pfad & Englisch-Niveau" }),
    termHelp("Englisch-Niveau", "B1 ist Grundlagenenglisch, B2 sind komplexere Szenariofragen. Die Stufen beziehen sich auf das Leseverständnis, nicht auf dein Salesforce-Wissen.")
  ]));
  for (const cert of certifications) {
    const items = all.filter((item) => item.content.certification === cert);
    const count = items.filter((item) => answered.has(item.content.id)).length;
    overviewCard.appendChild(progressBar(count / Math.max(1, items.length) * 100, `${certLabel(cert)} · ${count}/${items.length} bearbeitet`));
  }
  ["B1", "B2"].forEach((cefr) => {
    const items = all.filter((i) => i.content.cefr === cefr);
    const attempted = items.filter((i) => answered.has(i.content.id)).length;
    const pct = items.length ? (attempted / items.length) * 100 : 0;
    const bar = progressBar(pct, `Englisch ${cefr}: ${attempted}/${items.length} bearbeitet`);
    if (cefr === "B2") bar.classList.add("progress-bar-b2");
    overviewCard.appendChild(bar);
  });
  statusGrid.appendChild(overviewCard);
  return statusGrid;
}

// ---------- Fußzeile ----------

function footerLinks(ctx) {
  return el("div", { class: "dashboard-footer-links" }, [
    el("a", {
      class: "dashboard-footer-link",
      text: "Wochenplan, Schwachpunkte & Prüfungsthemen ansehen",
      attrs: { href: "#/progress" },
      on: {
        click: (ev) => {
          if (ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
          ev.preventDefault();
          ctx.navigate("#/progress");
        }
      }
    }),
    el("a", {
      class: "dashboard-footer-link",
      text: "Leitfaden: Prüfungsenglisch",
      attrs: { href: "#/exam-english" },
      on: {
        click: (ev) => {
          if (ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
          ev.preventDefault();
          ctx.navigate("#/exam-english");
        }
      }
    })
  ]);
}
