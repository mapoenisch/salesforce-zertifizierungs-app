// views/learn.js — Tägliche Lerneinheit: fällige Wiederholungen, neue Vokabeln, Matching, Reading, Abschluss.

import { state, allLearnableContent, pathCertifications, refreshLearningData } from "../state.js";
import { markForReview, unmarkForReview, saveAnswers } from "../learning.js";
import { buildQueue } from "../dailyQueue.js";
import { writeBackupNow } from "../autoBackup.js";
import { renderItem } from "../itemRenderer.js";
import { openExamEnglishModal } from "./examEnglish.js";
import { el, clear, shuffle, focusContent, createSessionChrome, todayISO, formatDateDE, setMarkLabel } from "../utils.js";
import { dailyDraftKey, dailySubmissionId, newSessionId, readDailyDraft, readDraft, writeDraft } from "../sessionDrafts.js";
import { readDonePracticeTaskIds, setPracticeTaskDone } from "../practiceTasks.js";

export async function render(container, ctx) {
  clear(container);
  container.appendChild(el("h1", { text: "Heutige Einheit" }));

  await refreshLearningData();
  if (ctx.signal.aborted) return;
  const today = todayISO();
  const activePath = state.settings.certificationPath;
  const draftKey = dailyDraftKey(activePath);
  const resumed = readDailyDraft(today, activePath, allLearnableContent());
  const firstQueue = resumed ? resumed.queue : buildQueue();
  if (firstQueue.length === 0) {
    writeDraft(draftKey, null);
    const budgetBlocked = !resumed && buildQueue(999).length > 0;
    if (budgetBlocked) {
      const budgetCard = el("div", { class: "card" }, [
        el("h2", { text: "Zeitbudget zu knapp für die heutige Einheit" }),
        el("p", {
          class: "item-hint",
          text: `Dein Tagesziel von ${state.settings.dailySessionMinutesTarget} Minuten reicht nicht für die fälligen oder neuen Inhalte. Es gibt aber passende Aufgaben, nur außerhalb des Zeitfilters.`
        })
      ]);
      const actions = el("div", { class: "quiz-actions" }, [
        el("button", {
          class: "primary-btn", text: "Zeitbudget anpassen", attrs: { type: "button" },
          on: { click: () => ctx.navigate("#/settings") }
        }),
        el("button", {
          class: "secondary-btn", text: "Ohne Zeitfilter üben", attrs: { type: "button" },
          on: { click: () => ctx.navigate("#/quiz") }
        })
      ]);
      budgetCard.appendChild(actions);
      container.appendChild(budgetCard);
      focusContent(budgetCard.querySelector("h2"), { page: true });
      return;
    }
    container.appendChild(el("p", { text: "Für heute gibt es nichts Neues oder Fälliges. Schau später wieder vorbei, oder übe frei unter „Üben & Testen“." }));
    return;
  }

  const chrome = createSessionChrome({
    onOpenRef: (btn) => openExamEnglishModal(btn, "Zurück zur Lerneinheit")
  });
  let previousDayBanner = null;
  if (resumed?.isPreviousDay) {
    const freshBtn = el("button", {
      class: "secondary-btn session-ref-btn",
      text: "Für heute neu starten",
      attrs: { type: "button" }
    });
    freshBtn.addEventListener("click", () => {
      checkpoint = null;
      writeDraft(draftKey, null);
      render(container, ctx);
    });
    previousDayBanner = el("div", { class: "card resume-previous-banner" }, [
      el("p", {
        class: "resume-previous-text",
        text: `Pausierte Einheit vom ${formatDateDE(resumed.date)} fortgesetzt.`
      }),
      freshBtn
    ]);
    container.appendChild(previousDayBanner);
  }
  container.appendChild(chrome.statusBar);
  container.appendChild(chrome.sessionTrack);

  const itemHost = el("div");
  container.appendChild(itemHost);

  const toolbar = el("div", { class: "quiz-toolbar session-toolbar-bottom" });
  const laterBtn = el("button", {
    class: "secondary-btn",
    text: "Vormerken",
    attrs: { type: "button", "aria-pressed": "false" }
  });
  const pauseBtn = el("button", { class: "secondary-btn", text: "Pausieren", attrs: { type: "button" } });
  const stopBtn = el("button", { class: "secondary-btn", text: "Einheit beenden", attrs: { type: "button" } });
  toolbar.append(laterBtn, pauseBtn, stopBtn);
  container.appendChild(toolbar);

  const status = el("p", { class: "quiz-setup-status", attrs: { role: "status" } });
  const draftStatus = el("p", { class: "quiz-setup-status", attrs: { role: "status" } });
  container.append(status, draftStatus);

  const activeSince = performance.now();
  const precedingMs = Number.isFinite(resumed?.elapsedMs)
    ? resumed.elapsedMs
    : Math.max(0, Date.now() - (resumed?.sessionStartedAt ?? Date.now()));
  const elapsedMs = () => precedingMs + performance.now() - activeSince;
  const cumulative = resumed?.cumulative ?? {
    total: 0, scored: 0, correct: 0, introduced: 0, byType: {}, rounds: resumed ? 1 : 0
  };
  const ownerId = newSessionId();
  let checkpoint;
  window.addEventListener("pagehide", () => checkpoint?.(), { signal: ctx.signal });
  ctx.signal.addEventListener("abort", () => checkpoint?.(), { once: true });

  async function runRound(queue, saved) {
    if (!saved) cumulative.rounds += 1;
    const sessionId = saved?.sessionId ?? newSessionId();
    const queueIds = queue.map((item) => ({ id: item.content.id, introMode: Boolean(item.introMode) }));
    toolbar.hidden = false;
    chrome.setHidden(false);
    let index = saved?.index ?? 0;
    let itemDraft = saved?.itemDraft ?? {};
    let itemElapsed = null;
    let lastStoredRevision = saved?.revision ?? 0;
    let initialized = false;
    let superseded = false;

    function isOutdated() {
      const latest = readDraft(draftKey);
      if (!initialized) {
        if (saved) {
          // Erst die gespeicherte Version vergleichen. Die neue ID gilt ab dem ersten Schreiben.
          return !latest || latest.sessionId !== saved.sessionId || (latest.revision ?? 0) !== lastStoredRevision;
        }
        return false;
      }
      return !latest || latest.sessionId !== sessionId || latest.ownerId !== ownerId ||
        (latest.revision ?? 0) !== lastStoredRevision;
    }

    function markSuperseded(message = "Diese Lerneinheit wird bereits in einem anderen Tab fortgesetzt oder wurde beendet.") {
      if (superseded) return;
      superseded = true;
      checkpoint = null;
      toolbar.hidden = true;
      previousDayBanner?.remove();
      showSaveError(itemHost, () => ctx.navigate("#/learn"), () => ctx.navigate("#/dashboard"), message);
    }

    window.addEventListener("storage", (event) => {
      if (event.key === draftKey && !superseded && isOutdated()) {
        markSuperseded();
      }
    }, { signal: ctx.signal });

    function persistProgress() {
      if (superseded || isOutdated()) {
        markSuperseded("Der Entwurf ist in diesem Tab nicht mehr aktuell. Lade die Lerneinheit neu.");
        return false;
      }
      // Aktive Bearbeitungszeit des offenen Items mitspeichern, damit eine Pause die
      // gemessene Zeit nicht verkürzt.
      if (itemElapsed && !itemDraft.responseTimeMs) {
        itemDraft = { ...itemDraft, elapsedMs: itemElapsed() };
      }
      const nextRevision = lastStoredRevision + 1;
      const stored = writeDraft(draftKey, {
        date: today,
        startedDate: saved?.startedDate || saved?.date || today,
        path: activePath,
        contentVersion: state.content?.manifest?.contentVersion || null,
        sessionId,
        ownerId,
        revision: nextRevision,
        queueIds,
        index,
        cumulative,
        elapsedMs: elapsedMs(),
        itemDraft
      });
      if (stored) {
        lastStoredRevision = nextRevision;
        initialized = true;
      }
      draftStatus.textContent = stored ? "" : "Der Entwurf konnte nicht gespeichert werden. Lass die Einheit geöffnet, um weiterzulernen.";
      return stored;
    }

    checkpoint = persistProgress;
    pauseBtn.onclick = () => {
      if (persistProgress() || superseded) ctx.navigate("#/dashboard");
    };
    stopBtn.onclick = () => {
      if (!isOutdated() && !writeDraft(draftKey, null)) {
        draftStatus.textContent = "Der Entwurf konnte nicht gelöscht werden.";
        return;
      }
      checkpoint = null;
      if (cumulative.total) writeBackupNow();
      renderSummary(container, cumulative, ctx);
    };

    async function step() {
      if (index >= queue.length) {
        await finishRound();
        return;
      }
      // Vor dem Persistieren des nächsten Items gehört die gespeicherte Zeit zum vorherigen.
      itemElapsed = null;
      if (!persistProgress() && superseded) return;
      const elapsedMin = Math.floor(elapsedMs() / 60000);
      chrome.update(
        `Runde ${cumulative.rounds} · ${index + 1} von ${queue.length} · ${elapsedMin}/${state.settings.dailySessionMinutesTarget} Min.`,
        ((index + 1) / queue.length) * 100
      );
      const current = queue[index];
      status.textContent = "";
      status.setAttribute("role", "status");
      const updateLaterButton = (marked) => {
        setMarkLabel(laterBtn, marked);
        laterBtn.setAttribute("aria-pressed", String(marked));
      };
      updateLaterButton(state.progressByContentId.get(current.content.id)?.flag === "later");
      laterBtn.onclick = async () => {
        laterBtn.disabled = true;
        try {
          const currentlyMarked = state.progressByContentId.get(current.content.id)?.flag === "later";
          if (currentlyMarked) await unmarkForReview(current);
          else await markForReview(current);
          if (queue[index] === current) {
            const markedNow = state.progressByContentId.get(current.content.id)?.flag === "later";
            updateLaterButton(markedNow);
            status.setAttribute("role", "status");
            status.textContent = markedNow ? "Für die Lerneinheit vorgemerkt." : "Vormerkung entfernt.";
          }
        } catch {
          if (queue[index] === current) {
            status.setAttribute("role", "alert");
            status.textContent = "Die Markierung konnte nicht gespeichert werden.";
          }
        } finally {
          laterBtn.disabled = false;
        }
      };
      const itemHandle = renderItem(itemHost, current, {
        draft: itemDraft,
        onDraftChange(draft) {
          itemDraft = draft;
          persistProgress();
        },
        onAnswered: async (result) => {
          if (superseded || isOutdated()) {
            markSuperseded("Der Entwurf ist in diesem Tab nicht mehr aktuell.");
            return;
          }
          pauseBtn.disabled = true;
          stopBtn.disabled = true;
          const isIntroOnly = Boolean(current.introMode && !result.fastTracked);
          const effectiveItem = isIntroOnly ? current : { ...current, introMode: false };
          try {
            await saveAnswers([{ item: effectiveItem, result, mode: "daily" }], dailySubmissionId(sessionId, current));
          } catch {
            if (!ctx.signal.aborted) {
              showSaveError(itemHost, () => ctx.navigate("#/learn"), () => ctx.navigate("#/dashboard"));
            }
            return;
          } finally {
            pauseBtn.disabled = false;
            stopBtn.disabled = false;
          }
          if (isIntroOnly) {
            cumulative.introduced += 1;
          } else {
            cumulative.scored += 1;
            cumulative.correct += result.correct ? 1 : 0;
          }
          cumulative.total += 1;
          cumulative.byType[current.contentType] = (cumulative.byType[current.contentType] || 0) + 1;
          index += 1;
          itemDraft = {};
          if (isOutdated()) {
            if (!ctx.signal.aborted) markSuperseded("Der Entwurf wurde in einem anderen Tab geändert.");
            return;
          }
          if (ctx.signal.aborted) {
            if (index < queue.length) persistProgress();
            else writeDraft(draftKey, null);
            return;
          }
          await step();
          window.scrollTo(0, 0);
        }
      });
      itemElapsed = itemHandle.elapsed;
    }

    await step();
  }

  async function finishRound() {
    const canClear = !readDraft(draftKey) || readDraft(draftKey)?.ownerId === ownerId;
    checkpoint = null;
    if (canClear) writeDraft(draftKey, null);
    writeBackupNow();
    previousDayBanner?.remove();
    draftStatus.textContent = "";
    const nextQueue = buildQueue();
    clear(itemHost);
    chrome.update("", 0);
    status.textContent = "";
    toolbar.hidden = true;
    chrome.setHidden(true);
    renderRoundEnd(container, itemHost, cumulative, nextQueue, ctx, () => runRound(nextQueue));
  }

  await runRound(firstQueue, resumed);
}

function showSaveError(host, restart, goHome, message = "Die Antwort konnte nicht gespeichert werden.") {
  clear(host);
  const error = el("p", { attrs: { role: "alert" }, text: message });
  host.appendChild(error);
  focusContent(error);
  host.appendChild(el("div", { class: "quiz-actions" }, [
    el("button", { class: "primary-btn", text: "Einheit neu laden", attrs: { type: "button" }, on: { click: restart } }),
    el("button", { class: "secondary-btn", text: "Zurück zu Heute", attrs: { type: "button" }, on: { click: goHome } })
  ]));
}

/**
 * Zwischenbildschirm nach einer abgeschlossenen Runde. Gibt es noch weiteres fälliges oder neues
 * Material (nextQueue nicht leer), bietet dieser Bildschirm "Weiterlernen" für eine zusätzliche
 * Runde an — sonst wird direkt der Abschlussbildschirm (renderSummary) mit Praxisaufgabe gezeigt.
 * So lässt sich die Einheit an Tagen mit mehr Zeit beliebig fortsetzen, ohne die SM-2-Fälligkeiten
 * oder die Wochenplan-Logik zu verändern (siehe buildQueue in learn.js).
 */
function renderRoundEnd(container, itemHost, cumulative, nextQueue, ctx, onContinue) {
  if (nextQueue.length === 0) {
    renderSummary(container, cumulative, ctx);
    return;
  }

  clear(itemHost);
  const pct = cumulative.scored ? Math.round((cumulative.correct / cumulative.scored) * 100) : 0;
  const card = el("div", { class: "card studio-celebration-card" }, [
    el("h2", { text: `Runde ${cumulative.rounds} geschafft` }),
    el("p", {
      class: "big-number",
      text: `${cumulative.correct} / ${cumulative.scored}`,
      attrs: { "aria-label": `${cumulative.correct} von ${cumulative.scored} richtig` }
    }),
    el("p", { text: `Trefferquote in dieser Einheit: ${pct} %` }),
    el("p", { class: "item-hint", text: `Noch ${nextQueue.length} weitere fällige oder neue Inhalte verfügbar, falls du heute noch Zeit hast.` })
  ]);
  itemHost.appendChild(card);

  const btnRow = el("div", { class: "quiz-actions" });
  const continueBtn = el("button", { class: "primary-btn", text: "Weiterlernen", attrs: { type: "button" } });
  continueBtn.addEventListener("click", () => onContinue());
  const stopBtn = el("button", { class: "secondary-btn", text: "Für heute beenden", attrs: { type: "button" } });
  stopBtn.addEventListener("click", () => renderSummary(container, cumulative, ctx));
  btnRow.appendChild(continueBtn);
  btnRow.appendChild(stopBtn);
  itemHost.appendChild(btnRow);
  focusContent(card.querySelector("h2"));
}

function renderSummary(container, summary, ctx) {
  clear(container);
  container.appendChild(el("h1", { text: "Einheit abgeschlossen" }));
  const pct = summary.scored ? Math.round((summary.correct / summary.scored) * 100) : 0;
  const summaryCard = el("div", { class: "card studio-celebration-card" }, [
    el("p", {
      class: "big-number",
      text: `${summary.correct} / ${summary.scored}`,
      attrs: { "aria-label": `${summary.correct} von ${summary.scored} richtig` }
    }),
    el("p", { text: `Trefferquote: ${pct} %` })
  ]);
  if (summary.introduced > 0) {
    summaryCard.appendChild(el("p", { class: "item-hint", text: `Außerdem ${summary.introduced} neue Vokabel${summary.introduced === 1 ? "" : "n"} kennengelernt. Die erste Abfrage dazu folgt in einer der nächsten Einheiten.` }));
  }
  container.appendChild(summaryCard);

  const doneTasks = readDonePracticeTaskIds();
  const practiceTasks = shuffle(
    state.content.practiceTasks.filter((t) =>
      pathCertifications(state.settings.certificationPath).includes(t.certification) && !doneTasks.has(t.id))
  ).slice(0, 1);
  if (practiceTasks.length) {
    const task = practiceTasks[0];
    const doneBtn = el("button", {
      class: "secondary-btn",
      text: "Aufgabe erledigt",
      attrs: { type: "button" }
    });
    doneBtn.addEventListener("click", () => {
      setPracticeTaskDone(task.id, true);
      renderSummary(container, summary, ctx);
    });
    const allTasksBtn = el("button", {
      class: "secondary-btn",
      text: "Alle Praxisaufgaben ansehen",
      attrs: { type: "button" },
      on: { click: () => ctx.navigate("#/practice") }
    });
    container.appendChild(el("div", { class: "card" }, [
      el("h2", { text: "Optionale Praxisaufgabe" }),
      el("p", { class: "item-hint", text: `${task.title} (${task.estimatedMinutes} Min., ${task.environment})` }),
      el("p", { text: task.instructions }),
      el("p", { class: "item-hint" }, [
        document.createTextNode("Tipp: Öffne dazu deinen kostenlosen "),
        el("a", {
          text: "Trailhead Playground",
          attrs: { href: "https://trailhead.salesforce.com/", target: "_blank", rel: "noopener noreferrer" }
        }),
        document.createTextNode(" (nach Login unter Hands-On Orgs → Launch).")
      ]),
      el("div", { class: "quiz-actions" }, [doneBtn, allTasksBtn])
    ]));
  }

  const backBtn = el("button", { class: "primary-btn", text: "Zurück zu Heute", attrs: { type: "button" } });
  backBtn.addEventListener("click", () => ctx.navigate("#/dashboard"));
  container.appendChild(backBtn);
  focusContent(container.querySelector("h1"), { page: true });
}
