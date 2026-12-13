import { loadWorkbook, num } from "./sheet.js";

const app = document.querySelector("#app");
const CACHE_KEY = "fit-track-sheet-v6";
const DEFICIT_COLOR = "#92e82a";
const SURPLUS_COLOR = "#ffd60a";
const MOVE_GOAL = 500;
const STEP_GOAL = 10000;
const TABS = [
  ["today", "Today", iconRings],
  ["body", "Body", iconBody],
  ["activity", "Activity", iconRun],
  ["food", "Food", iconFood],
  ["log", "Log", iconList],
  ["reports", "Report", iconReport],
];

let book = readCache();
let selectedDate = latestDate(book);
let tab = "today";
let reportSpan = "week";
let reportCursor = 0;
let banner = book ? "" : "Loading the sheet…";
let warn = false;
let syncing = false;

render();
sync();

function render() {
  const view = model();
  app.innerHTML = `
    <main class="app">
      <header class="top">
        <div>
          <p class="eyebrow">${esc(tabLabel(tab))}</p>
          <h1>${esc(headingTitle(view))}</h1>
        </div>
        <div class="daybar">
          <button id="prev" type="button" aria-label="${tab === "reports" ? "Previous week" : "Previous day"}">‹</button>
          <button class="sync${syncing ? " spin" : ""}" id="sync" type="button" aria-label="Sync" ${syncing ? "disabled" : ""}>${iconSync()}</button>
          <button id="next" type="button" aria-label="${tab === "reports" ? "Next week" : "Next day"}">›</button>
        </div>
      </header>
      ${banner ? `<p class="banner${warn ? " warn" : ""}">${esc(banner)}</p>` : ""}
      <div class="panel">${book ? panels(view) : `<p class="empty">${esc(banner || "Waiting for the sheet.")}</p>`}</div>
      <nav class="tabs">${TABS.map(([id, label, icon]) => `
        <button type="button" data-tab="${id}" aria-selected="${tab === id}">
          ${icon()}
          ${esc(label)}
        </button>`).join("")}
      </nav>
    </main>
  `;
  document.querySelector("#sync").onclick = () => sync();
  document.querySelector("#prev").onclick = () => shift(-1);
  document.querySelector("#next").onclick = () => shift(1);
  document.querySelectorAll("[data-tab]").forEach((button) => {
    button.onclick = () => {
      tab = button.dataset.tab;
      if (tab === "reports") reportCursor = reportIndexFor(selectedDate);
      render();
    };
  });
  document.querySelectorAll("[data-open-month]").forEach((button) => {
    button.onclick = () => {
      tab = "reports";
      reportSpan = "week";
      reportCursor = reportIndexFor(selectedDate);
      render();
      document.querySelector("#monthly")?.scrollIntoView({ block: "start" });
    };
  });
  document.querySelectorAll("[data-date]").forEach((button) => {
    button.onclick = () => {
      selectedDate = button.dataset.date;
      banner = "";
      render();
    };
  });
}

function panels(view) {
  if (tab === "body") return bodyPanel(view);
  if (tab === "activity") return activityPanel(view);
  if (tab === "food") return foodPanel(view);
  if (tab === "log") return logPanel(view);
  if (tab === "reports") return reportsPanel(view);
  return todayPanel(view);
}

function todayPanel(view) {
  const day = view.day;
  const net = num(day?.Net_Active_Burn_kcal) || 0;
  const steps = num(day?.Total_Steps) || 0;
  const protein = num(day?.Protein_g) || 0;
  return `
    <section class="hero">
      ${ringStack([
        { color: "#fa114f", value: net, goal: MOVE_GOAL },
        { color: "#92e82a", value: steps, goal: STEP_GOAL },
        { color: "#1ee4e1", value: protein, goal: view.proteinTarget },
      ], fmt(net, 0), "kcal net")}
      <ul class="legend">
        ${legendItem("#fa114f", "Move", "Active burn", `${fmt(net, 0)} / ${fmt(MOVE_GOAL, 0)}`)}
        ${legendItem("#92e82a", "Steps", "Daily steps", `${fmt(steps, 0)} / ${fmt(STEP_GOAL, 0)}`)}
        ${legendItem("#1ee4e1", "Protein", `of ${fmt(view.proteinTarget, 0)} g`, `${fmt(protein, 0)} g`)}
      </ul>
    </section>
    <section class="tiles">
      ${tile("Eaten", fmt(day?.Food_Intake_kcal, 0), foodNote(day, view.intakeTarget), "#1ee4e1")}
      ${balanceTile(day?.Net_Deficit_kcal, `Maintenance ${fmt(day?.True_TDEE_kcal, 0)}`)}
      ${tile("Walk", fmt(day?.Walk_km, 2), "kilometres", "#92e82a")}
      ${tile("Run", fmt(day?.Run_km, 2), "kilometres", "#ffd60a")}
    </section>
    ${monthShortcut()}
    ${recentDays()}
  `;
}

function bodyPanel(view) {
  const weightPct = clampPct(progress(view.startWeight, view.weight, view.targetWeight));
  const fatPct = clampPct(progress(view.startFat, view.fat, view.targetFat));
  const waistPct = clampPct(progress(view.startWaist, view.waistCm, view.absWaist));
  const fatMass = num(view.latest?.Fat_Mass_kg) ?? num(view.profile.Current_Fat_Mass_kg) ?? 0;
  const leanMass = num(view.latest?.Lean_Mass_kg) ?? num(view.profile.Current_Lean_Mass_kg) ?? 0;
  const totalMass = fatMass + leanMass || 1;
  return `
    <section class="pair">
      <article class="card">
        ${miniRing("#fa114f", weightPct)}
        <p class="k">Weight</p>
        <strong class="statline">${esc(fmt(view.weight, 1))}</strong>
        <p>${esc(fmt(view.startWeight, 1))} kg toward ${esc(fmt(view.targetWeight, 1))} kg</p>
      </article>
      <article class="card">
        ${miniRing("#92e82a", fatPct)}
        <p class="k">Body fat</p>
        <strong class="statline">${esc(fmt(view.fat, 1))}%</strong>
        <p>${esc(fmt(view.startFat, 1))}% toward ${esc(fmt(view.targetFat, 1))}%</p>
      </article>
    </section>
    <article class="card" style="margin-top:10px">
      <h2>Waist</h2>
      <strong class="statline">${esc(fmt(inches(view.waistCm), 1))} in</strong>
      <p>${esc(fmt(view.waistCm, 2))} cm · height ${esc(feetInches(view.heightCm))} · waist/height ${esc(fmt(view.whtr, 3))}</p>
      <p>Healthy under 0.50 is ${esc(fmt(inches(view.healthyWaist), 1))} in. Abs line is ${esc(fmt(inches(view.absWaist), 1))} in / ${esc(fmt(view.absWaist, 1))} cm. ${esc(Math.round(waistPct))}% of that distance.</p>
      <h2 style="margin-top:16px">Composition</h2>
      <div class="split" aria-hidden="true">
        <span class="fat" style="width:${(fatMass / totalMass) * 100}%"></span>
        <span class="lean" style="width:${(leanMass / totalMass) * 100}%"></span>
      </div>
      <p>${esc(fmt(fatMass, 2))} kg fat · ${esc(fmt(leanMass, 2))} kg lean · BMI ${esc(fmt(view.bmi, 2))}</p>
    </article>
    <section class="tiles">
      ${balanceTile(view.deficit, "across saved days")}
      ${fatChangeTile(view.fatLossG)}
    </section>
  `;
}

function activityPanel(view) {
  const workouts = view.logs.filter((row) => String(row.Type || "").toUpperCase() === "WORKOUT");
  return `
    <section class="tiles">
      ${tile("Net burn", fmt(view.day?.Net_Active_Burn_kcal, 0), `${fmt(view.day?.Gross_Burn_kcal, 0)} gross`, "#fa114f")}
      ${tile("Watch", fmt(view.day?.Watch_Burn_kcal, 0), "workout calories", "#ffd60a")}
      ${tile("Steps", fmt(view.day?.Total_Steps, 0), "on this day", "#92e82a")}
      ${tile("Distance", fmt((num(view.day?.Walk_km) || 0) + (num(view.day?.Run_km) || 0), 2), "walk + run km", "#1ee4e1")}
    </section>
    <h2 class="section-title">Sessions</h2>
    ${workouts.map(sessionCard).join("") || `<p class="empty">No workouts on this day.</p>`}
  `;
}

function foodPanel(view) {
  const meals = [...view.meals].sort((a, b) => mealMinutes(a.Time) - mealMinutes(b.Time));
  const kcal = total(meals, "Calories_kcal") || num(view.day?.Food_Intake_kcal) || 0;
  const protein = total(meals, "Protein_g") || num(view.day?.Protein_g) || 0;
  const carbs = total(meals, "Carbs_g") || num(view.day?.Carbs_g) || 0;
  const fat = total(meals, "Fat_g") || num(view.day?.Fat_g) || 0;
  const macroKcal = protein * 4 + carbs * 4 + fat * 9 || 1;
  return `
    <section class="hero">
      ${ringStack([
        { color: "#1ee4e1", value: kcal, goal: view.intakeTarget },
        { color: "#92e82a", value: protein, goal: view.proteinTarget },
      ], fmt(kcal, 0), "kcal eaten")}
      <ul class="legend">
        ${legendItem("#1ee4e1", "Calories", `of ${fmt(view.intakeTarget, 0)}`, fmt(kcal, 0))}
        ${legendItem("#92e82a", "Protein", `of ${fmt(view.proteinTarget, 0)} g`, `${fmt(protein, 1)} g`)}
        ${legendItem("#ffd60a", "Carbs", "grams", `${fmt(carbs, 0)} g`)}
        ${legendItem("#fa114f", "Fat", "grams", `${fmt(fat, 1)} g`)}
      </ul>
    </section>
    <article class="card" style="margin-top:14px">
      <h2>Macros</h2>
      <div class="split" aria-hidden="true">
        <span class="protein" style="width:${(protein * 4 / macroKcal) * 100}%"></span>
        <span class="carbs" style="width:${(carbs * 4 / macroKcal) * 100}%"></span>
        <span class="fat" style="width:${(fat * 9 / macroKcal) * 100}%"></span>
      </div>
      <p>${esc(fmt(protein, 1))} g protein · ${esc(fmt(carbs, 0))} g carbs · ${esc(fmt(fat, 1))} g fat</p>
    </article>
    <h2 class="section-title">Meals</h2>
    ${meals.map(mealCard).join("") || `<p class="empty">No meals on this day.</p>`}
  `;
}

function mealCard(row) {
  const macros = [
    num(row.Protein_g) != null ? `${fmt(row.Protein_g, 1)} g protein` : "",
    num(row.Carbs_g) != null ? `${fmt(row.Carbs_g, 0)} g carbs` : "",
    num(row.Fat_g) != null ? `${fmt(row.Fat_g, 1)} g fat` : "",
  ].filter(Boolean).join(" · ");
  return `
    <article class="session">
      <header>
        <h3>${esc(row.Meal_Type || "Meal")}</h3>
        <span class="kcal food">${esc(fmt(row.Calories_kcal, 0))} kcal</span>
      </header>
      <p class="meta">${esc(row.Time || "")}</p>
      <p class="meal-name">${esc(row.Food_Item || "")}</p>
      ${row.Portion_Details ? `<p>${esc(row.Portion_Details)}</p>` : ""}
      ${macros ? `<p>${esc(macros)}</p>` : ""}
      ${row.Notes ? `<details><summary>How this was estimated</summary><p>${esc(row.Notes)}</p></details>` : ""}
    </article>
  `;
}

function reportsPanel(view) {
  const months = rowsOf("month");
  const weeks = rowsOf("week");
  const week = weeks[Math.min(Math.max(reportCursor, 0), Math.max(weeks.length - 1, 0))] || null;
  return `
    <section id="monthly">
      <h2 class="section-title">Monthly</h2>
      ${months.map((report) => reportCard(view, report, "month")).join("") || `<p class="empty">No monthly report in the sheet yet.</p>`}
    </section>
    <section id="weekly">
      <h2 class="section-title">Weekly</h2>
      ${week ? reportCard(view, week, "week") : `<p class="empty">No weekly report in the sheet yet.</p>`}
    </section>
  `;
}

function reportCard(view, report, span) {
  const spanName = span === "month" ? "month" : "week";
  const suggestions = suggestionItems(report.Key_Suggestions);
  const variance = num(report.Weight_Variance_kg);
  return `
    <article class="card status">
      <h2>${esc(report.Report_ID || spanName)}</h2>
      <p>${esc(report.Status_Summary || "")}</p>
    </article>
    <h2 class="section-title">Scorecard</h2>
    <section class="tiles">
      ${tile("Days", fmt(report.Days_Logged, 0), "logged", "#1ee4e1")}
      ${tile("Steps", fmt(report.Avg_Daily_Steps, 0), "average / day", "#92e82a")}
      ${tile("Walk", fmt(report.Walk_km, 2), `km this ${spanName}`, "#92e82a")}
      ${tile("Run", fmt(report.Run_km, 2), `km this ${spanName}`, "#ffd60a")}
      ${tile("Net burn", fmt(report.Avg_Net_Burn_kcal, 0), "kcal / day", "#fa114f")}
      ${tile("Food", fmt(report.Avg_Food_Intake_kcal, 0), `of ${fmt(view.intakeTarget, 0)} kcal`, "#1ee4e1")}
      ${tile("Protein", fmt(report.Avg_Protein_g, 0), `of ${fmt(view.proteinTarget, 0)} g`, "#92e82a")}
      ${balanceTile(report.Total_Net_Deficit_kcal, `this ${spanName}`)}
    </section>
    <article class="card" style="margin-top:14px">
      <h2>Expected vs scale</h2>
      ${weightChart(report, span)}
      <div class="chart-key">
        <span><i style="background:#1ee4e1"></i>Expected ${esc(fmt(expectedWeight(report), 2))} kg</span>
        <span><i style="background:#fa114f"></i>Scale ${esc(fmt(report.End_Weight_kg, 2))} kg</span>
      </div>
    </article>
    <section class="tiles">
      ${expectedTile(report)}
      ${tile("Actual", signedKg(report.Actual_Weight_Change_kg), "scale change", "#fa114f")}
      ${tile("Variance", signedKg(variance), varianceNote(variance), variance != null && variance < 0 ? "#fa114f" : DEFICIT_COLOR)}
      ${tile("Waist", `${fmt(report.End_Waist_cm, 2)} cm`, `${fmt(report.End_BodyFat_Pct, 1)}% body fat`, "#ffd60a")}
    </section>
    <h2 class="section-title">Suggestions</h2>
    ${suggestions.length ? `<ol class="suggest">${suggestions.map((item, index) => `<li><b>${index + 1}</b><span>${esc(item)}</span></li>`).join("")}</ol>` : `<p class="empty">No suggestions on this report.</p>`}
  `;
}

function monthShortcut() {
  const month = rowsOf("month").at(-1);
  if (!month) return "";
  return `
    <button type="button" class="month-jump" data-open-month>
      <span class="k">Monthly report</span>
      <strong>${esc(periodTitle(month, "month"))}</strong>
      <em>${esc(month.Report_ID)} · ${esc(balanceText(month.Total_Net_Deficit_kcal))}</em>
    </button>
  `;
}

function balanceText(kcal) {
  const n = num(kcal);
  if (n == null) return "—";
  if (n < 0) return `${fmt(Math.abs(n), 0)} kcal surplus`;
  return `${n > 0 ? "+" : ""}${fmt(n, 0)} kcal deficit`;
}

function headingTitle(view) {
  if (tab === "reports") {
    const month = rowsOf("month").at(-1);
    if (month) return periodTitle(month, "month");
    if (view.report) return periodTitle(view.report, "week");
    return "Reports";
  }
  return view.date ? formatDay(view.date) : "Fit-Track";
}

function balanceTile(kcal, scope) {
  const n = num(kcal);
  if (n == null) return tile("Deficit", "—", scope, DEFICIT_COLOR);
  if (n < 0) return tile("Surplus", `${fmt(Math.abs(n), 0)} kcal`, scope, SURPLUS_COLOR);
  return tile("Deficit", `${n > 0 ? "+" : ""}${fmt(n, 0)} kcal`, scope, DEFICIT_COLOR);
}

function fatChangeTile(grams) {
  const n = num(grams);
  if (n == null) return tile("Est. fat loss", "—", "from the sheet", "#ffd60a");
  if (n < 0) return tile("Est. fat gain", `${fmt(Math.abs(n), 0)} g`, "from the surplus", SURPLUS_COLOR);
  return tile("Est. fat loss", `${fmt(n, 0)} g`, "from the sheet", "#ffd60a");
}

function expectedTile(report) {
  const n = num(report.Expected_Fat_Loss_kg);
  if (n == null) return tile("Expected", "—", "", "#1ee4e1");
  if (n < 0) return tile("Expected", `${fmt(Math.abs(n), 2)} kg`, "fat gain from surplus", SURPLUS_COLOR);
  return tile("Expected", `${fmt(n, 2)} kg`, "fat loss from deficit", "#1ee4e1");
}

function recentDays() {
  const rows = [...(book?.summary || [])]
    .filter((row) => row.Date)
    .sort((a, b) => String(b.Date).localeCompare(String(a.Date)))
    .slice(0, 14);
  if (!rows.length) return "";
  return `
    <h2 class="section-title">Recent days</h2>
    <div class="daylist">
      ${rows.map((row) => {
        const km = (num(row.Walk_km) || 0) + (num(row.Run_km) || 0);
        const rest = km === 0 && !(num(row.Total_Steps) > 0);
        const balance = num(row.Net_Deficit_kcal);
        const surplus = balance != null && balance < 0;
        const badge = balance == null ? "" : `<span class="badge ${surplus ? "surplus" : "deficit"}">${surplus ? `${fmt(Math.abs(balance), 0)} surplus` : `${balance > 0 ? "+" : ""}${fmt(balance, 0)} deficit`}</span>`;
        return `<button type="button" class="dayrow${row.Date === selectedDate ? " on" : ""}" data-date="${esc(row.Date)}">
          <span><strong>${esc(formatDay(row.Date))}</strong><small>${rest ? "Rest" : `${fmt(km, 2)} km`}</small></span>
          ${badge}
        </button>`;
      }).join("")}
    </div>
  `;
}

function expectedWeight(report) {
  const start = num(report?.Start_Weight_kg);
  if (start == null) return null;
  return start - (num(report.Expected_Fat_Loss_kg) || 0);
}

function weightChart(report, periodKind = reportSpan) {
  const start = num(report.Start_Weight_kg);
  const actual = num(report.End_Weight_kg);
  const expected = expectedWeight(report);
  if (start == null || actual == null || expected == null) return "";
  const values = [start, actual, expected];
  const span = Math.max(...values) - Math.min(...values);
  const pad = Math.max(0.08, span * 0.6);
  const min = Math.min(...values) - pad;
  const max = Math.max(...values) + pad;
  const yOf = (value) => 24 + ((max - value) / (max - min)) * 108;
  const x0 = 28;
  const x1 = 236;
  const yStart = yOf(start);
  let yExp = yOf(expected);
  let yAct = yOf(actual);
  if (Math.abs(yExp - yAct) < 18) {
    if (yExp <= yAct) { yExp -= 9; yAct += 9; }
    else { yAct -= 9; yExp += 9; }
  }
  return `
    <svg class="weight-chart" viewBox="0 0 320 168" role="img" aria-label="Expected weight versus scale weight">
      <line class="trace" x1="${x0}" y1="${yStart}" x2="${x1}" y2="${yOf(expected)}" stroke="#1ee4e1" stroke-width="3" stroke-linecap="round"></line>
      <line class="trace" x1="${x0}" y1="${yStart}" x2="${x1}" y2="${yOf(actual)}" stroke="#fa114f" stroke-width="3" stroke-linecap="round"></line>
      <circle cx="${x0}" cy="${yStart}" r="5" fill="#fff"></circle>
      <circle cx="${x1}" cy="${yOf(expected)}" r="5" fill="#1ee4e1"></circle>
      <circle cx="${x1}" cy="${yOf(actual)}" r="5" fill="#fa114f"></circle>
      <text x="248" y="${yExp + 4}" fill="#1ee4e1" font-size="12">${esc(fmt(expected, 2))}</text>
      <text x="248" y="${yAct + 4}" fill="#fa114f" font-size="12">${esc(fmt(actual, 2))}</text>
      <text x="${x0}" y="160" fill="rgba(255,255,255,0.45)" font-size="11">${esc(formatDay(periodStart(report, periodKind)))}</text>
      <text x="${x1}" y="160" fill="rgba(255,255,255,0.45)" font-size="11" text-anchor="end">${esc(formatDay(periodEnd(report, periodKind)))}</text>
    </svg>
  `;
}

function suggestionItems(text) {
  return String(text || "")
    .split(/\s*(?=\d+\.\s)/)
    .map((item) => item.replace(/^\d+\.\s*/, "").trim())
    .filter(Boolean);
}

function varianceNote(variance) {
  if (variance == null || variance === 0) return "matches expected";
  return variance < 0 ? "heavier than expected" : "lighter than expected";
}

function signedKg(value) {
  const n = num(value);
  if (n == null) return "—";
  const text = `${fmt(Math.abs(n), 2)} kg`;
  if (n > 0) return `+${text}`;
  if (n < 0) return `−${text}`;
  return text;
}

function logPanel(view) {
  if (!view.logs.length) return `<p class="empty">No rows for this day. Log in Gemini, then tap Sync.</p>`;
  return view.logs.map((row) => `
    <article class="log">
      <div class="rail"><span style="background:${rowColor(row)}"></span></div>
      <div>
        <header>
          <h3>${esc(row.Activity_or_Meal || row.Type || "Entry")}</h3>
          <span class="kcal ${isFood(row) ? "food" : ""}">${esc(rowValue(row))}</span>
        </header>
        <p class="meta">${esc([row.Time, row.Type].filter(Boolean).join(" · "))}</p>
        <p>${esc(detailLine(row))}</p>
        ${row.Notes ? `<p>${esc(row.Notes)}</p>` : ""}
      </div>
    </article>
  `).join("");
}

function sessionCard(row) {
  const bits = [];
  if (num(row.Distance_km) != null) bits.push(`${fmt(row.Distance_km, 2)} km`);
  if (num(row.Duration_min) != null) bits.push(`${fmt(row.Duration_min, 0)} min`);
  if (num(row.Avg_Speed_kmh) != null) bits.push(`${fmt(row.Avg_Speed_kmh, 1)} km/h`);
  if (num(row.Avg_HR_bpm) != null) bits.push(`${fmt(row.Avg_HR_bpm, 0)} bpm`);
  return `
    <article class="session">
      <header>
        <h3>${esc(row.Activity_or_Meal || "Workout")}</h3>
        <span class="kcal">${esc(fmt(row.Calc_Net_Burn_kcal, 0))} net</span>
      </header>
      <p class="meta">${esc(row.Time || "")}</p>
      <p>${esc(bits.join(" · "))}</p>
      <p>Gross ${esc(fmt(row.Calc_Gross_Burn_kcal, 0))} · watch ${esc(fmt(row.Watch_Calories_kcal, 0))}</p>
      ${row.Details ? `<p>${esc(row.Details)}</p>` : ""}
    </article>
  `;
}

function ringStack(items, center, caption) {
  const rings = items.map((item, index) => {
    const radius = 98 - index * 24;
    const circ = 2 * Math.PI * radius;
    const pct = item.goal ? Math.max(0, Math.min(1, item.value / item.goal)) : 0;
    return { ...item, radius, circ, dash: circ * pct };
  });
  return `
    <div class="ring-wrap">
      <svg class="rings" viewBox="0 0 240 240" role="img" aria-label="Daily rings">
        ${rings.map((ring) => `
          <circle class="ring-track" cx="120" cy="120" r="${ring.radius}" stroke="${ring.color}"></circle>
          <circle class="ring-val" cx="120" cy="120" r="${ring.radius}" stroke="${ring.color}"
            stroke-dasharray="${ring.circ}" style="--circ:${ring.circ};--target:${ring.circ - ring.dash}"></circle>
        `).join("")}
      </svg>
      <div class="ring-center"><strong>${esc(center)}</strong><span>${esc(caption)}</span></div>
    </div>
  `;
}

function miniRing(color, pct) {
  const radius = 42;
  const circ = 2 * Math.PI * radius;
  const shown = Math.max(0, Math.min(100, pct));
  const dash = circ * (shown / 100);
  return `
    <div class="mini-wrap">
      <svg class="mini-ring" viewBox="0 0 120 120" aria-hidden="true">
        <circle class="ring-track" cx="60" cy="60" r="${radius}" stroke="${color}" stroke-width="10"></circle>
        <circle class="ring-val" cx="60" cy="60" r="${radius}" stroke="${color}" stroke-width="10"
          stroke-dasharray="${circ}" style="--circ:${circ};--target:${circ - dash}"></circle>
      </svg>
      <strong>${Math.round(shown)}%</strong>
    </div>
  `;
}

function legendItem(color, name, note, value) {
  return `<li><i class="dot" style="background:${color}"></i><div><span class="name" style="color:${color}">${esc(name)}</span><small>${esc(note)}</small></div><b>${esc(value)}</b></li>`;
}

function tile(label, value, note, color) {
  return `<article class="tile"><p class="k" style="color:${color}">${esc(label)}</p><strong>${esc(value)}</strong><em>${esc(note)}</em></article>`;
}

function model() {
  const profile = book?.profile || {};
  const latest = latestRow(book?.summary || []);
  const day = (book?.summary || []).find((row) => row.Date === selectedDate) || latest;
  const logs = (book?.logs || []).filter((row) => row.Date === day?.Date);
  const heightCm = num(profile.Height_cm) ?? 177.8;
  const waistCm = num(day?.Effective_Waist_cm) ?? num(profile.Latest_Waist_cm);
  return {
    profile,
    latest,
    day,
    logs,
    meals: (book?.food || []).filter((row) => row.Date === (day?.Date || selectedDate)),
    date: day?.Date || selectedDate,
    report: activeReport(),
    weight: num(day?.Effective_Weight_kg) ?? num(profile.Latest_Weight_kg) ?? num(profile.Starting_Weight_kg),
    fat: num(day?.Effective_BodyFat_Pct) ?? num(profile.Latest_BodyFat_Pct),
    waistCm,
    startWeight: num(profile.Starting_Weight_kg) ?? 85.5,
    targetWeight: num(profile.Target_Weight_kg) ?? 71,
    startFat: num(profile.Starting_BodyFat_Pct) ?? 27.8,
    targetFat: num(profile.Target_BodyFat_Pct) ?? 13,
    startWaist: num(profile.Starting_Waist_cm) ?? 104.14,
    healthyWaist: num(profile.Target_Waist_Healthy_cm) ?? 88.9,
    absWaist: num(profile.Target_Waist_Abs_cm) ?? 81.3,
    intakeTarget: num(profile.Target_Intake_kcal) ?? 2000,
    proteinTarget: num(profile.Target_Protein_g) ?? 135,
    heightCm,
    whtr: num(day?.Waist_to_Height_Ratio) ?? (waistCm != null ? waistCm / heightCm : null),
    bmi: num(day?.BMI) ?? num(profile.Current_BMI),
    deficit: sum(book?.summary, "Net_Deficit_kcal"),
    fatLossG: sum(book?.summary, "Est_Fat_Loss_g"),
  };
}

async function sync() {
  if (syncing) return;
  syncing = true;
  banner = book ? "Syncing…" : "Loading the sheet…";
  warn = false;
  render();
  try {
    book = await loadWorkbook();
    sessionStorage.setItem(CACHE_KEY, JSON.stringify(book));
    if (!bookDates(book).includes(selectedDate)) selectedDate = latestDate(book);
    const when = new Date(book.fetchedAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
    const dayWord = book.summary.length === 1 ? "day" : "days";
    const meals = book.food?.length || 0;
    const weeks = book.reports?.length || 0;
    const months = book.months?.length || 0;
    banner = `Synced ${when} · ${book.summary.length} ${dayWord} · ${meals} meal${meals === 1 ? "" : "s"} · ${weeks} week${weeks === 1 ? "" : "s"} · ${months} month${months === 1 ? "" : "s"}`;
    warn = false;
  } catch (error) {
    banner = error?.message || "The sheet did not load. Share it as anyone with the link can view, then sync again.";
    warn = true;
  } finally {
    syncing = false;
    render();
  }
}

function shift(delta) {
  if (tab === "reports") {
    reportSpan = "week";
    const next = reportCursor + delta;
    if (next < 0 || next >= rowsOf("week").length) return;
    reportCursor = next;
    banner = "";
    render();
    return;
  }
  const dates = bookDates();
  const next = dates[dates.indexOf(selectedDate) + delta];
  if (!next) return;
  selectedDate = next;
  banner = "";
  render();
}

function foodNote(day, target) {
  const food = num(day?.Food_Intake_kcal);
  if (!food) return "No food logged";
  return `of ${fmt(target, 0)} kcal`;
}

function isFood(row) {
  const type = String(row.Type || "").toUpperCase();
  return type === "MEAL" || type === "FOOD" || (num(row.Food_Calories_kcal) || 0) > 0;
}

function rowColor(row) {
  const name = String(row.Activity_or_Meal || "").toLowerCase();
  if (isFood(row)) return "#1ee4e1";
  if (name.includes("run")) return "#fa114f";
  return "#92e82a";
}

function rowValue(row) {
  if (isFood(row)) return `${fmt(row.Food_Calories_kcal, 0)} kcal`;
  if (num(row.Calc_Net_Burn_kcal) != null) return `${fmt(row.Calc_Net_Burn_kcal, 0)} net`;
  if (num(row.Weight_kg) != null) return `${fmt(row.Weight_kg, 1)} kg`;
  return row.Type || "";
}

function detailLine(row) {
  const bits = [];
  if (num(row.Distance_km) != null) bits.push(`${fmt(row.Distance_km, 2)} km`);
  if (num(row.Duration_min) != null) bits.push(`${fmt(row.Duration_min, 0)} min`);
  if (num(row.Avg_HR_bpm) != null) bits.push(`${fmt(row.Avg_HR_bpm, 0)} bpm`);
  if (num(row.Protein_g) && isFood(row)) bits.push(`${fmt(row.Protein_g, 0)} g protein`);
  if (row.Details) bits.push(row.Details);
  return bits.join(" · ");
}

function tabLabel(id) {
  return TABS.find(([key]) => key === id)?.[1] || "Today";
}

function readCache() {
  try {
    return JSON.parse(sessionStorage.getItem(CACHE_KEY) || "null");
  } catch {
    return null;
  }
}

function datesIn(rows) {
  return [...new Set((rows || []).map((row) => row.Date).filter(Boolean))].sort();
}

function bookDates(data = book) {
  return datesIn([...(data?.summary || []), ...(data?.food || [])]);
}

function latestDate(data) {
  return bookDates(data).at(-1) || "";
}

function rowsOf(span, data = book) {
  const rows = span === "month" ? data?.months : data?.reports;
  return [...(rows || [])].sort((a, b) => String(periodStart(a, span)).localeCompare(String(periodStart(b, span))));
}

function periodStart(row, span = reportSpan) {
  return row?.[span === "month" ? "Month_Start" : "Week_Start"] || "";
}

function periodEnd(row, span = reportSpan) {
  return row?.[span === "month" ? "Month_End" : "Week_End"] || "";
}

function reportIndexFor(date, data = book) {
  const rows = rowsOf("week", data);
  const index = rows.findIndex((row) => date >= periodStart(row, "week") && date <= periodEnd(row, "week"));
  return index >= 0 ? index : Math.max(0, rows.length - 1);
}

function activeReport() {
  const rows = rowsOf("week");
  if (!rows.length) return null;
  const index = tab === "reports" ? reportCursor : reportIndexFor(selectedDate);
  return rows[Math.min(Math.max(index, 0), rows.length - 1)];
}

function periodTitle(report, span = reportSpan) {
  const start = new Date(`${periodStart(report, span)}T12:00:00`);
  const end = new Date(`${periodEnd(report, span)}T12:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return report.Report_ID || "Report";
  if (periodStart(report, span) === periodEnd(report, span)) return formatDay(periodStart(report, span));
  if (span === "month" && start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear()) {
    return start.toLocaleDateString("en-IN", { month: "long", year: "numeric" });
  }
  if (start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear()) {
    const month = end.toLocaleDateString("en-IN", { month: "short" });
    return `${start.getDate()}–${end.getDate()} ${month}`;
  }
  return `${formatDay(periodStart(report, span))} – ${formatDay(periodEnd(report, span))}`;
}

function total(rows, key) {
  return (rows || []).reduce((sum, row) => sum + (num(row[key]) || 0), 0);
}

function mealMinutes(time) {
  const match = String(time || "").match(/(\d+):(\d+)\s*(AM|PM)/i);
  if (!match) return 0;
  let hour = Number(match[1]) % 12;
  if (match[3].toUpperCase() === "PM") hour += 12;
  return hour * 60 + Number(match[2]);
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

function clampPct(value) {
  return Math.max(0, Math.min(100, value || 0));
}

function inches(cm) {
  return cm == null ? null : cm / 2.54;
}

function feetInches(cm) {
  const total = Math.round((cm || 0) / 2.54);
  return `${Math.floor(total / 12)} ft ${total % 12} in`;
}

function fmt(value, digits) {
  const n = num(value);
  if (n == null) return "—";
  return n.toLocaleString("en-IN", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function formatDay(iso) {
  const date = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(date.getTime())) return iso || "Fit-Track";
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
}

function iconSync() {
  return `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 12a8 8 0 0 1-14.5 4.5M4 12a8 8 0 0 1 14.5-4.5"/><path d="M16 4h4v4M8 20H4v-4"/></svg>`;
}
function iconRings() {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/></svg>`;
}
function iconBody() {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="7" r="3"/><path d="M6 21v-2a6 6 0 0 1 12 0v2"/></svg>`;
}
function iconRun() {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="14" cy="5" r="2"/><path d="M6 21l4-6 3 2 4-6M8 10l3 1 4-2 3 1"/></svg>`;
}
function iconFood() {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 11h16M6 11c0 5 2 8 6 8s6-3 6-8M12 19v2M8 3c0 2.5 1 4 1 8M12 3v8M16 3c0 2.5-1 4-1 8"/></svg>`;
}
function iconReport() {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19V5M4 19h16"/><path d="M7 15l3.5-4 2.5 2.5L18 8"/></svg>`;
}
function iconList() {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r="1" fill="currentColor"/><circle cx="4" cy="12" r="1" fill="currentColor"/><circle cx="4" cy="18" r="1" fill="currentColor"/></svg>`;
}
