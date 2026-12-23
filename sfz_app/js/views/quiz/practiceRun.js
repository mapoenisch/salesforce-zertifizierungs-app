// views/quiz/practiceRun.js — Freies Üben ohne Zeitdruck, auch für die Fehler einer Prüfung.

import { state } from "../../state.js";
import { markForReview, unmarkForReview, saveAnswers } from "../../learning.js";
import { renderItem } from "../../itemRenderer.js";
import { openExamEnglishModal } from "../examEnglish.js";
import { el, clear, focusContent, createSessionChrome, setMarkLabel } from "../../utils.js";

export function startFreePractice(runHost, pool, showSetup, title = "Gezielt üben") {
  const host = el("div");
  runHost.replaceChildren(host);
  let index = 0;
  const stats = { total: 0, correct: 0 };
  const status = el("p", { attrs: { role: "status" } });

  const chrome = createSessionChrome({
    onOpenRef: (btn) => openExamEnglishModal(btn, "Zurück zur Übung")
  });
  const itemHost = el("div");
  const toolbar = el("div", { class: "quiz-toolbar session-toolbar-bottom" });
  const stopBtn = el("button", { class: "secondary-btn", text: "Beenden", attrs: { type: "button" } });
  const laterBtn = el("button", {
    class: "secondary-btn",
    text: "Vormerken",
    attrs: { type: "button", "aria-pressed": "false" }
  });
  toolbar.appendChild(laterBtn);
  toolbar.appendChild(stopBtn);

  const heading = el("h1", { text: title });
  host.append(heading, chrome.statusBar, chrome.sessionTrack, itemHost, toolbar, status);

  stopBtn.addEventListener("click", showFreeResult);

  function showFreeResult() {
    clear(host);
    const resultHeading = el("h1", { text: "Übung beendet" });
    const pct = stats.total ? Math.round((stats.correct / stats.total) * 100) : 0;
    const summaryCard = el("div", { class: "card studio-celebration-card" }, [
      el("p", {
        class: "big-number",
        text: `${stats.correct} / ${stats.total}`,
        attrs: { "aria-label": `${stats.correct} von ${stats.total} richtig` }
      }),
      el("p", { text: `Trefferquote: ${pct} %` })
    ]);
    const back = el("button", {
      class: "primary-btn", text: "Zur Übungsauswahl",
      attrs: { type: "button" }, on: { click: () => showSetup() }
    });
    host.append(resultHeading, summaryCard, back);
    focusContent(resultHeading, { page: true });
  }

  async function step() {
    if (index >= pool.length) {
      showFreeResult();
      return;
    }
    chrome.update(`Frage ${index + 1} von ${pool.length}`, ((index + 1) / pool.length) * 100);
    const current = pool[index];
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
        if (pool[index] === current) {
          const markedNow = state.progressByContentId.get(current.content.id)?.flag === "later";
          updateLaterButton(markedNow);
          status.setAttribute("role", "status");
          status.textContent = markedNow ? "Für die Lerneinheit vorgemerkt." : "Vormerkung entfernt.";
        }
      } catch {
        if (pool[index] === current) {
          status.setAttribute("role", "alert");
          status.textContent = "Die Markierung konnte nicht gespeichert werden.";
        }
      } finally {
        laterBtn.disabled = false;
      }
    };
    renderItem(itemHost, current, {
      onAnswered: async (result) => {
        try {
          await saveAnswers([{ item: current, result, mode: "practice" }]);
        } catch {
          status.textContent = "Die Antwort konnte nicht gespeichert werden. Starte das freie Üben erneut.";
          focusContent(status);
          return;
        }
        stats.total += 1;
        stats.correct += result.correct ? 1 : 0;
        index += 1;
        await step();
        window.scrollTo(0, 0);
      }
    });
  }

  step();
  focusContent(heading, { page: true });
}
