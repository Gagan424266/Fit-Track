import { analyzeSession, estimateDistanceKm, parseDurationMin } from "./formulas.js";

export const DEFAULT_PROFILE = {
  age: 26,
  heightCm: 178,
  sex: "male",
  weightKg: 85.5,
  bodyFatPct: 27.8,
  vo2max: 47.4,
  targetKcal: 2000,
  proteinTargetG: 130,
};

const STORAGE_KEY = "fit-track-v1";

export function emptyState() {
  return {
    profile: { ...DEFAULT_PROFILE },
    logs: [],
    imports: [],
  };
}

export function loadState() {
  if (typeof localStorage === "undefined") return emptyState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyState();
    const parsed = JSON.parse(raw);
    return {
      profile: { ...DEFAULT_PROFILE, ...(parsed.profile || {}) },
      logs: Array.isArray(parsed.logs) ? parsed.logs : [],
      imports: Array.isArray(parsed.imports) ? parsed.imports : [],
    };
  } catch {
    return emptyState();
  }
}

export function saveState(state) {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export function importPayload(state, payload) {
  const messages = [];
  if (!payload || payload.v !== 1 || !Array.isArray(payload.entries)) {
    return { state, messages: ["That log was not a Fit-Track entry."], added: 0 };
  }
  const importId = String(payload.id || hashString(JSON.stringify(payload.entries)));
  if (state.imports.includes(importId)) {
    return { state, messages: ["This log link was already saved."], added: 0 };
  }

  const entries = payload.entries.slice(0, 40);
  let profile = { ...state.profile };
  const bodyNotes = applyBodyEntries(entries, profile, messages);
  profile = bodyNotes.profile;

  const logs = state.logs.slice();
  let added = 0;

  entries.forEach((entry, index) => {
    if (!entry) return;
    if (entry.kind === "body") {
      const body = buildBody(entry, importId, index);
      if (body) {
        logs.push(body);
        added += 1;
      }
      return;
    }
    if (entry.kind === "meal") {
      const meal = buildMeal(entry, importId, index);
      if (!meal) {
        messages.push("A meal was skipped because calories were missing.");
        return;
      }
      logs.push(meal);
      added += 1;
      return;
    }
    if (entry.kind === "workout") {
      const workout = buildWorkout(entry, profile);
      if (!workout) {
        messages.push("A workout was skipped because distance or duration was missing.");
        return;
      }
      if (logs.some((item) => item.kind === "workout" && item.id === workout.id)) {
        messages.push(`Skipped a duplicate ${workout.activity} at ${workout.startedAt || workout.date}.`);
        return;
      }
      const burn = analyzeSession(workoutToSession(workout));
      if (!burn.ok) {
        messages.push(burn.error);
        return;
      }
      logs.push(workout);
      added += 1;
    }
  });

  if (added === 0 && messages.length === 0) {
    messages.push("Nothing new to save.");
  }

  return {
    state: {
      profile,
      logs,
      imports: state.imports.concat(importId),
    },
    messages,
    added,
  };
}

export function addManual(state, entry) {
  return importPayload(state, { v: 1, id: `manual-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, entries: [entry] });
}

function applyBodyEntries(entries, profile, messages) {
  let next = { ...profile };
  for (const entry of entries) {
    if (!entry || entry.kind !== "body" || !dateOrNull(entry.date)) continue;
    const weight = num(entry.weight_kg);
    if (weight != null && weight >= 40 && weight <= 250) {
      next.weightKg = weight;
      messages.push(`Weight saved at ${round1(weight)} kg.`);
    }
    const forced = entry.save_body_fat === true || entry.save_body_fat === "true";
    const bf = num(entry.body_fat_pct);
    if (bf != null && bf > 3 && bf < 60) {
      if (forced || Math.abs(bf - next.bodyFatPct) <= 1.5) {
        next.bodyFatPct = bf;
        messages.push(`Body fat saved at ${round1(bf)}%.`);
      } else {
        messages.push(
          `Body fat ${round1(bf)}% was not saved. It is more than 1.5 points away from ${round1(next.bodyFatPct)}%, which is the cold-morning watch pattern.`,
        );
      }
    }
  }
  return { profile: next };
}

function buildBody(entry, importId, index) {
  const date = dateOrNull(entry.date);
  if (!date) return null;
  const weightKg = num(entry.weight_kg);
  const bodyFatPct = num(entry.body_fat_pct);
  const waistCm = num(entry.waist_cm);
  if (weightKg == null && bodyFatPct == null && waistCm == null) return null;
  return {
    id: `b|${importId}|${index}`,
    kind: "body",
    date,
    weightKg,
    bodyFatPct,
    waistCm,
    bodyFatSaved: entry.save_body_fat === true || entry.save_body_fat === "true",
  };
}

function buildMeal(entry, importId, index) {
  const kcal = num(entry.kcal);
  if (kcal == null || kcal < 0) return null;
  const date = dateOrNull(entry.date);
  if (!date) return null;
  return {
    id: `m|${importId}|${index}`,
    kind: "meal",
    date,
    name: String(entry.name || "Meal").slice(0, 160),
    kcal,
    proteinG: Math.max(0, num(entry.protein_g) || 0),
  };
}

function buildWorkout(entry, profile) {
  const date = dateOrNull(entry.date);
  const durationMin = parseDurationMin(entry.duration_min);
  let activity = entry.activity === "run" || entry.activity === "walk" ? entry.activity : "auto";
  let distanceKm = num(entry.distance_km);
  let distanceEstimated = false;
  if ((distanceKm == null || distanceKm <= 0) && num(entry.steps) != null) {
    const guessActivity = activity === "auto" ? "walk" : activity;
    distanceKm = estimateDistanceKm(num(entry.steps), guessActivity);
    distanceEstimated = distanceKm != null;
  }
  if (!date || distanceKm == null || distanceKm <= 0 || durationMin == null || durationMin <= 0) return null;
  const weightKg = num(entry.weight_kg) || profile.weightKg;
  const startedAt = entry.started_at ? String(entry.started_at) : "";
  const id = startedAt
    ? `w|${date}|${activity}|${startedAt}`
    : `w|${date}|${activity}|${round3(distanceKm)}|${round3(durationMin)}`;
  return {
    id,
    kind: "workout",
    date,
    activity,
    distanceKm,
    durationMin,
    elevationGainM: num(entry.elevation_gain_m) || 0,
    hrAvg: num(entry.hr_avg),
    steps: num(entry.steps),
    startedAt,
    weightKg,
    bodyFatPct: profile.bodyFatPct,
    age: profile.age,
    vo2max: profile.vo2max,
    watchKcal: num(entry.watch_kcal),
    distanceEstimated,
  };
}

export function workoutToSession(workout) {
  return {
    activity: workout.activity,
    distanceKm: workout.distanceKm,
    durationMin: workout.durationMin,
    weightKg: workout.weightKg,
    elevationGainM: workout.elevationGainM,
    bodyFatPct: workout.bodyFatPct,
    age: workout.age,
    hrAvg: workout.hrAvg,
    vo2max: workout.vo2max,
    distanceEstimated: workout.distanceEstimated,
  };
}

export function logsOn(logs, date) {
  return logs.filter((item) => item.date === date);
}

function num(value) {
  if (value == null || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const match = String(value).replace(/,/g, "").match(/-?\d+(\.\d+)?/);
  if (!match) return null;
  const n = Number(match[0]);
  return Number.isFinite(n) ? n : null;
}

function dateOrNull(value) {
  const text = String(value || "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null;
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

function round3(n) {
  return Math.round(n * 1000) / 1000;
}

function hashString(text) {
  let h = 5381;
  for (let i = 0; i < text.length; i += 1) h = (h * 33) ^ text.charCodeAt(i);
  return `h${(h >>> 0).toString(36)}`;
}
