# Train module audit — 2026-12-14

Branch `train-audit-2026-12-14`. Read against the owner's account (17 templates, 87 sessions, 102 exercises; read-only dump), the code, and the 12/14 Push session (`nCrWsGhtFd01900Ktwgz`, v2.5). Nothing here is deployed. The Part C data writes are live in the account: `scripts/owner-data-2026-12-14-train-v2-5-order.mts`.

Severity order: crash › data-loss › wrong-number › UX. **No crash was found.**

## Findings

| # | Area | Severity | Status |
|---|---|---|---|
| 1 | A8 export: no template id, `archivedAt` or `templateId` | data-loss | fixed |
| 2 | A8/A6 export: every set row carried the session's start time | data-loss | fixed |
| 3 | A8 export: `legacyEffortStandard` and the session's recommendation not exported | data-loss | fixed |
| 4 | A4 engine: "step too big" ignored a step already lifted (12/14 flat press) | wrong-number | fixed |
| 5 | A2 side tracks: two clusters per side were merged into one | wrong-number | fixed |
| 6 | A5 weekly audit: delt heads lumped ("Shoulders 8 · above") | wrong-number | fixed |
| 7 | A5 volume sheet: "straight sets are counted under Sets, not here", but in mixed sessions they are counted | wrong-number | fixed |
| 8 | A8 export: mobile never passed the unit system | wrong-number | fixed |
| 9 | A8 export: drop-set note without a unit ("8.8") | wrong-number | fixed |
| 10 | A8 export: `setWeight` is pounds beside `unit` kg (22.0462) | wrong-number | documented in the file |
| 11 | A7 cardio: the 10/09 walk is stored on two sessions | wrong-number | rule fixed; **data not cleaned** |
| 12 | A6 history: a lift skipped on purpose hid the older reads | wrong-number (latent) | fixed |
| 13 | A3 supersets: the member with fewer clusters always ran in the first rounds | UX | new field + Part C |
| 14 | A5 volume sheet: no label when a rotation mixes v2.4 and v2.5 | UX | fixed |
| 15 | A8 export: `sideSwitchSec` only on superset rows | UX | fixed |
| 16 | A5 travel volume: NaN sort key on a tiny baseline | UX (theoretical) | fixed |
| 17 | A6 dates: day is derived at read time in the device's zone | UX | not fixed (needs a stored field) |
| 18 | A6 Health: a replayed finish can export the workout to Health twice | UX (suspected) | fixed in round 2 |

### 1. Export: no ids (data-loss)
- **Repro:** export, filter `template` rows. Push v2.4 (archived) and Push v2.5 are told apart only by name. Workout rows have no template id.
- **Root cause:** `csv-export.ts` never wrote `t.id`, `t.archivedAt` or `s.templateId`.
- **Fix:** new columns `templateId` (workout, set and template rows), `exerciseId` (set and template rows) and `archivedAt` (template rows).
- **Test:** `csv-export-train-audit.test.ts`, "an archived template keeps its rows…" and "workout and set rows carry the template id".

### 2. Export: per-set time (data-loss)
- **Repro:** on 12/11, every set row says 11:19:18. Stored `loggedAt` runs from 11:22:33 to 12:14:03.
- **Root cause:** `csv-export.ts` put the session's `timestamp` on each `workout_set` row.
- **Fix:** a `setLoggedAt` column. `timestamp` stays the session start, so no existing column changes meaning.
- **Test:** "each set has its own time, not the session start".

### 3. Export: effort flag and the call (data-loss)
- **Root cause:** `legacyEffortStandard` (on 706 sets) and `recommendation` / `sideRecommendations` were never written.
- **Fix:**
  - `legacyEffortStandard` column.
  - `recommendation` column, e.g. "hold 30 (read 2026-12-07; target 10)".
  - `loadSource` column (`template` / `progression` / `user`), derived by the new `load-source.ts` from what each session row already stores. No new stored field.
- **Test:** "the recommendation, the load source and the legacy flag". 12/14 flat press reads `user`: the card said 30, the owner chose 25.

### 4. Engine: a proven step called "too big" (wrong-number) — the 12/14 flat-press conflict
- **Repro (real data):**
  - History: 11/26 25 × 13/13, 12/07 30 × 10/10, 12/14 25 × 13/13 @ RIR 1.
  - Before the session, the card said "30 · HOLD — same weight as last time" (read from 12/07, which is right).
  - At finish, the engine called **build reps at 25, to 14**. Its reasoning: Epley from 25 × 13 @ RIR 1 predicts 5 reps at 30, under the floor of 6.
  - The owner turned that down ("Kept when you finished", `by: user`, 12:59).
  - So two screens disagreed. One of them was wrong: the lifter had done 30 × 10 a week earlier.
- **Root cause:** `rangeRules` (`progression-engine.ts`) judged the next step by prediction only and never looked at reads already at that load.
- **Fix:** before the Epley gate, if one of the last 3 sessions (`PROVEN_STEP_READS`) has a clean read at the next load at or above the range floor, the call is `add-load`. The reason carries `doneAtNext` and the card adds "Already done: 9 reps at 30 lb." in en, es-PR and pt-BR.
  - The 9 is 12/07's lowest cluster at the lift's RIR-1 target (10 @ RIR 0).
  - Next Push now reads **add load → 30**.
- **What was ruled out:** the "v2.5 got a new exercise id and lost history" idea. Template ids and exercise ids are unchanged, and the 12/14 call did read 12/07.
- **Tests:** `progression-proven-step.test.ts`, 7 tests:
  - the real sequence gives 30;
  - a 5-lb step, never 27.5;
  - with no read at 30 the gate is unchanged;
  - a weak read at 30 proves nothing;
  - only the last 3 sessions count;
  - 12/14 is neither a stall nor a drop-back;
  - a skipped row (see #12).

### 5. Side tracks: v2.5's two clusters per side were merged (wrong-number)
- **Repro:**
  - 12/14 OH extension, groups 1–4 = L 9, R 9, L 4, R 6.
  - `sideSets(…, 'L')` returned both L clusters as group 1, so the engine read L as one cluster holding the activation sets of both.
- **Root cause:** `side-tracks.ts` `sideSets` mapped every group of a side to 1. That was written when each side had one cluster.
- **Fix:** rank each side's groups, giving L1, L2 and R1, R2.
- **Tests:** `side-tracks.test.ts`, 3 tests: L = 9, 4; R = 9, 6; v2.4 still reads cluster 1; a 1 → 2 cluster change compares L to L and R to R on cluster 1 only. Two of the three fail without the fix.

### 6. Weekly audit lumps the delts (wrong-number)
- **Repro:** the Train tab's cluster chips counted every shoulders-primary lift under one "Shoulders" muscle. Under v2.5 that is 8 (side 4 + rear 3 + front 1), so the chip said "above", while every head is in range.
- **Root cause:** `weekly-cluster-audit.ts` keyed on the catalog's `muscles[0]`.
- **Fix:** shoulders rows are split by head (`deltHeadOf`, from `creditsFor`) and each head is judged on the 2–6 range. Chips and "add a cluster" lines use the existing "Shoulders (side / rear / front)" labels.
- **Test:** `program-v2-5-volume.test.ts`.

### 7. Volume sheet copy (wrong-number)
- **Root cause:** in a session that also has clusters, `clusterViewUnits` counts each straight set (the v2.5 Leg Day RDLs) as one unit, but the note said they were not counted.
- **Fix:** a second string, `train.volume.straightMixed`, is used when the rotation has such a session. The old line stays for a straight-sets-only week.
- **Tests:** `weekly-volume-labels.test.ts`; `program-v2.test.tsx` is unchanged and passes.

### 8–10. Export units
- **#8:** `buildExportCsv` now passes `unitSystem` from the profile (`settings-account.tsx`). Before, a metric account's rows said `lb`.
- **#9:** the drop note says "at 10 lb". It is the one changed cell in the golden fixture.
- **#10:** `setWeight`, `load` and `weight` are stored and exported in pounds whatever unit was typed. That is unchanged: rounding them would alter the stored record.
  - The new first row (`type: export`) states it.
  - `loadInUnit` and `setWeightKg` carry the typed value.
  - No double conversion was found anywhere (A1).

### 11. Cardio: one walk on two sessions (wrong-number)
- **Repro:** the 10/09 Outdoor Walk (`sourceId` 839679E2…, 1,474 s) is on Push Day `cddJU3gBx0MjJQ404OnU` and on its own session `tUln8cbrbh7XpyNOpggB`. That day's cardio is doubled.
- **Root cause:**
  - `looksLikeSameEffort` returned false for any two blocks from the same store, even with the same id.
  - The importer updates only the first session holding the id.
  - What wrote the copy back after the 10-20 cleanup is unknown.
- **Fix:** the same id twice from the same store now counts as the same effort (`health-workouts.ts`).
- **Test:** added to `health-workouts.test.ts`.
- **Not done:**
  - The duplicate in the account was **not** removed: it is outside Part C. Removing the Push Day copy is a one-line owner-data script.
  - A check across sessions is not built (the live-session check compares blocks within one session).

### 12. Skipped rows hid history (wrong-number, latent)
- **Root cause:** `exerciseHistory` returned a row with 0 sets and a skip reason, and the engine answered "nothing to read".
- **When it would bite:** today's real skips (11/17, 11/25) sit in notComparable or re-entry sessions, so it never has. It would bite on the next skip in a normal session.
- **Fix:** rows with no logged set are not history.
- **Test:** in `progression-proven-step.test.ts`.

### 13. Superset round order (UX) — new `roundAlign`
- **Before:** the member with fewer clusters always ran in the first rounds (`supersetFlow`).
- **Now:** `roundAlign: 'end'` on a block's leader puts it in the LAST rounds. Absent means `start`, which is every block written before today.
- **How the field moves:**
  - It is carried by `normalizeSupersets` (leader only), `snapshotSupersets` (every member of a started session), pair / unpair, the editor draft, undo, replacement and `template-structure`.
  - No rules change: template exercise rows are not key-whitelisted.
- **Tests:** `superset-round-align.test.ts` covers the real Push C, Pull C and Pull D blocks, Push B's default, the side switch, and the timers below.
- **Timers (A3), one per gap, never two:**
  - `restMiniSec`: activation → mini.
  - `sideSwitchSec`: L → R.
  - `transitionRestSec`: member → next member in a round.
  - `roundRestSec`: last member → next round.
  - `restClusterSec`: between a solo lift's clusters.
  - `restAfterSec`: after the lift or block.
- **Drop sets** are a structured planned set (`kind: 'drop'`, weight) riding in the lift's last unit.

### 14–16. Volume labels and guards
- **#14:** "Mixes program versions: v2.4, v2.5." on the rotation line when its sessions differ.
- **#15:** template rows note "L then R, N s between sides" and every row has a `sideSwitchSec` column.
- **#16:** `travel-volume.ts` sorts a row whose `needed` rounds to 0 as met.

### 17–18. Not fixed
- **#17:** no day key is stored. The day comes from `dayKeyAt(timestamp)` in the device's zone at read time, not the profile's offset. A change of phone zone re-files sessions near midnight, and the export's `date` is that local day while `timestamp` is UTC. The fix is to store the local day at finish, which is a schema change, so it is left for a decision.
- **#18:** `exportWorkout` (`health-sync.ts`) has no duplicate check on a replayed finish. The Firestore finish itself is safe (fixed id, sets replaced whole).

## Checked, no bug

- **A1:**
  - Archived templates are out of the picker, rotation and volume (`rotation-templates.ts`, `StartView`, `train-plan.ts`).
  - They stay in history and, now, in the export with `archivedAt`.
  - v2.5 kept every template and exercise id, so history crosses versions by exercise id.
  - No double lb↔kg conversion.
- **A2:**
  - An L+R pair counts once in volume (`clusterCount`).
  - The validity rule runs per cluster group, so per cluster per side.
  - Minis at RIR 0 are never averaged: compliance reads activation RIR only, or working sets for straight lifts.
  - A straight row with no read answers `nothing-to-read`.
- **A4, double progression on real data (owner's 5-lb dumbbells):**
  - rear delt flye 15 × 13 → hold 15 (top 15);
  - skull crusher 15 × 12 → hold 15;
  - calf: engine 40, but v2.5's 45 is honoured (lifter-load);
  - flat 25 × 13 → 30 (after fix #4).
- **A4, other calls:**
  - Shoulder press 70 × 13: the engine says 80, but the owner chose "keep 70" at finish on 12/14, so 70 holds. That is honoured by design.
  - Stall needs consecutive sessions at the same load and reads RIR; 12/14 flat press is not flagged.
  - Re-entry sessions are never read (`engineSessions`).
  - The pull-up rule (+5 lb at 15, the owner's choice) did not fire: the last pull-up session was 12/11 at 12 reps.
- **A5:**
  - Planned v2.5 per rotation matches the spec exactly: chest 6, back 5, quads 5, hamstrings 5, calves 4, side delts 4, rear delts 3, biceps 3, triceps 3, abs 4 (`program-v2-5-volume.test.ts`).
  - Logged rotation, mixed v2.4/v2.5: back 6, calves 3, side delts 3, biceps 2.
- **A6:**
  - `durationMin`: 12/11 → 57, 12/14 → 55, both match.
  - Bodyweight and sleep are on the session row.
  - A replayed finish is idempotent.
  - Sessions get no auto-note: the app never wrote one. Every past note came from a review script.
- **A7:**
  - Steps never reach calorie or maintenance math (`steps.ts`, ADR-0024).
  - Walks are filed by their own start time.

## Part C — written to the account

`scripts/owner-data-2026-12-14-train-v2-5-order.mts`, applied 2026-12-14 13:35 UTC. The second run plans nothing. Backup: `~/ignia-backups/owner-data-2026-12-14-train-v2-5-order-2026-12-14T13-35-20-848Z.json`. Read back from Firestore:

- **C1:** `roundAlign: 'end'` on the leaders of Push C (OH extension), Pull C (incline curl) and Pull D (leg extension). Core `supersetFlow` over the stored rows gives:
  - Push C: r1 OH ext L → R → lateral · r2 OH ext L → R → lateral + drop → skull.
  - Pull C: r1 curl → flye · r2 curl → flye → hammer.
  - Pull D: r1 lateral · r2 leg extension → lateral → leg curl.
  - Push B: unchanged (r1 incline → flye · r2 incline).
- **C2:** OH extension stored as L, R, L, R (2 clusters per side). The 12/14 history reads L 9, 4 and R 9, 6 with fix #5.
- **C3:** the Push lateral raise's drop step is a structured `drop` set at 10 lb. It was already stored that way, so nothing was written.
  - It is missing from the 12/14 log because the step was left unfilled, and unfilled steps are removed at finish.
- **C4:**
  - Push DB Flat Press `targetLoad` stays 30.
  - One `loadLog` entry was added: 25 → 30, `by: prompt`, "Owner, 2026-12-14: 25 × 13 @RIR 1 exceeded range → +5 (next Push: 30)".
  - The app on phones now opens 30 (lifter load).
  - With this branch it reads "add load → 30 · Already done: 9 reps at 30 lb".
  - No other load changed.

**`roundAlign` reaches a phone with the 2026-12-14 OTA**, on the launch after the download. Before that, sessions run the old order (shorter member first), and saving Push or Pull in the old template editor drops the field. If that happened, re-run the script: it plans nothing when the field is intact.

## Shipped (2026-12-14)

The owner then asked for the work to ship. Merged to `main` and deployed:
- **Commits**: `eb467eee` (audit fixes, Part C script, retro, architecture), `d59e2a27` (cloud export), `f9568733` (bundle re-baseline).
- **Firestore rules and Cloud Functions** deployed; the new function is `cloudExport`.
- **OTA**: iOS group `4ba3c13d…` (`e6d2973e…`); Android vc 54 `df2a9bf1…` and vc 53 `7dfb34da…`, pinned. Each was read back on its runtime.

Checks:
- core: 3087 tests;
- mobile: 4590 tests;
- rules and functions: 1398 tests;
- mobile `tsc` clean;
- `expo export` passed, with the perf budget re-baselined.

Scheduled cloud export (Part B) stays OFF until the owner's steps in `docs/cloud-export.md` are done.

## Round 2 (2026-12-14, branch `train-round-2`)

Owner's "Train fixes, round 2", reproduced on the 12/14 15:21 export. Nothing here is deployed; Part B is live in the account (`scripts/owner-data-2026-12-14-train-round2.mts`, backup `~/ignia-backups/owner-data-2026-12-14-train-round2-2026-12-14T16-49-31-246Z.json`, second run "Nothing to do").

| # | Item | Severity | Status | Why / where |
|---|---|---|---|---|
| R1 | A1: a row read whichever template logged the lift last (Pull rear delt read Push 12/14: 15 instead of its own 20) | wrong-number | fixed | core `lineageSessions`: own template id first (every version), else another template, labelled |
| R2 | A1: B2's rear delt call was a "baseline set", not double progression | wrong-number | fixed (data) | the 2026-10-16 baseline came with the row from Pull; removed on Push, kept in `systemNotes` |
| R3 | A4: an untick + re-tick re-stamped `loggedAt` (12/14 lateral raise activations at 12:56, after their minis at 12:45) | data-loss | fixed | `loggedAt` = first completion, never moved; `lastEditedAt` on any later change |
| R4 | A5: 13 rows with an empty `loadSource` | data-loss | fixed | all Plank (timed, weight 0, no reps): read now; before 2026-09-16 `legacy`, after `template` |
| R5 | A1: "Same weight as last time" with no number or date | UX | fixed | one sentence: "30 lb — same as 12/7 (30 × 10/10)"; "Back to 30 lb: you hit 25 × 13 @RIR 1 on 12/14 and did 30 × 10/10 on 12/7"; "(From Pull Day 12/11.)" |
| R6 | A2: the drop after the last cluster was walked past (12/14 has none logged) | UX | fixed | the 10 s rest into it says "Next: Drop set · DB Lateral Raise at 10 lb" (`FlowRest.intoDrop`) |
| R7 | A3: L, R, L, R read as "4 clusters" | UX | fixed | "2 rounds × L+R"; export `clusters` 2 + `unilateral` true |
| R8 | A6: program history mixed into the runner's cues | UX | fixed (code); data on `--a6` | `systemNotes` (hidden, editor "Program notes (n)"), `cue` in the export |
| R9 | A7 #18: Health got a second workout on a replayed finish | UX | fixed | one write per session start, kept on the device |
| R10 | A4: the legacy `timestamp` on set rows | — | documented | it stays the session start; `setLoggedAt` / `lastEditedAt` are the set's times (export units note) |
| R11 | A2: drop sets in volume | — | documented | ADR-0046: a drop is part of the cluster before it; it adds no unit (12/14 side delts 2, not 3) |
| R12 | A7: auto session notes on 12/11, 12/14 | — | documented | by design: the app never wrote one (round 1) |
| R13 | A7: `durationMin` with pauses / backgrounding | — | no bug | active time from pause segments (`session-pause.ts`); backgrounded time counts; idle end offered at finish |
| R14 | A7: duplicate session on re-save / sync | — | no bug | fixed id, sets replaced whole (round 1) |
| R15 | A7: regression flag with RIR and load | — | fixed in round 1 | `progression-proven-step.test.ts` "12/14 is not a regression" |
| R16 | A7: rounding to the dumbbells | — | fixed in round 1 | "a 5-lb dumbbell step: never 27.5"; rear delt's 2.5 increment rounds to the 5-lb set |
| R17 | A7 #17: day = device local time at read | UX | deferred | it IS device local time; a phone zone change re-files near-midnight sessions; fixing needs a stored day on every session |
| R18 | A8: cloud export schedule, retention, `latest`, status, alert | — | checked | 03:00 America/Puerto_Rico, keep 30; `latest` uploaded with `conflictBehavior: replace` (same id; the ledger dedups by id); Settings shows "Last export"; alert after 2 failed days (one scheduled run a day; retries inside a day don't count). Folder: OneDrive app folder `Apps/Ignia Export` |

**Departures from the letter of the request**
- **A2/B3:** no new `dropSet` field. The drop is already a structured planned set (`{kind: 'drop', weight: 10}` after the last cluster's minis); the export derives a `dropSet` column ("10 lb after last cluster").
- **A3/B4:** no stored `unilateral`/`clusters`: both derive from the L/R labels (core `sidesOf`), so they cannot disagree with the plan. Export has both columns.
- **A6 data:** the cue → `systemNotes` moves wait for this build: the editor in phones today drops `systemNotes` on save. Run `npx jiti scripts/owner-data-2026-12-14-train-round2.mts --apply --a6` after the OTA (12 lines on 11 rows: hollow ×2, OH ext, Pull leg curl ("Baseline pending"), lateral ("Moved to LAST 9/4"), RDL ("12/08…"), calf ×2 ("45 lb from 12/13…"), Leg incline + row ("Baseline: Sun 11/29")).
- **Cue/field mismatches left as stored (B5):** Leg seated leg curl cue "≥15" vs `targetReps` 12; hanging leg raise "≥15 → add weight" has no progression; flat press "stay at 30 until 12" has none either.

**Lineage changes no load.** Every active row's call, before vs after: same loads, except Pull rear delt (hold 15 from Push 12/14 → hold 20 from its own 12/11, the Pull template's 20). Reasons differ on 5 rows that now read their own template's session.

**Volume, 12/14 (direct / fractional):**

| | per activation (what A3 guards) | per L+R round (stored rule) |
|---|---|---|
| 12/14 Push: triceps | 5 / 6.5 | 3 / 4.5 |
| 12/14 Push: side delts | 2 / 2.5 | 2 / 2.5 |
| rotation: triceps | 5 / 7 | 3 / 5 |
| rotation: side delts | 3 / 3.5 | 3 / 3.5 |
| week to 12/14 | same as rotation | same as rotation |

**Tests added:** core `session-call` (lineage, cross-template label, B1 basis), `session-idle` (loggedAt/lastEditedAt), `load-source` (new), `csv-export` (schema 3 filled), `rest-after-set` (drop next), `volume-credits` (L/R rounds, drop), `progression-apply` (systemNotes carried); mobile `train.rec-basis` (sentences), `train.template-draft` (rounds × L+R), `health-export-replay`; functions `cloud-export` (one `latest` over two runs).

Checks: core 3106 tests + typecheck; mobile 4602 tests + `tsc`; functions build + 1417 rules/spec tests; React Compiler 431 compiled / 6 skipped (as on `main`). `expo export` and the perf budget were not run.
