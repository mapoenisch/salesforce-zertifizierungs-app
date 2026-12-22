import assert from "node:assert/strict";
import test from "node:test";
import { backupReminderDue } from "../sfz_app/js/backupReminder.js";

const now = new Date("2026-12-22T12:00:00Z");
const event = (daysAgo) => ({ ts: new Date(now - daysAgo * 86400000).toISOString() });

test("ohne Lernaktivität gibt es keinen Hinweis", () => {
  assert.equal(backupReminderDue([], null, now), false);
});

test("nie gesichert: Hinweis erst ab 7 Tagen nach der ersten Aktivität", () => {
  assert.equal(backupReminderDue([event(6)], null, now), false);
  assert.equal(backupReminderDue([event(1), event(8)], null, now), true);
});

test("nach einer Sicherung: Hinweis erst ab 7 Tagen und nur bei neuem Lernstand", () => {
  assert.equal(backupReminderDue([event(2)], event(3).ts, now), false);
  assert.equal(backupReminderDue([event(2)], event(8).ts, now), true);
  assert.equal(backupReminderDue([event(20)], event(8).ts, now), false);
});
