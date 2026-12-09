/** Calorie model taken from the audited Galaxy Watch sessions.

Walk, flat: ACSM walking equation.
  VO2 = 0.1 × speed(m/min) + 3.5
  Which simplifies to net = 0.50 kcal per kg per km, independent of pace.
  Gross adds resting metabolism during the minutes the kilometer took,
  so a slower walk has a higher gross per km and the same net per km.

Run, flat: 0.98 kcal per kg per km net.
  This is the figure that matched the audited 3.737 km run (about 313 kcal
  net). Gross adds Katch-McArdle BMR across those minutes.
  ACSM running is about 1.00 kcal/kg/km and ran a little high versus that
  session, so it is not the saved number.

44 and 63 (walk) and 84 and 93 (run) are what those formulas produced at
85.5 kg and the paces in that chat. They are not fixed rates.

The Keytel heart-rate equation is only a check. At an easy walk near
99 bpm it reproduced the watch's 76 kcal, which was high versus distance.
*/

const KCAL_PER_KG_KM_WALK = 0.5;
const KCAL_PER_KG_KM_RUN = 0.98;
const REST_VO2 = 3.5;
const CLIMB_MIN_M = 8;
const CLIMB_EFFICIENCY = 0.25;
const JOULES_PER_KCAL = 4184;

export function parseDurationMin(value) {
  if (value == null || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const text = String(value).trim();
  const clock = text.match(/^(\d+):(\d{1,2})(?::(\d{1,2}))?$/);
  if (clock) {
    const hours = clock[3] == null ? 0 : Number(clock[1]);
    const minutes = clock[3] == null ? Number(clock[1]) : Number(clock[2]);
    const seconds = clock[3] == null ? Number(clock[2]) : Number(clock[3]);
    return hours * 60 + minutes + seconds / 60;
  }
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

export function katchBmr(weightKg, bodyFatPct) {
  if (!Number.isFinite(weightKg) || !Number.isFinite(bodyFatPct)) return null;
  if (bodyFatPct <= 0 || bodyFatPct >= 70) return null;
  const leanKg = weightKg * (1 - bodyFatPct / 100);
  return 370 + 21.6 * leanKg;
}

export function sedentaryBaseline(bmr) {
  if (!Number.isFinite(bmr)) return null;
  return bmr * 1.2;
}

export function keytelMaleKcalPerMin({ age, weightKg, vo2max, hr }) {
  if ([age, weightKg, vo2max, hr].some((v) => !Number.isFinite(v))) return null;
  const kjPerMin = -95.7735 + 0.271 * age + 0.394 * weightKg + 0.404 * vo2max + 0.634 * hr;
  return kjPerMin / 4.184;
}

export function climbKcal(weightKg, elevationGainM) {
  if (!Number.isFinite(elevationGainM) || elevationGainM < CLIMB_MIN_M) return 0;
  return (weightKg * elevationGainM * 9.81) / (JOULES_PER_KCAL * CLIMB_EFFICIENCY);
}

export function estimateDistanceKm(steps, activity) {
  if (!Number.isFinite(steps) || steps <= 0) return null;
  const strideM = activity === "run" ? 0.88 : 0.735;
  return (steps * strideM) / 1000;
}

export function analyzeSession({
  activity,
  distanceKm,
  durationMin,
  weightKg,
  elevationGainM = 0,
  bodyFatPct = null,
  age = null,
  hrAvg = null,
  vo2max = null,
  distanceEstimated = false,
}) {
  if (!Number.isFinite(distanceKm) || distanceKm <= 0) {
    return { ok: false, error: "Distance is missing." };
  }
  if (!Number.isFinite(durationMin) || durationMin <= 0) {
    return { ok: false, error: "Duration is missing." };
  }
  if (!Number.isFinite(weightKg) || weightKg <= 0) {
    return { ok: false, error: "Weight is missing." };
  }

  const speedKmh = distanceKm / (durationMin / 60);
  let kind = activity;
  if (kind !== "walk" && kind !== "run") {
    kind = speedKmh >= 7.5 ? "run" : "walk";
  }

  const climb = climbKcal(weightKg, elevationGainM);
  const hill = climb > 0;
  let net;
  let rest;
  let formula;

  if (kind === "walk") {
    net = KCAL_PER_KG_KM_WALK * weightKg * distanceKm + climb;
    rest = ((REST_VO2 * weightKg) / 200) * durationMin;
    formula = hill
      ? `Flat walk 0.50 × ${round1(weightKg)} kg × ${round2(distanceKm)} km, plus climb`
      : `Flat walk 0.50 × ${round1(weightKg)} kg × ${round2(distanceKm)} km, plus resting burn for ${round1(durationMin)} min`;
  } else {
    net = KCAL_PER_KG_KM_RUN * weightKg * distanceKm + climb;
    const bmr = katchBmr(weightKg, bodyFatPct);
    const restPerMin = bmr == null ? (REST_VO2 * weightKg) / 200 : bmr / 1440;
    rest = restPerMin * durationMin;
    formula = hill
      ? `Run 0.98 × ${round1(weightKg)} kg × ${round2(distanceKm)} km, plus climb and resting burn`
      : `Run 0.98 × ${round1(weightKg)} kg × ${round2(distanceKm)} km, plus resting burn for ${round1(durationMin)} min`;
  }

  const gross = net + rest;
  const keytelPerMin = keytelMaleKcalPerMin({ age, weightKg, vo2max, hr: hrAvg });
  const keytelKcal = keytelPerMin == null ? null : keytelPerMin * durationMin;
  const keytelUsed = false;
  let note = "";
  if (distanceEstimated) {
    note = "Distance was estimated from steps.";
  }
  if (kind === "walk" && keytelKcal != null && hrAvg < 110 && keytelKcal > gross * 1.08) {
    const hrNote = `Heart-rate math says ${Math.round(keytelKcal)} kcal. That is the watch-style overestimate at ${Math.round(hrAvg)} bpm, so it is not the saved burn.`;
    note = note ? `${note} ${hrNote}` : hrNote;
  }

  return {
    ok: true,
    activity: kind,
    speedKmh,
    netKcal: net,
    grossKcal: gross,
    restKcal: rest,
    climbKcal: climb,
    formula,
    keytelKcal,
    keytelUsed,
    note,
  };
}

export function referenceRates(weightKg, bodyFatPct) {
  const walk = analyzeSession({
    activity: "walk",
    distanceKm: 1,
    durationMin: 60 / 4.55,
    weightKg,
    bodyFatPct,
  });
  const run = analyzeSession({
    activity: "run",
    distanceKm: 1,
    durationMin: 60 / 8.22,
    weightKg,
    bodyFatPct,
  });
  return { walk, run };
}

export function dayEnergy({ weightKg, bodyFatPct, netKcal, eatenKcal }) {
  const bmr = katchBmr(weightKg, bodyFatPct);
  const baseline = sedentaryBaseline(bmr);
  if (baseline == null) return { bmr: null, baseline: null, tdee: null, deficit: null };
  const tdee = baseline + (Number.isFinite(netKcal) ? netKcal : 0);
  const deficit = Number.isFinite(eatenKcal) ? tdee - eatenKcal : null;
  return { bmr, baseline, tdee, deficit };
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

function round2(n) {
  return Math.round(n * 100) / 100;
}
