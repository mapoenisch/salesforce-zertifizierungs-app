// utils.js — kleine, geteilte Hilfsfunktionen für DOM-Aufbau, Datum und Formatierung.
// Bewusst ohne innerHTML mit dynamischen Inhalten (sichere DOM-Ausgabe, kein XSS-Risiko).

/** Erstellt ein DOM-Element mit Attributen, Klassen und Kindern. Text bleibt immer escaped (textContent). */
export function el(tag, opts = {}, children = []) {
  const node = document.createElement(tag);
  if (opts.class) node.className = opts.class;
  if (opts.text !== undefined) node.textContent = opts.text;
  if (opts.attrs) for (const [k, v] of Object.entries(opts.attrs)) node.setAttribute(k, v);
  if (opts.on) for (const [ev, fn] of Object.entries(opts.on)) node.addEventListener(ev, fn);
  for (const child of children) {
    if (child) node.appendChild(child);
  }
  return node;
}

export function clear(container) {
  while (container.firstChild) container.removeChild(container.firstChild);
}

// ---------- Kleine UI-Bausteine (Icons, Begriffs-Hilfe) ----------

const ICONS = {
  check: [["path", { d: "M20 6 9 17l-5-5" }]],
  cross: [["path", { d: "M18 6 6 18M6 6l12 12" }]],
  dashboard: [
    ["rect", { x: "3", y: "3", width: "7", height: "7" }],
    ["rect", { x: "14", y: "3", width: "7", height: "7" }],
    ["rect", { x: "14", y: "14", width: "7", height: "7" }],
    ["rect", { x: "3", y: "14", width: "7", height: "7" }]
  ],
  practice: [
    ["path", { d: "M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" }]
  ],
  quiz: [
    ["path", { d: "M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" }],
    ["rect", { x: "8", y: "2", width: "8", height: "4", rx: "1" }],
    ["path", { d: "m9 14 2 2 4-4" }]
  ],
  glossary: [
    ["circle", { cx: "11", cy: "11", r: "8" }],
    ["path", { d: "m21 21-4.3-4.3" }]
  ],
  progress: [
    ["path", { d: "M3 3v18h18" }],
    ["path", { d: "m7 15 4-4 4 4 5-6" }]
  ],
  settings: [
    ["circle", { cx: "12", cy: "12", r: "3" }],
    ["path", { d: "M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" }]
  ]
};

/** Dekoratives Icon (aria-hidden). Namen: dashboard, learn, quiz, glossary, progress. */
export function icon(name, { size = 16, className = "ui-icon" } = {}) {
  const shapes = ICONS[name];
  if (!shapes) return null;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  svg.setAttribute("class", className);
  for (const [tag, attrs] of shapes) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    svg.appendChild(node);
  }
  return svg;
}

/** Kinder für eine Beschriftung mit vorangestelltem Icon. */
export function withIcon(name, text) {
  return [icon(name, { size: 14 }), document.createTextNode(text)];
}

/** Beschriftung der Vormerken-Schaltflächen in Lerneinheit, Übung und Glossar. */
export function setMarkLabel(button, marked) {
  button.replaceChildren(...(marked ? withIcon("check", "Vorgemerkt") : [document.createTextNode("Vormerken")]));
}

let termHelpCounter = 0;

/**
 * Kurze Erklärung eines Fachbegriffs direkt an der Stelle, an der er auftaucht.
 * Bewusst ein <details>: per Tastatur und Touch erreichbar, ohne Tooltip.
 */
export function termHelp(term, text) {
  termHelpCounter += 1;
  const id = `term-help-${termHelpCounter}`;
  return el("details", { class: "term-help" }, [
    el("summary", {
      text: "?",
      attrs: { "aria-label": `Was bedeutet ${term}?`, title: `Was bedeutet ${term}?` }
    }),
    el("p", { text, attrs: { id } })
  ]);
}

/** Großes Logo der Startseite. Dekorativ: Der Name steht bereits in der Kopfleiste. */
export function startLogo() {
  return el("img", { class: "start-logo", attrs: { src: "assets/logo-gross.webp", alt: "", width: "240", height: "240" } });
}

/** Text für Screenreader, der nur vorgelesen wird. */
export function visuallyHidden(text) {
  return el("span", { class: "visually-hidden", text });
}

/** Fokussiert neuen Inhalt, ohne ihn unter die klebende Navigation zu scrollen. */
export function focusContent(element, { page = false } = {}) {
  if (!element?.isConnected) return;
  if (element.tabIndex < 0) element.setAttribute("tabindex", "-1");
  element.focus({ preventScroll: true });
  if (page) {
    window.scrollTo(0, 0);
    return;
  }
  const top = document.querySelector(".app-header")?.getBoundingClientRect().height || 0;
  const rect = element.getBoundingClientRect();
  if (rect.top < top + 8 || rect.bottom > window.innerHeight) {
    window.scrollTo(0, Math.max(0, window.scrollY + rect.top - top - 16));
  }
}

export function todayISO(date = new Date()) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${String(date.getFullYear()).padStart(4, "0")}-${month}-${day}`;
}

export function addCalendarDays(date, days) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

export function isCalendarDate(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    todayISO(new Date(value + "T00:00:00")) === value;
}

export function formatDateDE(isoDate) {
  if (!isCalendarDate(isoDate)) return String(isoDate || "");
  const [year, month, day] = isoDate.split("-");
  return `${day}.${month}.${year}`;
}

/** Stellt helles oder dunkles Design ein und passt die Farbe der Browserleiste an. */
export function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const color = getComputedStyle(document.documentElement).getPropertyValue("--bg-elevated").trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", color);
}

/** Einfache Fortschrittsbalken-Komponente (0-100). */
export function progressBar(percent, label) {
  const pct = Math.max(0, Math.min(100, Math.round(percent)));
  const wrap = el("div", { class: "progress-bar-wrap" });
  if (label) wrap.appendChild(el("div", { class: "progress-bar-label", text: `${label} (${pct} %)` }));
  const track = el("div", {
    class: "progress-bar-track",
    attrs: {
      role: "progressbar",
      "aria-valuemin": "0",
      "aria-valuemax": "100",
      "aria-valuenow": String(pct),
      ...(label && { "aria-label": label })
    }
  });
  const fill = el("div", { class: "progress-bar-fill" });
  fill.style.transform = `scaleX(${pct / 100})`;
  track.appendChild(fill);
  wrap.appendChild(track);
  return wrap;
}

/** Formatiert Millisekunden als "Xs" oder "Xm Ys". */
export function formatDuration(ms) {
  if (ms == null) return "–";
  const totalSec = Math.round(ms / 1000);
  if (totalSec < 60) return `${totalSec}s`;
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min}m ${sec}s`;
}

/** Mischt ein Array (Fisher-Yates), gibt eine neue Kopie zurück. */
export function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function certLabel(cert) {
  return cert === "administrator" ? "Administrator" : "Foundations";
}

/** Menschenlesbares Label für die drei Lernpfad-IDs (settings.certificationPath) — nicht zu verwechseln mit certLabel(), das die binäre Content-Certification einzelner Inhalte beschriftet. */
export function pathLabel(path) {
  if (path === "administrator") return "Administrator (mit Foundations-Grundwissen)";
  if (path === "administrator-full") return "Administrator (inkl. Foundations)";
  return "Foundations";
}

const DISCLAIMER = "Synthetische, prüfungsähnliche Übungsfrage – keine Originalprüfungsfrage.";
export function disclaimerNote() {
  return el("p", { class: "disclaimer", text: DISCLAIMER });
}

/**
 * Öffnet ein <dialog> modal. Fokusfalle, Escape und Fokusrückgabe übernimmt der Browser;
 * ein Klick auf den Hintergrund schließt. Danach wird das Element entfernt.
 */
export function openDialog(dialog, { onClose, returnFocusEl = document.activeElement } = {}) {
  dialog.setAttribute("closedby", "any");
  // Browser ohne closedby (Safari): Klick außerhalb des Kastens selbst auswerten.
  if (!("closedBy" in HTMLDialogElement.prototype)) {
    dialog.addEventListener("click", (event) => {
      if (event.target !== dialog) return;
      const box = dialog.getBoundingClientRect();
      const inside = event.clientX >= box.left && event.clientX <= box.right &&
        event.clientY >= box.top && event.clientY <= box.bottom;
      if (!inside) dialog.close();
    });
  }
  dialog.addEventListener("close", async () => {
    // Das Ereignis kommt verzögert: Hat inzwischen eine andere Ansicht den Fokus gesetzt, bleibt er dort.
    const focused = document.activeElement;
    const focusIsFree = !focused || focused === document.body || dialog.contains(focused);
    if (focusIsFree && returnFocusEl?.isConnected) returnFocusEl.focus();
    onClose?.();
    await Promise.allSettled(dialog.getAnimations().map((animation) => animation.finished));
    dialog.remove();
  }, { once: true });
  document.body.appendChild(dialog);
  dialog.showModal();
}

/**
 * Zeigt einen modalen Bestätigungsdialog mit "Ja"/"Nein"-Schaltflächen und gibt ein
 * Promise<boolean> zurück (true = bestätigt). Tastaturbedienbar (Escape = Abbrechen,
 * Fokus startet auf "Nein" als sicherem Standard).
 * @param {string} message
 * @param {{confirmText?: string, cancelText?: string, danger?: boolean, preferCancel?: boolean, signal?: AbortSignal}} [opts]
 */
export function confirmDialog(message, opts = {}) {
  const { confirmText = "Ja", cancelText = "Nein", danger = false, preferCancel = false, signal } = opts;
  if (signal?.aborted) return Promise.resolve(false);
  return new Promise((resolve) => {
    const cancelBtn = el("button", { class: preferCancel ? "primary-btn" : "secondary-btn", text: cancelText, attrs: { type: "button" } });
    const confirmBtn = el("button", {
      class: danger ? "danger-btn" : preferCancel ? "secondary-btn" : "primary-btn",
      text: confirmText,
      attrs: { type: "button" }
    });
    const dialog = el("dialog", {
      class: "modal-box",
      attrs: { role: "alertdialog", "aria-labelledby": "modal-dialog-text" }
    }, [
      el("p", { attrs: { id: "modal-dialog-text" }, text: message }),
      el("div", { class: "modal-actions" }, [cancelBtn, confirmBtn])
    ]);
    const abort = () => dialog.close();
    cancelBtn.addEventListener("click", () => dialog.close());
    confirmBtn.addEventListener("click", () => dialog.close("confirm"));
    signal?.addEventListener("abort", abort, { once: true });
    openDialog(dialog, {
      onClose: () => {
        signal?.removeEventListener("abort", abort);
        resolve(dialog.returnValue === "confirm");
      }
    });
    cancelBtn.focus();
  });
}

/**
 * Gemeinsamer Sitzungskopf mit Fortschrittstext, Prüfungsenglisch-Button und Fortschrittsbalken
 * für Lerneinheit (#/learn) und gezieltes Üben (#/quiz).
 */
export function createSessionChrome({ onOpenRef }) {
  const progressLabel = el("p", { class: "session-progress session-meta-line" });
  const refBtn = el("button", {
    class: "secondary-btn session-ref-btn",
    text: "Prüfungsenglisch",
    attrs: { type: "button" },
    on: { click: () => onOpenRef(refBtn) }
  });
  const statusBar = el("div", { class: "session-status-bar" }, [progressLabel, refBtn]);
  const sessionFill = el("div", { class: "progress-bar-fill" });
  const sessionTrack = el("div", {
    class: "progress-bar-track session-progress-track",
    attrs: {
      role: "progressbar",
      "aria-valuemin": "0",
      "aria-valuemax": "100",
      "aria-valuenow": "0",
      "aria-label": "Fortschritt der Einheit"
    }
  }, [sessionFill]);

  function update(text, percent) {
    progressLabel.textContent = text;
    const clamped = Math.max(0, Math.min(100, Math.round(percent)));
    sessionFill.style.transform = `scaleX(${clamped / 100})`;
    sessionTrack.setAttribute("aria-valuenow", String(clamped));
  }

  function setHidden(hidden) {
    statusBar.hidden = hidden;
    sessionTrack.hidden = hidden;
  }

  return { statusBar, progressLabel, sessionTrack, sessionFill, update, setHidden };
}

/** Vergleicht Inhaltsversionen wie `2026-12-23.1`. Ein Entwurf ohne Version gilt als älter. */
export function isOlderVersion(version, reference) {
  const parts = (value) => String(value ?? "").split(/[-.]/).map(Number);
  const own = parts(version);
  const other = parts(reference);
  for (let i = 0; i < Math.max(own.length, other.length); i += 1) {
    const difference = (own[i] || 0) - (other[i] || 0);
    if (difference) return difference < 0;
  }
  return false;
}
