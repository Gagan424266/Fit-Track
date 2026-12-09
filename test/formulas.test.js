import assert from "node:assert/strict";
import test from "node:test";
import {
  analyzeSession,
  dayEnergy,
  katchBmr,
  keytelMaleKcalPerMin,
  parseDurationMin,
  referenceRates,
} from "../src/formulas.js";

const WEIGHT = 85.5;
const FAT = 27.8;

test("11:59 is 11.983 minutes", () => {
  assert.ok(Math.abs(parseDurationMin("11:59") - (11 + 59 / 60)) < 1e-9);
  assert.ok(Math.abs(parseDurationMin("27:17") - (27 + 17 / 60)) < 1e-9);
});

test("audited flat walk matches ACSM net and gross, not the watch", () => {
  const durationMin = 11 + 59 / 60;
  const burn = analyzeSession({
    activity: "walk",
    distanceKm: 0.93,
    durationMin,
    weightKg: WEIGHT,
    elevationGainM: 3,
    bodyFatPct: FAT,
    age: 26,
    hrAvg: 99,
    vo2max: 47.4,
  });
  assert.equal(burn.ok, true);
  assert.equal(burn.climbKcal, 0);
  assert.ok(Math.abs(burn.netKcal - 0.5 * WEIGHT * 0.93) < 1e-9);
  assert.ok(burn.netKcal > 39 && burn.netKcal < 41);
  assert.ok(burn.grossKcal > 56 && burn.grossKcal < 60);
  assert.equal(burn.keytelUsed, false);
  assert.ok(burn.keytelKcal > 74 && burn.keytelKcal < 79);
  assert.match(burn.note, /not the saved burn/);
});

test("Keytel equation reproduces the watch 76 kcal", () => {
  const perMin = keytelMaleKcalPerMin({ age: 26, weightKg: WEIGHT, vo2max: 47.4, hr: 99 });
  const total = perMin * (11 + 59 / 60);
  assert.ok(Math.abs(perMin - 6.423) < 0.01);
  assert.ok(Math.abs(total - 76.97) < 0.05);
});

test("audited run uses 0.98 kcal/kg/km plus Katch resting burn", () => {
  const durationMin = 27 + 17 / 60;
  const distanceKm = 3.737;
  const burn = analyzeSession({
    activity: "run",
    distanceKm,
    durationMin,
    weightKg: WEIGHT,
    elevationGainM: 4,
    bodyFatPct: FAT,
    age: 26,
    hrAvg: 169,
    vo2max: 47.4,
  });
  const bmr = katchBmr(WEIGHT, FAT);
  assert.ok(Math.abs(bmr - 1703.4) < 0.2);
  assert.ok(Math.abs(burn.netKcal - 0.98 * WEIGHT * distanceKm) < 1e-6);
  assert.ok(Math.abs(burn.netKcal - 313.1) < 0.1);
  assert.ok(Math.abs(burn.restKcal - (bmr / 1440) * durationMin) < 1e-6);
  assert.ok(burn.grossKcal > 343 && burn.grossKcal < 348);
});

test("per-km figures move when weight moves", () => {
  const atStart = referenceRates(WEIGHT, FAT);
  const lighter = referenceRates(84, FAT);
  assert.ok(atStart.walk.netKcal > 42 && atStart.walk.netKcal < 44);
  assert.ok(atStart.walk.grossKcal > 61 && atStart.walk.grossKcal < 65);
  assert.ok(atStart.run.netKcal > 82 && atStart.run.netKcal < 86);
  assert.ok(atStart.run.grossKcal > 90 && atStart.run.grossKcal < 95);
  assert.ok(lighter.walk.netKcal < atStart.walk.netKcal);
  assert.ok(Math.abs(lighter.run.netKcal - 0.98 * 84) < 1e-9);
});

test("a real hill is added and GPS noise is not", () => {
  const flat = analyzeSession({
    activity: "walk",
    distanceKm: 1,
    durationMin: 13,
    weightKg: WEIGHT,
    elevationGainM: 3,
  });
  const hill = analyzeSession({
    activity: "walk",
    distanceKm: 1,
    durationMin: 13,
    weightKg: WEIGHT,
    elevationGainM: 40,
  });
  assert.equal(flat.climbKcal, 0);
  assert.ok(hill.climbKcal > 25);
  assert.ok(hill.netKcal > flat.netKcal + 25);
});

test("maintenance uses BMR times 1.2 plus net burn only", () => {
  const energy = dayEnergy({ weightKg: WEIGHT, bodyFatPct: FAT, netKcal: 710, eatenKcal: 2000 });
  assert.ok(energy.baseline > 2030 && energy.baseline < 2060);
  assert.ok(Math.abs(energy.tdee - (energy.baseline + 710)) < 1e-9);
  assert.ok(Math.abs(energy.deficit - (energy.tdee - 2000)) < 1e-9);
});
