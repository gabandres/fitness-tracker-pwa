# Ignia UX round 5 (iOS, full sign-off matrix), 2026-12-13

Rubric core 1.0.0 · packs ios 1.0.0, android 1.0.0 (P-MOB-A1…A92) · judge Claude Opus 5.5 on ppe (Reviewers A and B,
verify; the lead as juror on the one disputed High) · capture Maestro, Release build of `main` (round-4 fixes
`dd22901b`, shipped as the second 2026-12-13 OTA), iPhone 17 + iPhone SE (3rd gen) simulators iOS 27.2, account
reseeded 2026-12-13.

Matrix: en-dark (227 screens), en-light (93), es-PR-light (177), pt-BR-dark (123), en-dark AX5 text incl. Train (177),
iPhone SE (93), sign-up form (38), onboarding from a server-made throwaway, deleted afterwards (32). **No Android**
(the OnePlus stayed locked).

The owner answered round 4 with "do all open": all 18 open findings fixed (`dd22901b`) and shipped, and this round
run as the sign-off round. Product calls taken for it: Trends puts Weekly budget under the answer, Maintenance history
inside "How this number is worked out", Weight trend as one row to Body; Train lists 3 exercises with Show all.

## Results

**Compliance**:
- Pass: contrast (78/78), locale parity (3,446 keys × 3), mojibake (one regex hit is the word "SESSÃO").
- **Fail**: M-LEN-2 (Trends), M-TRUNC-1 (2), P-IOS-01 (1).
- Not tested: N-NAME, N-KEY, A-* audit.

**Judged score**: **94.6/100**, no cap (Reviewer A 96.0, Reviewer B 92.6; weighted A 7 / B 4.5 as in rounds 1–4).
Reviewer B scored 89.4 under a C1 cap for `ignia-r-finish-N-FIGURE-1`; the verifier disputed it and the juror dropped
it (below), so no N-* finding is open. Trend: 90.4 → 87.7 → 87.9 → 89.3 → **94.6**.

**Findings after verify**: 0 High · **4 Medium** · 8 Low · 1 owner question · 1 dropped · 1 duplicate merged.

**Since round 4**: 13 verified fixed, among them the High (a new user's Maintenance line starts on day one; checked in
code, the chart is collapsed in the frames), Edit entry and the measurement sheet at AX5, the es-PR rest bar, es-PR
"registro", pt-BR "Jejum", progression copy naming the template's load in all three locales, "usually 59 min", one
primary action on a new user's Train tab. Partly: Trends (≈2.1 screens), Train (≈1.77), Body (≈1.62), the first-log
scroll (the row stops half under the tab-bar fade). Not fixed: the pt-BR date pill ("13/12/2026", now on Edit entry
too).

**Gate**: not clean (4 Medium) · non-clean in a row: 5. The owner decides whether to fix and run round 6.

## What is left that matters

| Finding | What it would take |
|---|---|
| `ignia-f-43-trends-new-M-TRUNC-1-1`: a new user's Weekly budget draws "Used this week" one letter per line | stack label over value when the value is long (any week with unlogged days has it); `trends.tsx:1653/1969` |
| `ignia-t-trends-M-LEN-2-1`: Trends ≈2.1 screens | the Protein chart's lower half and the Sleep/water/fasting row sit past 2.0: shorten the Protein chart, or accept Trends as a list page |
| `ignia-r-template-card-M-TRUNC-1-1`: es-PR session-start sheet breaks "Bench Press" mid-word | let the long "por encima de la plantilla (170 lb)" detail wrap under the name |
| `ignia-t-train-P-IOS-01-2`: AX5 Train "Empty workout" / "Log a run" run off both edges, "Template / s" | stack the two links and let the heading wrap whole at accessibility sizes (it predates round 4) |

## Owner questions

1. `ignia-f-43-trends-new-OQ-1`: on a new account's first day, the Weekly budget counts the six days before sign-up as
   eaten at target ("122 + 10,320 assumed of 12,040 kcal … the week is on budget"). Should the first week count only
   from day one (as the Maintenance line now does)? Recommended: yes.

## Juror ruling

- `ignia-r-finish-N-FIGURE-1` (High, disputed) → **dropped**. Its evidence pairs Finish ("next time starts at 170 lb")
  with `r-session-01` ("180 lb today, same as last time"), but `train.yaml` captures `r-session-01` *before* `r-finish`,
  so that frame shows the seeded history (the seed writes sessions directly, with no Finish), not what that Finish did.
  The verifier read the code path: the default chip records a kept load and the next session opens at it
  (`FinishSheet.tsx:536/1646`, `progression-apply.ts:195`, covered by `superset-context.test.ts:332`).

## Criteria

| # | Criterion | Weight | A | B | Held back by |
|---|---|---|---|---|---|
| C1 | System status | 8 | 10 | 10 (6 under the dropped cap) | |
| C2 | Plain words & copy | 8 | 9 | 9 | s-entry-menu-U-OTHER-1, s-weight-W-STYLE-2, t-trends-U-OTHER-1 |
| C3 | Control & undo | 8 | 10 | 10 | |
| C4 | Platform consistency | 8 | 10 | 10 | |
| C5 | Recognition & IA | 10 | 10 | 8 | t-trends-M-LEN-2-1; Train/Body M-LEN (Low) |
| C6 | Efficiency | 8 | 10 | 10 | sign-up to first meal 9 steps (budget 10) |
| C7 | Hierarchy | 7 | 9.5 | 9 | f-45-U-HIER-3-1, t-train-U-HIER-3-1 |
| C8 | Errors & dialogs | 8 | 10 | 10 | |
| C9 | Empty/loading/first run | 6 | 9.5 | 10 | f-30-U-EMPTY-3-1 |
| C10 | Keyboard & focus | 8 | 10 | 10 | tiles and code only |
| C11 | Names & announcements | 8 | 10 | 10 | tiles and code only |
| C12 | Contrast, scaling, targets | 13 | 8 | 7 | f-43-trends-new-M-TRUNC-1-1, r-template-card-M-TRUNC-1-1, t-train-P-IOS-01-2 |

## Findings (open, High → Low)

| Severity | ID | Rule | Combo | Summary |
|---|---|---|---|---|
| Medium | `ignia-f-43-trends-new-M-TRUNC-1-1` | M-TRUNC-1 | en-dark-onb | A new user's Weekly budget draws its "Used this week" label one letter per line ("U/s/e/d/t/h/i/s/w/e/e/k", running into f-44) because the value "122 + 10,320 assumed of 12,040 kcal" keeps its line (flexShrink 0) and squeezes the  |
| Medium | `ignia-r-template-card-M-TRUNC-1-1` | M-TRUNC-1 | es-PR-light | es-PR template preview breaks the exercise name mid-word, "Be / nch / Pre / ss", because the detail "3 × 8 · 180 lb · por encima de la plantilla (170 lb)" takes the row's width (the sheet that starts the session). |
| Medium | `ignia-t-train-P-IOS-01-2` | P-IOS-01 | en-dark-ax5 | At AX5 the "Empty workout" / "Log a run" links run off both screen edges ("…pty …kout", "Log a…") and the "Templates" heading breaks to "Template / s"; already so in round 4's AX5 tile, unreported. |
| Medium | `ignia-t-trends-M-LEN-2-1` | M-LEN-2 | en-dark | Partly fixed: Weekly budget now sits under Where you stand on the first screen and Maintenance history moved into the hero, but Trends is still ~2.1 screens (scroll 1367/652 pt; frame alignment 01->02->03 the same), just over 2.0; |
| Low | `ignia-f-30-U-EMPTY-3-1` | U-EMPTY-3 | en-dark-onb | Partly fixed: after the first log Today now scrolls, but stops with the new "Banana, raw" row only half in view: its name shows, its time, protein and 122 kcal sit under the tab bar fade (f-22, and still on f-40/f-41/f-42). The sc |
| Low | `ignia-f-45-U-HIER-3-1` | U-HIER-3 | en-dark-onb | A new user's Train tab says the same thing three times on one screen: hero "No workouts yet — pick a starter below to begin.", Next up "No templates yet. Create one to start a workout in a tap.", History "No workouts yet. Pick a s |
| Low | `ignia-s-entry-menu-U-OTHER-1` | U-OTHER | es-PR-light | With "registro" now the word for a logged item, es-PR and pt-BR use the same word in the Quick add feature's name: the menu reads "Editar registro / Añadir a Registro rápido" (pt-BR "Editar registro / Adicionar ao Registro rápido" |
| Low | `ignia-s-weight-W-STYLE-2` | W-STYLE | pt-BR-dark | Not fixed: the pt-BR weight sheet pill still reads "13/12/2026", and Edit entry's pill, worded in round 4 ("13 de dez. de 2026"), now reads "13/12/2026" too; Today, History and the day header say "dom., 13 de dez.". The DayStepper |
| Low | `ignia-t-body-M-LEN-2-1` | M-LEN-1 | en-dark | Partly fixed: the chart caption is one line and the Apple Health import is a one-line row, but Body is still ~1.62 screens (scroll 1054/652 pt; frames 01->02 ~1590 px), over 1.5; past 1.5: the second weigh-in row and the Apple Hea |
| Low | `ignia-t-train-M-LEN-2-1` | M-LEN-1 | en-dark | Partly fixed: Exercises shows 3 with Show all (5), but Train is still ~1.77 screens by frame alignment (01->02 ~1750 px, 02->03 ~240 px over 2576 px tiles), over 1.5; metrics.json says 1.0 because its scroll read saw no scroll (co |
| Low | `ignia-t-train-U-HIER-3-1` | U-HIER-3 | en-dark-onb | A new user's empty Train tab says "No workouts yet" twice: the hero ("No workouts yet — pick a starter below to begin") and History ("No workouts yet. Pick a starter above to begin"), around the same Starters button. |
| Low | `ignia-t-trends-U-OTHER-1` | U-OTHER | en-dark-onb | New user's Weekly budget says "122 + 10,320 assumed of 12,040 kcal"; what "assumed" means ("6 unlogged days counted at your target") sits under the bars, a screen lower. Proposed rule: a qualifier on a figure is explained in the s |
| Advisory | `ignia-f-43-trends-new-OQ-1` | OQ | en-dark-onb | On the account's first day the Weekly budget counts the six days before the account existed as eaten at target ("122 + 10,320 assumed of 12,040 kcal", "6 unlogged days counted at your target", "the week is on budget"), the same pr |

## Measured

Page length (screens; frame-offset method, approximate):

| Tab | en-dark (reference) | en-light | es-PR | pt-BR | SE | AX5 | Notes |
|---|---|---|---|---|---|---|---|
| Trends | 2.10 | 2.10 | 2.10 | 2.04 | 2.76 | 2.30 |  |
| Settings | 3.12 | 3.12 | 3.26 | 3.10 | 4.21 | 7.87 | list page |
| Train | 1.00 | 1.66 | 1.67 | 1.75 | 1.14 | 5.27 | en-dark 1.00 is a misread (no scroll seen); tiles ≈1.77 |
| Today | 2.08 | 2.07 | 2.17 | 2.18 | 2.62 | 1.00 | list page |
| Body | 1.62 | 1.62 | 1.67 | 1.59 | 1.56 | 1.96 |  |

Other checks:
- Contrast: 0 of 78 pairs fail.
- Readability (advisory): see readability-en.json / readability-es-PR.json.
- Sign-up to first meal: 9 steps from the account created (budget 10).
- `diff.md`: 8 new, 5 "regressed" (all partly-fixed or not-fixed carries from round 4, marked fixed there), 42 closed.

## Not checked

- **Android**: no capture (the phone was locked). Round 2's Android-only fixes stay unverified.
- **Screen reader**: none ran; C10 and C11 from tiles and code only.
- **Capture misses**: the Maintenance history chart (now collapsed: a new user's day-one line checked in code only);
  the tour (`f-31`–`f-36` show Today); the water and hunger sheets, `s-add-typed-kcal`, `g-food-detail*`, AX5
  `s-weight`; scan screens (no camera); the `x-trends-*` frames repeat the same scroll positions.
- **Coverage**: settings pages outside en-dark, plan/trip-mode states, the template editor, library and exercise detail
  sampled; SE glanced at.
- **Capture notes**: the reinstall signed the simulator out again and the first AX5 pass failed at setup; it was rerun
  after en-dark signed in.
