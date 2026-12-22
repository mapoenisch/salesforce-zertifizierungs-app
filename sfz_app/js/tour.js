// tour.js — zeigt das Tutorial als große Sprechblasen an den echten Schaltflächen.

import { el } from "./utils.js";
import { readTour, planTour, markSeen, endTour } from "./tourSteps.js";

const EDGE = 12;
const GAP = 22;
const SPOT_PADDING = 6;
const TAIL_INSET = 40;

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const isVisible = (node) => node.getClientRects().length > 0;

/** Startet das Tutorial der Ansicht, falls es noch aussteht. Ein Ansichtswechsel (signal) räumt es ab. */
export function showTour(route, { signal, setMenuOpen }) {
  const plan = planTour(readTour(), route, (target) => Boolean(document.querySelector(target)));
  if (!plan || signal.aborted || document.querySelector(".tour-layer")) return;

  const { steps, offset, total } = plan;
  const previouslyFocused = document.activeElement;
  let index = 0;
  let target = null;
  let frame = 0;

  const spot = el("div", { class: "tour-spot" });
  const tail = el("div", { class: "tour-tail", attrs: { "aria-hidden": "true" } });
  const title = el("h2", { attrs: { id: "tour-title" } });
  const text = el("p", { attrs: { id: "tour-text" } });
  const count = el("span", { class: "tour-count" });
  const nextLabel = el("span");
  const nextBtn = el("button", { class: "primary-btn tour-next", attrs: { type: "button" }, on: { click: next } }, [count, nextLabel]);
  const backBtn = el("button", { class: "secondary-btn", text: "Zurück", attrs: { type: "button" }, on: { click: () => show(index - 1) } });
  const endBtn = el("button", {
    class: "tour-end",
    text: "Tutorial beenden",
    attrs: { type: "button" },
    on: { click: quit }
  });
  const bubble = el("div", {
    class: "tour-bubble",
    attrs: { role: "dialog", "aria-modal": "true", "aria-labelledby": "tour-title", "aria-describedby": "tour-text" }
  }, [
    el("div", { class: "tour-body" }, [
      // Der Fokus bleibt auf „Weiter“; der neue Text wird deshalb eigens angesagt.
      el("div", { attrs: { "aria-live": "polite", "aria-atomic": "true" } }, [title, text]),
      el("div", { class: "tour-actions" }, [endBtn, el("div", { class: "tour-steps" }, [backBtn, nextBtn])])
    ]),
    tail
  ]);
  const layer = el("div", { class: "tour-layer" }, [spot, bubble]);
  // Sonst schließt der Klick auf die Sprechblase das mobile Menü, auf das sie zeigt.
  layer.addEventListener("pointerdown", (event) => event.stopPropagation());

  function findTarget(selector) {
    const find = () => [...document.querySelectorAll(selector)].find(isVisible);
    const inMenu = selector.includes("#nav");
    if (!inMenu) setMenuOpen(false);
    let node = find();
    if (!node && inMenu) {
      setMenuOpen(true);
      node = find();
    }
    return node ?? null;
  }

  function show(nextIndex) {
    index = nextIndex;
    const step = steps[index];
    title.textContent = step.title;
    text.textContent = step.text;
    count.textContent = `${offset + index + 1}/${total} `;
    nextLabel.textContent = step.next ?? (index === steps.length - 1 ? "Fertig" : "Weiter");
    backBtn.hidden = index === 0;
    target = findTarget(step.target);
    target?.scrollIntoView({ block: "center", behavior: "instant" });
    spot.classList.toggle("tour-spot-round", Boolean(target?.matches(".start-logo")));
    if (place() === "none" && target) {
      // Zu wenig Platz ringsum: Ziel an den oberen Rand holen, damit die Sprechblase darunter passt.
      window.scrollBy({ top: target.getBoundingClientRect().top - topInset(), behavior: "instant" });
      if (place() === "none") {
        // Am Seitenende geht das nicht weiter: dann ans untere Ende, Sprechblase darüber.
        window.scrollBy({ top: target.getBoundingClientRect().bottom - window.innerHeight + SPOT_PADDING + 4, behavior: "instant" });
        place();
      }
    }
    nextBtn.focus({ preventScroll: true });
  }

  function topInset() {
    const header = document.querySelector(".app-header");
    const sticky = getComputedStyle(header).position === "sticky";
    return (sticky ? header.offsetHeight : 0) + SPOT_PADDING + 4;
  }

  function place() {
    const width = document.documentElement.clientWidth;
    const height = window.innerHeight;
    const bubbleWidth = bubble.offsetWidth;
    const bubbleHeight = bubble.offsetHeight;
    const rect = target?.isConnected ? target.getBoundingClientRect() : null;
    spot.hidden = !rect;
    layer.classList.toggle("tour-layer-plain", !rect);

    let side = "none";
    let left = (width - bubbleWidth) / 2;
    let top = height - bubbleHeight - EDGE;
    if (rect) {
      const box = {
        left: Math.max(2, rect.left - SPOT_PADDING),
        top: Math.max(2, rect.top - SPOT_PADDING),
        right: Math.min(width - 2, rect.right + SPOT_PADDING),
        bottom: Math.min(height - 2, rect.bottom + SPOT_PADDING)
      };
      Object.assign(spot.style, {
        left: `${box.left}px`,
        top: `${box.top}px`,
        width: `${Math.max(0, box.right - box.left)}px`,
        height: `${Math.max(0, box.bottom - box.top)}px`
      });
      const centerX = (box.left + box.right) / 2;
      const centerY = (box.top + box.bottom) / 2;
      const needed = bubbleHeight + GAP + EDGE;
      if (height - box.bottom >= needed) side = "below";
      else if (box.top >= needed) side = "above";
      else if (width - box.right >= bubbleWidth + GAP + EDGE) side = "right";
      else if (box.left >= bubbleWidth + GAP + EDGE) side = "left";

      if (side === "below" || side === "above") {
        left = clamp(centerX - bubbleWidth / 2, EDGE, width - bubbleWidth - EDGE);
        top = side === "below" ? box.bottom + GAP : box.top - GAP - bubbleHeight;
        tail.style.left = `${clamp(centerX - left, TAIL_INSET, bubbleWidth - TAIL_INSET)}px`;
        tail.style.top = "";
      } else if (side !== "none") {
        left = side === "right" ? box.right + GAP : box.left - GAP - bubbleWidth;
        top = clamp(centerY - bubbleHeight / 2, EDGE, height - bubbleHeight - EDGE);
        tail.style.top = `${clamp(centerY - top, TAIL_INSET, bubbleHeight - TAIL_INSET)}px`;
        tail.style.left = "";
      }
    }
    bubble.dataset.side = side;
    bubble.style.left = `${left}px`;
    bubble.style.top = `${Math.max(EDGE, top)}px`;
    return side;
  }

  function schedulePlace() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(place);
  }

  function close() {
    cancelAnimationFrame(frame);
    window.removeEventListener("resize", schedulePlace);
    window.removeEventListener("scroll", schedulePlace, true);
    document.removeEventListener("keydown", onKeydown, true);
    signal.removeEventListener("abort", close);
    setMenuOpen(false);
    layer.remove();
  }

  function finish(focusTarget) {
    close();
    if (focusTarget?.isConnected && isVisible(focusTarget)) focusTarget.focus({ preventScroll: true });
  }

  function next() {
    if (index < steps.length - 1) {
      show(index + 1);
      return;
    }
    markSeen(route);
    // Der letzte Schritt der Startseite übergibt an die echte Schaltfläche.
    finish(steps[index].next ? target : previouslyFocused);
  }

  function quit() {
    endTour();
    finish(previouslyFocused);
  }

  function onKeydown(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      quit();
    } else if (event.key === "Tab") {
      const buttons = [endBtn, backBtn, nextBtn].filter((button) => !button.hidden);
      const position = buttons.indexOf(document.activeElement);
      event.preventDefault();
      buttons[(position + (event.shiftKey ? -1 : 1) + buttons.length) % buttons.length].focus();
    }
  }

  document.body.appendChild(layer);
  window.addEventListener("resize", schedulePlace);
  window.addEventListener("scroll", schedulePlace, true);
  document.addEventListener("keydown", onKeydown, true);
  signal.addEventListener("abort", close, { once: true });
  show(0);
}
