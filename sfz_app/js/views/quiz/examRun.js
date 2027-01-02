// views/quiz/examRun.js — Laufende Prüfung (Tempotraining und Vollprüfung): Zeit, Antworten, Entwurf, Abgabe.

import { state, domainMap } from "../../state.js";
import { examDraftKey, newSessionId, readDraft, writeDraft } from "../../sessionDrafts.js";
import { writeBackupNow } from "../../autoBackup.js";
import { saveAnswers } from "../../learning.js";
import { collapsibleCase } from "../../itemRenderer.js";
import { el, shuffle, disclaimerNote, focusContent, confirmDialog } from "../../utils.js";
import { aggregateExamAnswers, examConfig, examScore, gradeExamEntries, openContentIds, restoreExamEntries } from "../../examSession.js";
import { recordExamResult } from "../../examResults.js";
import { allQuizItems } from "../../quizPools.js";
import { createExamNavigation, createQuestionPeek } from "./navigation.js";
import { renderExamResults } from "./results.js";

let activeExam;

export function hasActiveExam() {
  return Boolean(activeExam);
}

export function confirmLeave() {
  return activeExam?.confirmAbandon();
}

export function leave() {
  activeExam?.stop();
}

function optionLetter(idx) {
  return String.fromCharCode(65 + idx);
}

export function startExam(runHost, entries, showSetup, pauseToSetup, savedExam = null, navigate = (hash) => { location.hash = hash; }, { type = "mini" } = {}) {
  const exam = examConfig(savedExam ? savedExam.type : type, state.content.exams);
  const path = state.settings.certificationPath;
  const draftKey = examDraftKey(exam.type, path);
  const host = el("section", { class: "exam-run" });
  runHost.replaceChildren(host);
  const contentVersion = state.content.manifest.contentVersion;
  const restored = savedExam && restoreExamEntries(savedExam, allQuizItems());
  const examQuestions = restored ? restored.entries : entries;
  if (!examQuestions.length) {
    writeDraft(draftKey, null);
    showSetup(`Der gespeicherte Versuch (${exam.label}) konnte nicht wiederhergestellt werden.`);
    return;
  }
  const optionsByKey = new Map(examQuestions.map(({ key, q }) => [key, new Set(q.options.map((option) => option.id))]));
  // Anzeige-Reihenfolge der Optionen pro Frage: einmal pro Versuch gemischt und im Entwurf
  // persistiert, damit eine Fortsetzung dieselbe Reihenfolge zeigt. Verhindert Positionslernen.
  const optionOrderByKey = new Map();
  for (const { key, q } of examQuestions) {
    const ids = q.options.map((option) => option.id);
    const savedOrder = savedExam?.optionOrders?.[key];
    const valid = Array.isArray(savedOrder) && savedOrder.length === ids.length &&
      new Set(savedOrder).size === ids.length && savedOrder.every((id) => ids.includes(id));
    optionOrderByKey.set(key, valid ? savedOrder : shuffle(ids));
  }
  const answers = new Map();
  for (const entry of Array.isArray(savedExam?.answers) ? savedExam.answers : []) {
    if (!Array.isArray(entry)) continue;
    const [key, ids] = entry;
    if (!optionsByKey.has(key) || !Array.isArray(ids)) continue;
    const selected = ids.filter((id) => optionsByKey.get(key).has(id));
    if (selected.length) answers.set(key, new Set(selected));
  }
  const timeByKey = new Map(
    (Array.isArray(savedExam?.timeByKey) ? savedExam.timeByKey : [])
      .filter((entry) => Array.isArray(entry) && optionsByKey.has(entry[0]) && Number.isFinite(entry[1]) && entry[1] >= 0)
  );
  const sessionId = savedExam?.sessionId ?? newSessionId();
  const ownerId = newSessionId();
  let lastStoredRevision = savedExam?.revision ?? 0;
  let initialized = false;
  let superseded = false;
  const deadline = savedExam ? savedExam.deadline : Date.now() + exam.seconds * 1000;
  let current = restored?.current ?? 0;
  let activeSince = performance.now();
  let hidden = document.hidden;
  let currentKey = examQuestions[current]?.key ?? null;
  let timerHandle;
  let pendingConfirmation;
  let lastTimerText = "";

  const draftStatus = el("p", { class: "quiz-setup-status", attrs: { role: "status" } });

  function isOutdated() {
    const latest = readDraft(draftKey);
    if (!initialized) {
      if (!savedExam) return false;
      // Ältere Entwürfe erhalten ihre ID erst beim ersten Schreiben durch diesen Tab.
      return !latest || latest.sessionId !== savedExam.sessionId ||
        Boolean(latest.submitted) !== Boolean(savedExam.submitted) ||
        (latest.revision ?? 0) !== lastStoredRevision;
    }
    return !latest || latest.sessionId !== sessionId || Boolean(latest.submitted) ||
      latest.ownerId !== ownerId || (latest.revision ?? 0) !== lastStoredRevision;
  }

  function handleSuperseded() {
    if (superseded) return;
    superseded = true;
    stop();
    if (!host.isConnected) return;
    const msg = el("p", {
      attrs: { role: "alert" },
      text: `Dieser Versuch (${exam.label}) wird bereits in einem anderen Tab fortgesetzt oder wurde abgegeben. Dieser Tab wurde angehalten, damit keine Antworten verloren gehen.`
    });
    const reloadBtn = el("button", {
      class: "primary-btn",
      text: "Aktuellen Stand öffnen",
      attrs: { type: "button" },
      on: { click: () => pauseToSetup() }
    });
    host.replaceChildren(el("h1", { text: exam.label }), msg, reloadBtn);
    focusContent(msg, { page: true });
  }

  function persistExamState(submitted = null) {
    if (superseded || isOutdated()) {
      draftStatus.textContent = "Der Prüfungsentwurf ist in diesem Tab nicht mehr aktuell.";
      return false;
    }
    const nextRevision = lastStoredRevision + 1;
    const stored = writeDraft(draftKey, {
      type: exam.type,
      path,
      contentVersion,
      sessionId,
      ownerId,
      revision: nextRevision,
      submitted,
      deadline,
      current,
      examKeys: examQuestions.map((entry) => entry.key),
      unscoredKeys: examQuestions.filter((entry) => entry.scored === false).map((entry) => entry.key),
      ...(examQuestions.every(({ known }) => typeof known === "boolean") && {
        knownKeys: examQuestions.filter(({ known }) => known).map(({ key }) => key)
      }),
      optionOrders: Object.fromEntries(optionOrderByKey),
      answers: [...answers.entries()].map(([k, set]) => [k, [...set]]),
      timeByKey: [...timeByKey.entries()]
    });
    if (stored) {
      lastStoredRevision = nextRevision;
      initialized = true;
    }
    draftStatus.textContent = stored ? "" : "Der Prüfungsentwurf konnte nicht gespeichert werden.";
    return stored;
  }

  const title = el("h1", { text: exam.label });
  const timer = el("p", { class: "quiz-timer", attrs: { role: "timer" } });
  const answerCount = el("p", { class: "exam-stat-answered", attrs: { role: "status" } });
  const stats = el("div", { class: "exam-stats" }, [answerCount, timer]);
  const qHost = el("div");
  const { updatePeek, show: showPeek } = createQuestionPeek(stats, qHost);
  const { prev, next, jump, navigation, openOverview, markAnswers, showPosition } = createExamNavigation(examQuestions, (index) => goTo(index));
  const actions = el("div", { class: "exam-actions" });
  const submitBtn = el("button", { class: "primary-btn", text: "Abgeben", attrs: { type: "button" } });
  const cancelBtn = el("button", { class: "exam-cancel-btn", text: "Prüfung abbrechen", attrs: { type: "button" } });
  const pauseBtn = el("button", {
    class: "secondary-btn",
    text: "Unterbrechen (Zeit läuft weiter)",
    attrs: { type: "button", "aria-describedby": "exam-pause-hint" }
  });
  const pauseHint = el("p", {
    class: "item-hint exam-pause-hint",
    text: "Beim Unterbrechen bleiben deine Antworten gespeichert, die Prüfungszeit läuft aber im Hintergrund weiter.",
    attrs: { id: "exam-pause-hint" }
  });
  actions.append(submitBtn, pauseBtn, cancelBtn);

  host.append(title, stats, qHost, navigation, jump, disclaimerNote(), actions, pauseHint, draftStatus);
  if (restored?.removed) {
    stats.after(el("p", {
      class: "item-hint",
      text: `Überarbeitete Fragen seit dem Start: ${restored.removed}. Sie entfallen, die Prüfung läuft mit den übrigen ${examQuestions.length} weiter.`
    }));
  }

  function onExamKeydown(ev) {
    if (activeExam !== attempt || !host.isConnected || pendingConfirmation || document.querySelector("dialog[open]")) return;
    if (ev.defaultPrevented || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    const onOptionInput = ev.target.matches(".fall-option-input");
    if (/^[1-9]$/.test(ev.key) && qHost.contains(ev.target)) {
      const input = qHost.querySelectorAll(".fall-option-input")[Number(ev.key) - 1];
      if (input && !input.disabled) {
        ev.preventDefault();
        input.click();
      }
    } else if (ev.key === "ArrowLeft" && !onOptionInput && !prev.disabled) {
      ev.preventDefault();
      prev.click();
    } else if (ev.key === "ArrowRight" && !onOptionInput && !next.disabled) {
      ev.preventDefault();
      next.click();
    }
  }

  function onStorageChange(ev) {
    if (ev.key === draftKey && activeExam === attempt && isOutdated()) {
      handleSuperseded();
    }
  }

  const attempt = { stop, confirmAbandon };
  activeExam = attempt;
  window.addEventListener("pagehide", saveBeforeLeaving);
  window.addEventListener("storage", onStorageChange);
  document.addEventListener("visibilitychange", onVisibilityChange);
  host.addEventListener("keydown", onExamKeydown);
  window.addEventListener("scroll", updatePeek, { passive: true });

  function saveBeforeLeaving() {
    if (superseded || isOutdated()) return false;
    recordElapsed();
    return persistExamState();
  }

  function onVisibilityChange() {
    if (document.hidden) {
      hidden = true;
    } else if (hidden) {
      hidden = false;
      activeSince = performance.now();
    }
  }

  function stop() {
    clearInterval(timerHandle);
    window.removeEventListener("scroll", updatePeek);
    pendingConfirmation?.abort();
    window.removeEventListener("pagehide", saveBeforeLeaving);
    window.removeEventListener("storage", onStorageChange);
    document.removeEventListener("visibilitychange", onVisibilityChange);
    host.removeEventListener("keydown", onExamKeydown);
    if (activeExam === attempt) activeExam = null;
  }

  async function ask(message, options) {
    if (pendingConfirmation || activeExam !== attempt) return false;
    const controller = new AbortController();
    pendingConfirmation = controller;
    const confirmed = await confirmDialog(message, { ...options, signal: controller.signal });
    pendingConfirmation = null;
    if (activeExam !== attempt) return false;
    if (Date.now() >= deadline) {
      submit(true);
      return false;
    }
    return confirmed;
  }

  async function confirmAbandon() {
    const confirmed = await ask("Die Prüfung läuft noch. Wenn du sie verlässt, wird dieser Versuch verworfen.", {
      cancelText: "Weiterprüfen", confirmText: "Versuch verwerfen", danger: true
    });
    if (!confirmed) return false;
    if (isOutdated()) return true;
    if (writeDraft(draftKey, null)) return true;
    draftStatus.textContent = "Der Prüfungsentwurf konnte nicht gelöscht werden.";
    return false;
  }

  function updateTimer() {
    if (!host.isConnected) {
      stop();
      return;
    }
    const seconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
    const nextText = `Restzeit ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
    if (nextText !== lastTimerText) {
      lastTimerText = nextText;
      timer.textContent = nextText;
    }
    if (!seconds) submit(true);
  }

  function recordElapsed() {
    if (currentKey == null) return;
    // Nur aktive Zeit zählen: im Hintergrund verbrachte Zeit gehört nicht zur Antwortzeit.
    const elapsed = hidden ? 0 : Math.max(0, performance.now() - activeSince);
    timeByKey.set(currentKey, (timeByKey.get(currentKey) || 0) + elapsed);
    activeSince = performance.now();
  }

  function refreshStatus() {
    answerCount.textContent = `${answers.size} von ${examQuestions.length} beantwortet`;
    markAnswers(current, answers);
  }

  function goTo(index, moveFocus = true) {
    if (activeExam !== attempt) return;
    if (moveFocus) recordElapsed();
    current = index;
    const { key, q } = examQuestions[current];
    currentKey = key;
    activeSince = performance.now();
    const selected = answers.get(key) || new Set();
    const card = el("div", { class: "item-card fallakte exam-question" });
    const heading = el("h2", { class: "fallakte-step exam-question-heading", text: `Frage ${current + 1} von ${examQuestions.length}` });
    const domain = domainMap().get(q.source?.examDomainId || q.examDomainId);
    const metaLabel = [domain?.name, q.source?.cefr || q.cefr ? `Englisch ${q.source?.cefr || q.cefr}` : ""].filter(Boolean).join(" · ");
    card.appendChild(el("header", { class: "fallakte-head" }, [
      heading,
      el("button", { class: "exam-jump-link", text: "Fragenübersicht", attrs: { type: "button" }, on: { click: openOverview } }),
      metaLabel ? el("p", { class: "fallakte-source", text: metaLabel }) : null
    ]));
    const questionText = q.questionText || q.text;
    const caseParagraph = () => el("p", { class: "item-scenario", text: q.scenario, attrs: { lang: "en" } });
    const question = el("p", { class: "fallakte-question", text: questionText, attrs: { lang: "en" } });
    const brief = el("div", { class: "fallakte-brief" }, [q.scenario ? collapsibleCase(caseParagraph()) : null, question]);
    showPeek(current + 1, questionText, q.scenario ? caseParagraph() : null);
    const response = el("div", { class: "fallakte-response" });
    const multi = q.type === "multiple-select";
    if (multi) response.appendChild(el("p", { class: "item-hint", text: "Wähle alle zutreffenden Antworten." }));

    const instanceName = `exam-q-${current}`;
    const fieldset = el("fieldset", { class: "fall-options" }, [
      el("legend", { class: "visually-hidden", text: "Antwort auswählen" })
    ]);
    const optionById = new Map(q.options.map((option) => [option.id, option]));
    const orderedOptions = (optionOrderByKey.get(key) || q.options.map((option) => option.id))
      .map((id) => optionById.get(id)).filter(Boolean);
    orderedOptions.forEach((option, idx) => {
      const input = el("input", {
        class: multi ? "fall-option-input fall-option-checkbox" : "fall-option-input",
        attrs: { type: multi ? "checkbox" : "radio", name: instanceName, value: option.id }
      });
      input.checked = selected.has(option.id);
      input.addEventListener("change", () => {
        if (activeExam !== attempt || Date.now() >= deadline) {
          updateTimer();
          return;
        }
        if (isOutdated()) {
          handleSuperseded();
          return;
        }
        const wasSelected = selected.has(option.id);
        if (!multi) selected.clear();
        if (multi && wasSelected) selected.delete(option.id);
        else selected.add(option.id);
        if (selected.size) answers.set(key, selected);
        else answers.delete(key);
        refreshStatus();
        if (!persistExamState() && isOutdated()) handleSuperseded();
      });
      fieldset.appendChild(el("label", {
        class: "fall-option",
        attrs: { "data-opt-id": option.id }
      }, [
        input,
        el("span", { class: "fall-option-letter", text: optionLetter(idx), attrs: { "aria-hidden": "true" } }),
        el("span", { class: "fall-option-text", text: option.text, attrs: { lang: "en" } })
      ]));
    });
    response.appendChild(fieldset);
    card.appendChild(el("div", { class: "fallakte-layout" }, [brief, response]));
    qHost.replaceChildren(card);
    const isLast = current === examQuestions.length - 1;
    submitBtn.className = isLast ? "primary-btn" : "secondary-btn";
    showPosition(current);
    refreshStatus();
    if (!persistExamState() && isOutdated()) {
      handleSuperseded();
      return;
    }
    if (moveFocus) focusContent(heading);
    updatePeek();
  }

  async function submit(expired = false) {
    if (activeExam !== attempt || !host.isConnected) return;
    if (isOutdated()) {
      stop();
      pauseToSetup();
      return;
    }
    if (!savedExam?.submitted && !(savedExam?.deadline <= Date.now() && !initialized)) recordElapsed();
    const stored = persistExamState(expired ? "expired" : "manual");
    stop();
    const calculating = el("p", { attrs: { role: "status" }, text: `${exam.label} wird ausgewertet…` });
    host.replaceChildren(calculating);
    focusContent(calculating, { page: true });

    const graded = gradeExamEntries(examQuestions, answers);
    const score = examScore(graded);
    let saveError = false;

    const aggregated = aggregateExamAnswers(graded, timeByKey);
    try {
      if (aggregated.length) {
        await saveAnswers(aggregated.map(({ item, correct, responseTimeMs, partial, answeredSubquestions, totalSubquestions }) => ({
          item,
          result: { correct, responseTimeMs, partial, answeredSubquestions, totalSubquestions },
          mode: "exam"
        })), `exam:${sessionId}`);
      }
    } catch {
      saveError = true;
    }
    // Ohne gespeichertes Ergebnis bleibt der Entwurf für einen zweiten Versuch erhalten.
    if (score.total && !recordExamResult({ sessionId, type: exam.type, path, ts: new Date().toISOString(), ...score, openIds: openContentIds(graded) })) saveError = true;
    if (!saveError && readDraft(draftKey)?.sessionId === sessionId) writeDraft(draftKey, null);
    if (!saveError && score.total) writeBackupNow();
    if (!host.isConnected) return;

    renderExamResults({ runHost, host, exam, graded, score, optionOrderByKey, expired, stored, saveError, showSetup, navigate });
  }

  prev.addEventListener("click", () => goTo(current - 1));
  next.addEventListener("click", () => goTo(current + 1));
  submitBtn.addEventListener("click", async () => {
    const open = examQuestions.length - answers.size;
    if (open && !(await ask(`Noch ${open} von ${examQuestions.length} Fragen sind offen. Möchtest du jetzt abgeben?`, {
      cancelText: "Weiterprüfen", confirmText: "Jetzt abgeben", preferCancel: true
    }))) return;
    submit(Date.now() >= deadline);
  });
  pauseBtn.addEventListener("click", async () => {
    if (isOutdated()) {
      handleSuperseded();
      return;
    }
    if (Date.now() >= deadline) {
      submit(true);
      return;
    }
    const confirmed = await ask(
      "Deine Antworten bleiben gespeichert. Die Prüfungszeit läuft im Hintergrund weiter. Möchtest du die Prüfung jetzt unterbrechen?",
      { cancelText: "Weiterprüfen", confirmText: "Unterbrechen (Zeit läuft weiter)" }
    );
    if (!confirmed) return;
    if (!saveBeforeLeaving()) return;
    stop();
    pauseToSetup();
  });
  cancelBtn.addEventListener("click", async () => {
    if (!(await confirmAbandon())) return;
    stop();
    showSetup(`${exam.label} abgebrochen.`);
  });

  if (savedExam?.submitted || deadline <= Date.now()) {
    submit(savedExam?.submitted !== "manual");
    return;
  }
  goTo(current, false);
  timerHandle = setInterval(updateTimer, 250);
  updateTimer();
  focusContent(title, { page: true });
}
