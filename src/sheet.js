const SHEET_ID = "1uB6GLHxdr9UquhKPKeXzXHBTIwaDJJQoIkosuKP4feo";
const TABS = ["Daily_Summary", "Raw_Logs", "Profile_Config", "Food_Logs", "Weekly_Reports", "Monthly_Reports"];

let loadQueue = Promise.resolve();

export function num(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (value == null || value === "") return null;
  const n = Number(String(value).replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : null;
}

export function parseGviz(payload) {
  if (!payload || payload.status !== "ok" || !payload.table) {
    const message = payload?.errors?.[0]?.detailed_message || "The sheet did not return a table.";
    throw new Error(message);
  }
  const labels = payload.table.cols.map((col, index) => col.label || col.id || `col${index + 1}`);
  return payload.table.rows
    .map((row) => {
      const record = {};
      labels.forEach((label, index) => {
        record[label] = cellValue(row.c?.[index], payload.table.cols[index]?.type);
      });
      return record;
    })
    .filter((record) => Object.values(record).some((value) => value !== "" && value != null));
}

export function profileFromRows(rows) {
  const profile = {};
  for (const row of rows) {
    const keys = Object.keys(row);
    const name = String(row[keys[0]] ?? "").trim();
    if (!name || name === "Parameter Name") continue;
    profile[name] = row[keys[1]];
  }
  return profile;
}

export function loadWorkbook() {
  const run = async () => {
    const summary = [];
    const logs = [];
    const food = [];
    const reports = [];
    const months = [];
    const profileRows = [];
    for (const name of TABS) {
      const rows = await loadSheet(name);
      if (name === "Daily_Summary") summary.push(...rows);
      if (name === "Raw_Logs") logs.push(...rows);
      if (name === "Food_Logs") food.push(...rows);
      if (name === "Weekly_Reports") reports.push(...rows);
      if (name === "Monthly_Reports") months.push(...rows);
      if (name === "Profile_Config") profileRows.push(...rows);
    }
    return {
      summary,
      logs,
      food,
      reports,
      months,
      profile: profileFromRows(profileRows),
      fetchedAt: new Date().toISOString(),
    };
  };
  const next = loadQueue.then(run, run);
  loadQueue = next.then(() => {}, () => {});
  return next;
}

function loadSheet(name) {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    const previous = window.google?.visualization?.Query?.setResponse;
    window.google = window.google || {};
    window.google.visualization = window.google.visualization || {};
    window.google.visualization.Query = window.google.visualization.Query || {};
    let settled = false;
    const finish = (error, payload) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      script.remove();
      if (previous) window.google.visualization.Query.setResponse = previous;
      if (error) reject(error);
      else resolve(parseGviz(payload));
    };
    const timer = setTimeout(() => finish(new Error("The sheet took too long to answer.")), 20000);
    window.google.visualization.Query.setResponse = (payload) => finish(null, payload);
    script.onerror = () => finish(new Error("The sheet could not be reached."));
    script.src = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:json&headers=1&sheet=${encodeURIComponent(name)}&_cb=${Date.now()}`;
    document.head.appendChild(script);
  });
}

function cellValue(cell, type) {
  if (!cell) return "";
  if (type === "date") return dateValue(cell);
  if (typeof cell.v === "string" && cell.v.startsWith("Date(")) return cell.f || clockValue(cell.v);
  if (cell.v == null || cell.v === "") return cell.f ?? "";
  return cell.v;
}

function clockValue(value) {
  const match = String(value).match(/Date\(\d+,\d+,\d+,(\d+),(\d+)/);
  if (!match) return value;
  const hour = Number(match[1]);
  const minute = String(match[2]).padStart(2, "0");
  const suffix = hour >= 12 ? "PM" : "AM";
  const hour12 = hour % 12 || 12;
  return `${hour12}:${minute} ${suffix}`;
}

function dateValue(cell) {
  if (typeof cell.f === "string" && /^\d{4}-\d{2}-\d{2}/.test(cell.f)) return cell.f.slice(0, 10);
  const match = String(cell.v || "").match(/Date\((\d+),(\d+),(\d+)\)/);
  if (!match) return cell.f || cell.v || "";
  const month = String(Number(match[2]) + 1).padStart(2, "0");
  const day = String(Number(match[3])).padStart(2, "0");
  return `${match[1]}-${month}-${day}`;
}
