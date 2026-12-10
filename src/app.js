import { loadWorkbook, num } from "./sheet.js";

const app = document.querySelector("#app");
const CACHE_KEY = "fit-track-sheet-v2";

let book = readCache();
let selectedDate = latestDate(book);
let banner = book ? "" : "Loading the sheet…";
let warn = false;
let syncing = false;

render();
sync();

function render() {
  const profile = book?.profile || {};
  const latest = latestRow(book?.summary || []);
  const day = (book?.summary || []).find((row) => row.Date === selectedDate) || latest;
  const logs = (book?.logs || []).filter((row) => row.Date === selectedDate);
  const dates = datesIn(book?.summary || []);
  const weight = num(day?.Effective_Weight_kg) ?? num(profile.Latest_Weight_kg) ?? num(profile.Starting_Weight_kg);
  const fat = num(day?.Effective_BodyFat_Pct) ?? num(profile.Latest_BodyFat_Pct);
  const waistCm = num(day?.Effective_Waist_cm) ?? num(profile.Latest_Waist_cm);
  const startWeight = num(profile.Starting_Weight_kg) ?? 85.5;
  const targetWeight = num(profile.Target_Weight_kg) ?? 71;
  const startFat = num(profile.Starting_BodyFat_Pct) ?? 27.8;
  const targetFat = num(profile.Target_BodyFat_Pct) ?? 13;
  const startWaist = num(profile.Starting_Waist_cm) ?? 104.14;
  const healthyWaist = num(profile.Target_Waist_Healthy_cm) ?? 88.9;
  const absWaist = num(profile.Target_Waist_Abs_cm) ?? 81.3;
  const intakeTarget = num(profile.Target_Intake_kcal) ?? 2000;
  const proteinTarget = num(profile.Target_Protein_g) ?? 135;
  const heightCm = num(profile.Height_cm) ?? 177.8;
  const deficit = sum(book?.summary, "Net_Deficit_kcal");
  const fatLossG = sum(book?.summary, "Est_Fat_Loss_g");
  const whtr = num(day?.Waist_to_Height_Ratio) ?? (waistCm != null ? waistCm / heightCm : null);
  const bmi = num(day?.BMI) ?? num(profile.Current_BMI);

  app.innerHTML = `
    <main class="app">
      <header class="top">
        <div>
          <h1>Fit-Track</h1>
          <p class="lede">${line([
            weight != null ? `${fmt(weight, 1)} kg` : "",
            fat != null ? `${fmt(fat, 1)}% fat` : "",
            waistCm != null ? `${fmt(inches(waistCm), 1)} in waist` : "",
          ])}</p>
        </div>
        <button class="btn" id="sync" type="button" ${syncing ? "disabled" : ""}>${syncing ? "Syncing…" : "Sync"}</button>
      </header>
      ${banner ? `<p class="banner${warn ? " warn" : ""}">${esc(banner)}</p>` : ""}
      ${book ? bodyCard({
        weight, fat, waistCm, startWeight, targetWeight, startFat, targetFat, startWaist, healthyWaist, absWaist, whtr, bmi, heightCm, latest, profile,
      }) : ""}
      ${book ? totalsCard(deficit, fatLossG, book.summary.length) : ""}
      ${book ? dayBlock({ day, logs, dates, intakeTarget, proteinTarget }) : ""}
    </main>
  `;
  document.querySelector("#sync").onclick = () => sync();
  document.querySelector("#prev")?.addEventListener("click", () => shift(-1));
  document.querySelector("#next")?.addEventListener("click", () => shift(1));
}

function bodyCard(view) {
  const weightPct = progress(view.startWeight, view.weight, view.targetWeight);
  const fatPct = progress(view.startFat, view.fat, view.targetFat);
  const waistPct = progress(view.startWaist, view.waistCm, view.absWaist);
  const fatMass = num(view.latest?.Fat_Mass_kg) ?? num(view.profile.Current_Fat_Mass_kg);
  const leanMass = num(view.latest?.Lean_Mass_kg) ?? num(view.profile.Current_Lean_Mass_kg);
  return `
    <section class="stack">
      <article class="card">
        <h2>Toward ${fmt(view.targetWeight, 1)} kg and ${fmt(view.targetFat, 1)}% fat</h2>
        ${meter("Weight", `${fmt(view.weight, 1)} kg`, `${fmt(view.startWeight, 1)} → ${fmt(view.targetWeight, 1)} kg`, weightPct)}
        ${meter("Body fat", `${fmt(view.fat, 1)}%`, `${fmt(view.startFat, 1)}% → ${fmt(view.targetFat, 1)}%`, fatPct)}
        ${meter("Waist", `${fmt(inches(view.waistCm), 1)} in · ${fmt(view.waistCm, 2)} cm`, `Abs line ${fmt(inches(view.absWaist), 1)} in · ${fmt(view.absWaist, 1)} cm`, waistPct)}
        <div class="ref">
          <div><span class="label">Waist to height</span><strong>${fmt(view.whtr, 3)}</strong><span class="formula">Healthy is under 0.500 · ${fmt(inches(view.healthyWaist), 1)} in / ${fmt(view.healthyWaist, 1)} cm</span></div>
          <div><span class="label">BMI</span><strong>${fmt(view.bmi, 2)}</strong><span class="formula">Height ${feetInches(view.heightCm)} · ${fmt(view.heightCm, 1)} cm</span></div>
          <div><span class="label">Fat mass</span><strong>${fmt(fatMass, 2)} kg</strong></div>
          <div><span class="label">Lean mass</span><strong>${fmt(leanMass, 2)} kg</strong></div>
        </div>
      </article>
    </section>
  `;
}

function totalsCard(deficit, fatLossG, days) {
  return `
    <article class="card">
      <h2>Since the log started</h2>
      <div class="ref">
        <div><span class="label">Days</span><strong>${esc(days)}</strong></div>
        <div><span class="label">Logged deficit</span><strong>${fmt(deficit, 0)} kcal</strong></div>
        <div><span class="label">Estimated fat loss</span><strong>${fmt(fatLossG, 0)} g</strong><span class="formula">${fmt((fatLossG || 0) / 1000, 2)} kg from the sheet</span></div>
      </div>
    </article>
  `;
}

function dayBlock({ day, logs, dates, intakeTarget, proteinTarget }) {
  if (!day) return `<article class="card"><p class="formula">The sheet has no daily rows yet.</p></article>`;
  const food = num(day.Food_Intake_kcal);
  return `
    <section class="stack">
      <div class="day-switch">
        <button class="icon-btn" id="prev" type="button" aria-label="Previous day">←</button>
        <strong>${esc(formatDay(day.Date))}</strong>
        <button class="icon-btn" id="next" type="button" aria-label="Next day">→</button>
      </div>
      <section class="grid">
        <article class="card stat"><span class="label">Eaten</span><strong>${fmt(food, 0)}</strong><em>${food ? `of ${fmt(intakeTarget, 0)} kcal` : "No food logged"}</em></article>
        <article class="card stat"><span class="label">Protein</span><strong>${fmt(day.Protein_g, 0)}</strong><em>of ${fmt(proteinTarget, 0)} g</em></article>
        <article class="card stat"><span class="label">Net burn</span><strong>${fmt(day.Net_Active_Burn_kcal, 0)}</strong><em>${fmt(day.Gross_Burn_kcal, 0)} gross · watch ${fmt(day.Watch_Burn_kcal, 0)}</em></article>
        <article class="card stat"><span class="label">Deficit</span><strong>${fmt(day.Net_Deficit_kcal, 0)}</strong><em>Maintenance ${fmt(day.True_TDEE_kcal, 0)}</em></article>
        <article class="card stat"><span class="label">Walk</span><strong>${fmt(day.Walk_km, 2)}</strong><em>km</em></article>
        <article class="card stat"><span class="label">Run</span><strong>${fmt(day.Run_km, 2)}</strong><em>km · ${fmt(day.Total_Steps, 0)} steps</em></article>
      </section>
      ${logs.map(logCard).join("") || `<article class="card"><p class="formula">No raw rows for this day.</p></article>`}
    </section>
  `;
}

function logCard(row) {
  const type = String(row.Type || "").toUpperCase();
  const title = row.Activity_or_Meal || type || "Entry";
  const bits = [];
  if (num(row.Distance_km) != null) bits.push(`${fmt(row.Distance_km, 2)} km`);
  if (num(row.Duration_min) != null) bits.push(`${fmt(row.Duration_min, 1)} min`);
  if (num(row.Avg_Speed_kmh) != null) bits.push(`${fmt(row.Avg_Speed_kmh, 1)} km/h`);
  if (num(row.Avg_HR_bpm) != null) bits.push(`${fmt(row.Avg_HR_bpm, 0)} bpm`);
  if (num(row.Steps) != null) bits.push(`${fmt(row.Steps, 0)} steps`);
  const food = num(row.Food_Calories_kcal);
  const right = type === "MEAL" || (food != null && food > 0)
    ? `${fmt(food, 0)} kcal`
    : `${fmt(row.Calc_Net_Burn_kcal, 0)} net`;
  return `
    <article class="card entry">
      <header>
        <strong>${esc(title)}${row.Time ? ` · ${esc(row.Time)}` : ""}</strong>
        <span class="kcal">${esc(right)}</span>
      </header>
      ${bits.length ? `<p class="formula">${esc(bits.join(" · "))}</p>` : ""}
      ${num(row.Calc_Gross_Burn_kcal) != null && type !== "MEAL" ? `<p class="formula">Gross ${esc(fmt(row.Calc_Gross_Burn_kcal, 0))} · watch ${esc(fmt(row.Watch_Calories_kcal, 0))}${num(row.Protein_g) ? ` · ${esc(fmt(row.Protein_g, 0))} g protein` : ""}</p>` : ""}
      ${row.Details ? `<p class="formula">${esc(row.Details)}</p>` : ""}
      ${row.Notes ? `<p class="formula">${esc(row.Notes)}</p>` : ""}
    </article>
  `;
}

function meter(label, value, caption, pct) {
  const width = Math.max(0, Math.min(100, pct || 0));
  return `
    <div class="meter">
      <div class="meter-top"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>
      <div class="bar" aria-hidden="true"><span style="width:${width}%"></span></div>
      <p class="formula">${esc(caption)} · ${esc(Math.round(width))}% of the way</p>
    </div>
  `;
}

async function sync() {
  if (syncing) return;
  syncing = true;
  banner = book ? "Syncing the sheet…" : "Loading the sheet…";
  warn = false;
  render();
  try {
    book = await loadWorkbook();
    sessionStorage.setItem(CACHE_KEY, JSON.stringify(book));
    if (!datesIn(book.summary).includes(selectedDate)) selectedDate = latestDate(book);
    const when = new Date(book.fetchedAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
    const dayWord = book.summary.length === 1 ? "day" : "days";
    banner = `Synced at ${when}. ${book.summary.length} ${dayWord}, ${book.logs.length} rows.`;
    warn = false;
  } catch (error) {
    banner = error?.message || "The sheet did not load. Share Gagan_Fitness_DB as anyone with the link can view, then tap Sync.";
    warn = true;
  } finally {
    syncing = false;
    render();
  }
}

function shift(delta) {
  const dates = datesIn(book?.summary || []);
  const index = dates.indexOf(selectedDate);
  const next = dates[index + delta];
  if (!next) return;
  selectedDate = next;
  banner = "";
  render();
}

function readCache() {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function datesIn(rows) {
  return [...new Set(rows.map((row) => row.Date).filter(Boolean))].sort();
}

function latestDate(data) {
  const dates = datesIn(data?.summary || []);
  return dates[dates.length - 1] || "";
}

function latestRow(rows) {
  const date = datesIn(rows).at(-1);
  return rows.find((row) => row.Date === date) || null;
}

function sum(rows, key) {
  return (rows || []).reduce((total, row) => total + (num(row[key]) || 0), 0);
}

function progress(start, current, target) {
  if (start == null || current == null || target == null || start === target) return 0;
  return ((start - current) / (start - target)) * 100;
}

function inches(cm) {
  return cm == null ? null : cm / 2.54;
}

function feetInches(cm) {
  const total = Math.round(cm / 2.54);
  return `${Math.floor(total / 12)} ft ${total % 12} in`;
}

function line(parts) {
  return parts.filter(Boolean).join(" · ");
}

function fmt(value, digits) {
  const n = num(value);
  if (n == null) return "—";
  return n.toLocaleString("en-IN", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function formatDay(iso) {
  const date = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(date.getTime())) return iso || "—";
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[char]);
}
