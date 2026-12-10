import assert from "node:assert/strict";
import test from "node:test";
import { num, parseGviz, profileFromRows } from "../src/sheet.js";

const daily = {
  status: "ok",
  table: {
    cols: [
      { label: "Date", type: "date" },
      { label: "Effective_Weight_kg", type: "number" },
      { label: "Net_Deficit_kcal", type: "number" },
      { label: "Total_Steps", type: "number" },
    ],
    rows: [
      {
        c: [
          { v: "Date(2026,11,6)", f: "2026-12-06" },
          { v: 85.5, f: "85.5" },
          { v: 0, f: "0" },
          { v: 11020, f: "11,020" },
        ],
      },
    ],
  },
};

test("gviz dates use the formatted day and numbers stay numeric", () => {
  const rows = parseGviz(daily);
  assert.equal(rows[0].Date, "2026-12-06");
  assert.equal(rows[0].Effective_Weight_kg, 85.5);
  assert.equal(rows[0].Total_Steps, 11020);
  assert.equal(num("1,706"), 1706);
  assert.equal(num(""), null);
});

test("profile rows become a name-to-value map", () => {
  const profile = profileFromRows([
    { "Parameter Name": "Target_Weight_kg", "Value Gagan Yadav": 71, "Unit text": "kg" },
    { "Parameter Name": "Target_Protein_g", "Value Gagan Yadav": "135", "Unit text": "g/day" },
    { "Parameter Name": "Parameter Name", "Value Gagan Yadav": "skip" },
  ]);
  assert.equal(profile.Target_Weight_kg, 71);
  assert.equal(profile.Target_Protein_g, "135");
  assert.equal(profile["Parameter Name"], undefined);
});

test("sheet time cells use the clock, not the 1899 date serial", () => {
  const rows = parseGviz({
    status: "ok",
    table: {
      cols: [{ label: "Time", type: "datetime" }],
      rows: [{ c: [{ v: "Date(1899,11,30,6,44,0)", f: "6:44 AM" }] }],
    },
  });
  assert.equal(rows[0].Time, "6:44 AM");
});

test("a failed sheet payload throws", () => {
  assert.throws(() => parseGviz({ status: "error", errors: [{ detailed_message: "blocked" }] }), /blocked/);
});
