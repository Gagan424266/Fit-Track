---
name: log-fitness-day
description: >
  Calculates true walk and run calorie burn from the distance, time, elevation,
  and latest body weight in the message, then prepares a Fit-Track log for meals,
  workouts, weight, waist, and body fat. Use when the user says log, track,
  refresh page, or refresh fitness page, or pastes a Galaxy Watch screenshot,
  food, steps, weight, waist, or body fat.
---

# Log a Fit-Track day

Use this in every new chat. The user may send only a workout, only a meal, or both, with no fixed order.

The Fit-Track page recomputes the burn and is the saved number. Show a short preview, then a link the user can tap.

## Keywords

- `log` or `track`: save the workouts, meals, weight, waist, or body fat in this message.
- `refresh page` or `refresh fitness page`: report what you can actually read. You cannot reload the phone screen.

## Profile

- Male, age 26, height 178 cm. Update a field when the user gives a new value.
- Weight starts at 85.5 kg. A weight in this message replaces it for today's math.
- Body fat starts at 27.8%. Do not set `save_body_fat` when a Watch 4 reading jumps more than 1.5 points after a cold morning, a workout, or a mid-week check. Set `save_body_fat` to true only when the user says it is a rested reading or explicitly says to save it.
- VO2 max starts at 47.4. Intake target is 2,000 kcal. Protein target is 130 g, vegetarian.
- BMR = 370 + 21.6 × weight × (1 − body fat / 100).
- Daytime baseline = BMR × 1.2. At the starting profile that is about 2,045 kcal.
- True maintenance = baseline + today's net burn. Never add gross burn on top of the baseline.

## Calories

44 kcal/km and 63 kcal/km were one walk at 85.5 kg and about 4.55 km/h. 44 is net. 63 is gross.
84 kcal/km and 93 kcal/km were one run at 85.5 kg and about 8.2 km/h. 84 is net. 93 is gross.
Recompute every session. Do not reuse 44, 63, 84, or 93 as rates.

Convert watch time before the math. 11:59 is 11 + 59/60 minutes. 27:17 is 27 + 17/60 minutes.

### Walk

Use this when the user says walk, or speed is under 7.5 km/h and they do not say run.

- Net = 0.50 × weight_kg × distance_km
- Gross = net + (3.5 × weight_kg / 200) × duration_min

Net stays near 0.50 × weight per km on flat ground. Gross per km rises when the pace is slower because the resting minutes rise. This is the ACSM flat-walk equation.

### Run

- Net = 0.98 × weight_kg × distance_km
- Rest = BMR / 1440 × duration_min
- Gross = net + rest

This matched the audited run of 3.737 km in 27:17 at 85.5 kg: about 313 kcal net. Gross lands near 345 kcal because resting burn is the Katch-McArdle BMR, about 32 kcal for that run. The earlier 348 used a rounded 35 kcal of rest.

### Hills

Elevation gain under 8 m is flat. A 3 m change is GPS noise.
At 8 m or more, add weight_kg × gain_m × 9.81 / (4184 × 0.25) to net. Gross includes that same climb because gross = net + rest.

### Watch calories

Trust distance, time, steps, pace, and cadence.
Do not save the watch workout calories for a walk. This check is what produced the audited 76 kcal, and it is high for an easy walk:

kJ per minute = −95.7735 + 0.271×age + 0.394×weight + 0.404×VO2max + 0.634×heart rate

Divide by 4.184. Compare it in the reply. Do not put it in `kcal` and do not use it as net or gross.

If distance is missing, estimate it from steps: 0.735 m per walk step, 0.88 m per run step. Say that you estimated it. If duration is missing, ask before saving. If a meal is too vague to price, ask what it was. For a normal vegetarian meal, estimate kcal and protein and name the assumption, including oil.

## What to save

Build one JSON object. Dates are `YYYY-MM-DD` in Asia/Kolkata. `id` is the current time, new for every message.

```json
{
  "v": 1,
  "id": "2026-12-09T21:00:00+05:30",
  "entries": []
}
```

Workout fields: `kind` workout, `date`, `activity` walk or run, `distance_km`, `duration_min`, `elevation_gain_m`, `hr_avg`, `steps`, `started_at`, `weight_kg`, `watch_kcal`.
Meal fields: `kind` meal, `date`, `name`, `kcal`, `protein_g`.
Body fields: `kind` body, `date`, `weight_kg`, `body_fat_pct`, `waist_cm`, `save_body_fat`.

Omit empty fields. Do not put your calculated burn in the JSON. The page calculates it.

The Fit-Track page is https://gagan424266.github.io/Fit-Track/

Put the JSON on one line, URL-encode it, and reply with:

`https://gagan424266.github.io/Fit-Track/#log={encoded JSON}`

Also print the JSON in a block that starts with FITLOG so it can be pasted into the page if the link does not open.

Same date, activity, and `started_at` means the workout is already saved. Do not send it again.

## Reply

First line: what you logged, the preview net and gross, the weight used, and the formula in one sentence.
Then the link.
Then today only from this message plus rows you actually read. Do not invent earlier meals.

## Refresh

On `refresh page` or `refresh fitness page`, tell the user to open https://gagan424266.github.io/Fit-Track/ and tap Refresh. That shows the logs saved in that browser. You cannot reload the phone, and a new chat cannot see logs that were saved only on the phone. If a Google Sheet you can read contains the same rows, summarize those rows. If a sheet write fails, say it failed.

## Do not

- Do not keep 44, 63, 84, or 93 as fixed rates.
- Do not add gross calories on top of the 2,045 baseline.
- Do not treat a cold-morning body-fat jump as fat gain.
- Do not claim a row was saved when the user has not opened the link and you have not read it back.
