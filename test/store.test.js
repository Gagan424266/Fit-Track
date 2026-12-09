import assert from "node:assert/strict";
import test from "node:test";
import { analyzeSession } from "../src/formulas.js";
import { emptyState, importPayload, workoutToSession } from "../src/store.js";

const audited = {
  v: 1,
  id: "audit-dec6",
  entries: [
    {
      kind: "workout",
      date: "2026-12-06",
      activity: "walk",
      distance_km: 0.93,
      duration_min: "11:59",
      hr_avg: 99,
      steps: 1265,
      started_at: "2026-12-06T06:44:00+05:30",
      elevation_gain_m: 3,
      watch_kcal: 76,
      weight_kg: 85.5,
    },
    {
      kind: "workout",
      date: "2026-12-06",
      activity: "run",
      distance_km: 3.737,
      duration_min: "27:17",
      hr_avg: 169,
      steps: 4247,
      started_at: "2026-12-06T07:00:00+05:30",
      elevation_gain_m: 4,
      watch_kcal: 348,
      weight_kg: 85.5,
    },
  ],
};

test("audited sessions import once and keep the formula burn", () => {
  const first = importPayload(emptyState(), audited);
  assert.equal(first.added, 2);
  const walk = first.state.logs.find((item) => item.activity === "walk");
  const run = first.state.logs.find((item) => item.activity === "run");
  const walkBurn = analyzeSession(workoutToSession(walk));
  const runBurn = analyzeSession(workoutToSession(run));
  assert.ok(walkBurn.netKcal < 41);
  assert.ok(walkBurn.grossKcal < 60);
  assert.notEqual(Math.round(walkBurn.grossKcal), 76);
  assert.ok(Math.abs(runBurn.netKcal - 313.1) < 0.1);

  const second = importPayload(first.state, audited);
  assert.equal(second.added, 0);
  assert.equal(second.state.logs.length, 2);
  assert.match(second.messages[0], /already saved/);
});

test("the same workout start time is not logged twice from a new chat", () => {
  const first = importPayload(emptyState(), audited);
  const again = importPayload(first.state, {
    v: 1,
    id: "later-chat",
    entries: [audited.entries[0]],
  });
  assert.equal(again.added, 0);
  assert.equal(again.state.logs.length, 2);
  assert.match(again.messages.join(" "), /duplicate/);
});

test("a cold-morning body-fat jump is kept in the log and not applied", () => {
  const result = importPayload(emptyState(), {
    v: 1,
    id: "bf",
    entries: [{ kind: "body", date: "2026-12-09", weight_kg: 85.3, body_fat_pct: 30.5, waist_cm: 96 }],
  });
  assert.equal(result.state.profile.weightKg, 85.3);
  assert.equal(result.state.profile.bodyFatPct, 27.8);
  assert.equal(result.state.logs[0].kind, "body");
  assert.equal(result.state.logs[0].waistCm, 96);
  assert.match(result.messages.join(" "), /not saved/);
});

test("an explicit body-fat save is applied", () => {
  const result = importPayload(emptyState(), {
    v: 1,
    id: "bf-ok",
    entries: [{ kind: "body", date: "2026-12-09", body_fat_pct: 26.4, save_body_fat: true }],
  });
  assert.equal(result.state.profile.bodyFatPct, 26.4);
});
