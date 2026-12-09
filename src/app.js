import { analyzeSession, dayEnergy, referenceRates } from "./formulas.js";
import { addManual, importPayload, loadState, logsOn, saveState, workoutToSession } from "./store.js";

const app = document.querySelector("#app");
let state = loadState();
let selectedDate = todayISO();
let banner = { text: "", warn: false };

const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("fit-track");
if (channel) {
  channel.onmessage = () => {
    state = loadState();
    render();
  };
}

consumeHash();
render();

function consumeHash() {
  if (!location.hash.startsWith("#log=")) return;
  const encoded = location.hash.slice(5);
  history.replaceState(null, "", location.pathname + location.search);
  let payload;
  try {
    payload = JSON.parse(decodeURIComponent(encoded));
  } catch {
    banner = { text: "The log link could not be read.", warn: true };
    return;
  }
  applyImport(payload);
}

function applyImport(payload) {
  const result = importPayload(state, payload);
  state = result.state;
  saveState(state);
  if (channel) channel.postMessage("updated");
  const dates = payload.entries?.map((entry) => String(entry.date || "").slice(0, 10)).filter(Boolean) || [];
  if (dates.length) selectedDate = dates[dates.length - 1];
  banner = {
    text: result.messages.join(" ") || (result.added ? `Saved ${result.added}.` : "Saved."),
    warn: result.added === 0,
  };
}

function render() {
  const dayLogs = logsOn(state.logs, selectedDate);
  const meals = dayLogs.filter((item) => item.kind === "meal");
  const workouts = dayLogs.filter((item) => item.kind === "workout");
  const bodies = dayLogs.filter((item) => item.kind === "body");
  const eaten = meals.reduce((sum, meal) => sum + meal.kcal, 0);
  const protein = meals.reduce((sum, meal) => sum + meal.proteinG, 0);
  const burns = workouts.map((workout) => ({ workout, burn: analyzeSession(workoutToSession(workout)) }));
  const net = burns.reduce((sum, item) => sum + (item.burn.ok ? item.burn.netKcal : 0), 0);
  const gross = burns.reduce((sum, item) => sum + (item.burn.ok ? item.burn.grossKcal : 0), 0);
  const energy = dayEnergy({
    weightKg: state.profile.weightKg,
    bodyFatPct: state.profile.bodyFatPct,
    netKcal: net,
    eatenKcal: meals.length ? eaten : null,
  });
  const rates = referenceRates(state.profile.weightKg, state.profile.bodyFatPct);
  const pageUrl = location.origin + location.pathname;

  app.innerHTML = `
    <main class="app">
      <header class="top">
        <div>
          <h1>Fit-Track</h1>
          <p class="lede">${esc(state.profile.weightKg)} kg · ${esc(state.profile.bodyFatPct)}% fat · target ${esc(state.profile.targetKcal)} kcal</p>
        </div>
        <div class="day-switch">
          <button class="icon-btn" id="prev" type="button" aria-label="Previous day">←</button>
          <strong>${esc(formatDay(selectedDate))}</strong>
          <button class="icon-btn" id="next" type="button" aria-label="Next day">→</button>
        </div>
      </header>

      ${banner.text ? `<p class="banner${banner.warn ? " warn" : ""}">${esc(banner.text)}</p>` : ""}

      <section class="grid">
        <article class="card stat">
          <span class="label">Eaten</span>
          <strong>${meals.length ? esc(Math.round(eaten)) : "—"}</strong>
          <em>${meals.length ? `${esc(Math.round(protein))} / ${esc(state.profile.proteinTargetG)} g protein` : "No meals yet"}</em>
        </article>
        <article class="card stat">
          <span class="label">Net burn</span>
          <strong>${workouts.length ? esc(Math.round(net)) : "—"}</strong>
          <em>${workouts.length ? `${esc(Math.round(gross))} gross` : "No workouts yet"}</em>
        </article>
        <article class="card stat">
          <span class="label">True deficit</span>
          <strong>${energy.deficit == null ? "—" : esc(Math.round(energy.deficit))}</strong>
          <em>${energy.tdee == null ? "Need body fat for maintenance" : `Maintenance ${esc(Math.round(energy.tdee))}`}</em>
        </article>
      </section>

      <section class="stack">
        <article class="card">
          <h2>Page link for Gemini</h2>
          <p class="formula">In the Gemini app, say log and paste a watch screenshot or a meal. Open the link Gemini sends on this same phone. This browser is the saved copy. A computer and a phone do not share logs.</p>
          <div class="link-box">
            <code id="page-url">${esc(pageUrl)}</code>
            <button class="btn" id="copy" type="button">Copy</button>
          </div>
          <div class="actions" style="margin-top:10px">
            <button class="btn-ghost" id="refresh" type="button">Refresh</button>
          </div>
        </article>

        ${burns.map(({ workout, burn }) => workoutCard(workout, burn)).join("")}
        ${meals.map(mealCard).join("")}
        ${bodies.map(bodyCard).join("")}
        ${dayLogs.length === 0 ? `<article class="card"><p class="formula">Nothing saved for this day.</p></article>` : ""}

        <article class="card">
          <h2>At ${esc(state.profile.weightKg)} kg these are the old per-km numbers</h2>
          <p class="formula">44 and 63 were the walk result at 85.5 kg and 4.55 km/h. 84 and 93 were the run result at 85.5 kg and 8.2 km/h. Net is the extra burn. Gross also includes resting burn while you move. A new weight or pace produces a new result.</p>
          <div class="ref">
            <div>
              <span class="label">Walk, 1 km at 4.55 km/h</span>
              <strong>${esc(Math.round(rates.walk.netKcal))} net · ${esc(Math.round(rates.walk.grossKcal))} gross</strong>
            </div>
            <div>
              <span class="label">Run, 1 km at 8.2 km/h</span>
              <strong>${esc(Math.round(rates.run.netKcal))} net · ${esc(Math.round(rates.run.grossKcal))} gross</strong>
            </div>
          </div>
        </article>

        <details class="card">
          <summary>Paste a Gemini log</summary>
          <form class="form" id="paste-form">
            <label>FITLOG JSON
              <textarea id="paste" placeholder='{"v":1,"id":"...","entries":[...]}'></textarea>
            </label>
            <button class="btn" type="submit">Save log</button>
          </form>
        </details>

        <details class="card">
          <summary>Add on this page</summary>
          <form class="form" id="workout-form">
            <div class="inline">
              <label>Activity
                <select id="activity"><option value="walk">Walk</option><option value="run">Run</option></select>
              </label>
              <label>Date
                <input id="w-date" type="date" value="${esc(selectedDate)}" />
              </label>
            </div>
            <div class="inline">
              <label>Distance (km)
                <input id="distance" inputmode="decimal" required />
              </label>
              <label>Time (12:30 or minutes)
                <input id="duration" required />
              </label>
            </div>
            <div class="inline">
              <label>Avg heart rate
                <input id="hr" inputmode="numeric" />
              </label>
              <label>Elevation gain (m)
                <input id="elev" inputmode="decimal" />
              </label>
            </div>
            <button class="btn" type="submit">Add workout</button>
          </form>
          <form class="form" id="meal-form">
            <label>Meal
              <input id="meal-name" required />
            </label>
            <div class="inline">
              <label>Calories
                <input id="meal-kcal" inputmode="numeric" required />
              </label>
              <label>Protein (g)
                <input id="meal-protein" inputmode="decimal" />
              </label>
            </div>
            <button class="btn" type="submit">Add meal</button>
          </form>
          <form class="form" id="body-form">
            <div class="inline">
              <label>Weight (kg)
                <input id="body-weight" inputmode="decimal" value="${esc(state.profile.weightKg)}" />
              </label>
              <label>Waist (cm)
                <input id="body-waist" inputmode="decimal" />
              </label>
            </div>
            <button class="btn" type="submit">Save weight</button>
          </form>
        </details>

        <details class="card">
          <summary>Profile</summary>
          <form class="form" id="profile-form">
            <div class="inline">
              <label>Age
                <input name="age" type="number" value="${esc(state.profile.age)}" />
              </label>
              <label>Height (cm)
                <input name="heightCm" type="number" value="${esc(state.profile.heightCm)}" />
              </label>
            </div>
            <div class="inline">
              <label>Weight (kg)
                <input name="weightKg" inputmode="decimal" value="${esc(state.profile.weightKg)}" />
              </label>
              <label>Body fat %
                <input name="bodyFatPct" inputmode="decimal" value="${esc(state.profile.bodyFatPct)}" />
              </label>
            </div>
            <div class="inline">
              <label>VO2 max
                <input name="vo2max" inputmode="decimal" value="${esc(state.profile.vo2max)}" />
              </label>
              <label>Intake target
                <input name="targetKcal" type="number" value="${esc(state.profile.targetKcal)}" />
              </label>
            </div>
            <label>Protein target (g)
              <input name="proteinTargetG" type="number" value="${esc(state.profile.proteinTargetG)}" />
            </label>
            <div class="actions">
              <button class="btn" type="submit">Save profile</button>
              <button class="btn-ghost" id="export" type="button">Download backup</button>
              <button class="btn-ghost" id="clear" type="button">Clear this browser</button>
            </div>
          </form>
          <form class="form" id="import-file">
            <label>Restore a backup
              <input id="backup" type="file" accept="application/json" />
            </label>
          </form>
        </details>
      </section>
    </main>
  `;

  document.querySelector("#prev").onclick = () => shiftDay(-1);
  document.querySelector("#next").onclick = () => shiftDay(1);
  document.querySelector("#copy").onclick = copyUrl;
  document.querySelector("#refresh").onclick = () => {
    state = loadState();
    banner = { text: "Showing logs saved in this browser.", warn: false };
    render();
  };
  document.querySelector("#paste-form").onsubmit = (event) => {
    event.preventDefault();
    try {
      applyImport(JSON.parse(document.querySelector("#paste").value));
    } catch {
      banner = { text: "That paste was not valid JSON.", warn: true };
    }
    render();
  };
  document.querySelector("#workout-form").onsubmit = (event) => {
    event.preventDefault();
    const result = addManual(state, {
      kind: "workout",
      date: document.querySelector("#w-date").value,
      activity: document.querySelector("#activity").value,
      distance_km: document.querySelector("#distance").value,
      duration_min: document.querySelector("#duration").value,
      hr_avg: document.querySelector("#hr").value,
      elevation_gain_m: document.querySelector("#elev").value,
      weight_kg: state.profile.weightKg,
    });
    state = result.state;
    saveState(state);
    if (channel) channel.postMessage("updated");
    banner = { text: result.messages.join(" ") || "Workout saved.", warn: result.added === 0 };
    const workoutDate = document.querySelector("#w-date").value;
    if (workoutDate) selectedDate = workoutDate;
    render();
  };
  document.querySelector("#meal-form").onsubmit = (event) => {
    event.preventDefault();
    const result = addManual(state, {
      kind: "meal",
      date: selectedDate,
      name: document.querySelector("#meal-name").value,
      kcal: document.querySelector("#meal-kcal").value,
      protein_g: document.querySelector("#meal-protein").value,
    });
    state = result.state;
    saveState(state);
    if (channel) channel.postMessage("updated");
    banner = { text: result.messages.join(" ") || "Meal saved.", warn: result.added === 0 };
    render();
  };
  document.querySelector("#body-form").onsubmit = (event) => {
    event.preventDefault();
    const result = addManual(state, {
      kind: "body",
      date: selectedDate,
      weight_kg: document.querySelector("#body-weight").value,
      waist_cm: document.querySelector("#body-waist").value,
    });
    state = result.state;
    saveState(state);
    if (channel) channel.postMessage("updated");
    banner = { text: result.messages.join(" ") || "Weight saved.", warn: result.added === 0 };
    render();
  };
  document.querySelector("#profile-form").onsubmit = (event) => {
    event.preventDefault();
    const data = new FormData(event.target);
    state = {
      ...state,
      profile: {
        ...state.profile,
        age: Number(data.get("age")),
        heightCm: Number(data.get("heightCm")),
        weightKg: Number(data.get("weightKg")),
        bodyFatPct: Number(data.get("bodyFatPct")),
        vo2max: Number(data.get("vo2max")),
        targetKcal: Number(data.get("targetKcal")),
        proteinTargetG: Number(data.get("proteinTargetG")),
      },
    };
    saveState(state);
    banner = { text: "Profile saved. New workouts use this weight. Saved workouts keep the weight they were logged with.", warn: false };
    render();
  };
  document.querySelector("#export").onclick = exportBackup;
  document.querySelector("#clear").onclick = () => {
    if (!confirm("Clear every log saved in this browser?")) return;
    localStorage.removeItem("fit-track-v1");
    state = loadState();
    banner = { text: "Cleared logs in this browser.", warn: false };
    render();
  };
  document.querySelector("#backup").onchange = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!parsed.profile || !Array.isArray(parsed.logs)) throw new Error("bad");
      state = {
        profile: { ...state.profile, ...parsed.profile },
        logs: parsed.logs,
        imports: Array.isArray(parsed.imports) ? parsed.imports : [],
      };
      saveState(state);
      banner = { text: "Backup restored in this browser.", warn: false };
    } catch {
      banner = { text: "That file is not a Fit-Track backup.", warn: true };
    }
    render();
  };
}

function workoutCard(workout, burn) {
  const title = workout.activity === "run" ? "Run" : "Walk";
  const when = workout.startedAt ? ` · ${esc(workout.startedAt.slice(11, 16))}` : "";
  if (!burn.ok) return `<article class="card entry"><p>${esc(burn.error)}</p></article>`;
  const watch = workout.watchKcal == null ? "" : `<span>Watch ${esc(Math.round(workout.watchKcal))}</span>`;
  return `
    <article class="card entry">
      <header>
        <strong>${title}${when}</strong>
        <span class="kcal">${esc(Math.round(burn.netKcal))} net</span>
      </header>
      <p class="formula">${esc(round2(workout.distanceKm))} km · ${esc(round1(burn.speedKmh))} km/h · ${esc(round1(workout.weightKg))} kg</p>
      <div class="split">
        <span>${esc(Math.round(burn.grossKcal))} gross</span>
        <span>${esc(Math.round(burn.restKcal))} resting</span>
        ${watch}
      </div>
      <p class="formula">${esc(burn.formula)}</p>
      ${burn.note ? `<p class="formula">${esc(burn.note)}</p>` : ""}
    </article>
  `;
}

function mealCard(meal) {
  return `
    <article class="card entry">
      <header>
        <strong>${esc(meal.name)}</strong>
        <span class="kcal">${esc(Math.round(meal.kcal))} kcal</span>
      </header>
      <p class="formula">${esc(round1(meal.proteinG))} g protein</p>
    </article>
  `;
}

function bodyCard(body) {
  const bits = [];
  if (body.weightKg != null) bits.push(`${round1(body.weightKg)} kg`);
  if (body.waistCm != null) bits.push(`waist ${round1(body.waistCm)} cm`);
  if (body.bodyFatPct != null) bits.push(`watch fat ${round1(body.bodyFatPct)}%`);
  return `
    <article class="card entry">
      <header><strong>Body check</strong></header>
      <p class="formula">${esc(bits.join(" · "))}</p>
    </article>
  `;
}

function shiftDay(delta) {
  const date = new Date(`${selectedDate}T12:00:00`);
  date.setDate(date.getDate() + delta);
  selectedDate = toISODate(date);
  banner = { text: "", warn: false };
  render();
}

function copyUrl() {
  const url = location.origin + location.pathname;
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(url).then(
      () => {
        banner = { text: "Page link copied.", warn: false };
        render();
      },
      () => {
        banner = { text: url, warn: false };
        render();
      },
    );
    return;
  }
  banner = { text: url, warn: false };
  render();
}

function exportBackup() {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `fit-track-${todayISO()}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

function todayISO() {
  return toISODate(new Date());
}

function toISODate(date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function formatDay(iso) {
  const date = new Date(`${iso}T12:00:00`);
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

function round1(n) {
  return Math.round(Number(n) * 10) / 10;
}

function round2(n) {
  return Math.round(Number(n) * 100) / 100;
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
