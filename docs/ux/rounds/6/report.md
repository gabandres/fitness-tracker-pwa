# Ignia UX round 6 (iOS + Android, full sign-off matrix), 2026-12-13

Rubric core 1.0.0 · packs ios 1.0.0, android 1.0.0 (P-MOB-A1…A92) · judge Claude Opus 5.5: Reviewer A on ppe,
Reviewer B and the verify pass on sss (owner overrode the usage gates; ppe stood at 79 % of its week) · capture Maestro,
Release build of `main` (round-5 fixes `96853c7e`, shipped in the 2026-12-13 OTA), iPhone 17 + iPhone SE (3rd gen)
simulators, account reseeded 2026-12-13; **Android**: the OnePlus on production 1.2.11 (vc 54) with OTA `01a27187`
(the round-5 fixes), driven by adb/uiautomator, en light.

Matrix: en-dark (227 screens), en-light (93), es-PR-light (177), pt-BR-dark (123), en-dark AX5 text (177), iPhone SE
(93), sign-up form (38), onboarding from a server-made throwaway, deleted afterwards (32), Android en-light (38: five
tabs with scroll positions, Add food, History and day, weight sheet).

## Results

**Compliance**:
- Pass: contrast (0 of 78 pairs fail), locale parity (3,446 keys × 3), mojibake (one regex hit is the word "SESSÃO").
- **Fail**: N-FIGURE (1), P-IOS-01 (2), W-TERM (1), W-UNIT (1), X-ignia-03 (1), U-WALK-4 (1).
- Not tested: N-NAME, N-KEY, A-* audit; screen reader.

**Judged score**: **91.1/100**, C1 capped at 6 by `ignia-s-history-N-FIGURE-1` (Reviewer A 92.3; Reviewer B 90.9 as
filed, 89.3 with the same cap once the verifier confirmed the High; weighted A 7 / B 4.5 as in rounds 1–5).
Trend: 90.4 → 87.7 → 87.9 → 89.3 → 94.6 → **91.1**. The drop is new ground, not regressions: Android was reviewed for
the first time since round 2, and the SE History calendar bug was already in round 5's SE tile, unreported.

**Findings after verify**: **1 High · 6 Medium** · 12 Low · 0 owner questions · 0 dropped (7 of 7 High/Medium confirmed).

**Since round 5**: 10 verified fixed: all 4 Mediums (a new user's "Used this week" on one line; Trends ≈2.0 screens;
the es-PR preview no longer breaks "Bench Press"; AX5 Train links stacked, "Templates" whole), the owner question (the
first week counts from the account's first day, earlier days greyed), "No workouts yet" said once, no History section
for a new user, the pt-BR date pill ("13 de dez. de 2026"), "Atajos"/"Atalhos", "assumed" explained in place. Partly:
the first-log scroll (now only the macro line sits in the tab-bar fade), Train (≈1.58 screens), Body (≈1.52).

**Android**: no Android-specific defect in the 38 frames (Health Connect wording, back arrow, sheet idioms fine).
Sheet height and system back were not exercised.

**Gate**: not clean (1 High, 6 Medium) · non-clean in a row: **6**. The skill's stop rule (three non-clean rounds)
has long been passed on the owner's say-so; the open items below are the questions to send.

## What is left that matters

| Finding | What it would take |
|---|---|
| `ignia-s-history-N-FIGURE-1` (High): on iPhone SE the History calendar wraps 6 days per row, so every date sits under the wrong weekday | size the 7 cells from the measured row width (floor) or lay the month out as rows of 7; `history/index.tsx:553/578` |
| `ignia-s-barcode-P-IOS-01-1`: at AX5 the barcode overlay runs off both ends; "Type the number" and Cancel unreachable | let the overlay scroll (or cap the hint/buttons' text multiplier); `BarcodeScanner.tsx:485` |
| `ignia-r-template-card-P-IOS-01-1`: at AX5 the session-start sheet shows no exercises, "Edit template" cut | let the footer scroll with the list at accessibility sizes; `TemplatePreviewSheet.tsx:70-114` |
| `ignia-f-44-trends-new-U-WALK-4-1`: Protein card says "No food logged" right after the first log | give the Protein chart the calorie chart's today-only case; `TrendsCharts.tsx:1265` (cf. `:528`) |
| `ignia-f-44-trends-new-W-UNIT-1`: "Log 13 more and Ignia measures…" has no unit | "13 more days" in en / es-PR / pt-BR (`today.measureNext`) |
| `ignia-s-food-detail-W-TERM-1`: es-PR "Comida" is both the meal and saved foods | rename My Foods to "Mis alimentos" (pt-BR already says "Meus alimentos") |
| `ignia-t-body-X-ignia-03-1`: es-PR "Estimado U.S. Navy" | "Estimación (Marina de EE. UU.)", matching its own info sheet |

## Criteria

| # | Criterion | Weight | A | B | Held back by |
|---|---|---|---|---|---|
| C1 | System status | 8 | 6 (cap) | 8 (6 with the cap) | s-history-N-FIGURE-1, f-44-trends-new-U-WALK-4-1 |
| C2 | Plain words & copy | 8 | 8 | 7 | s-food-detail-W-TERM-1, f-44-trends-new-W-UNIT-1, t-body-X-ignia-03-1; Low copy items |
| C3 | Control & undo | 8 | 10 | 10 | |
| C4 | Platform consistency | 8 | 10 | 10 | Android idioms fine |
| C5 | Recognition & IA | 10 | 10 | 8.5 | Trends/Train/Body M-LEN (Low) |
| C6 | Efficiency | 8 | 10 | 10 | sign-up to first meal 9 steps (budget 10); lifter task within budget |
| C7 | Hierarchy | 7 | 10 | 9 | t-trends-U-HIER-3-2, f-44-trends-new-U-HIER-3-1 |
| C8 | Errors & dialogs | 8 | 10 | 10 | |
| C9 | Empty/loading/first run | 6 | 9.5 | 9.5 | f-30-U-EMPTY-3-1, f-47-body-new-U-EMPTY-3-1 |
| C10 | Keyboard & focus | 8 | 10 | 10 | tiles and code only |
| C11 | Names & announcements | 8 | 10 | 10 | tiles and code only |
| C12 | Contrast, scaling, targets | 13 | 8 | 8 | s-barcode-P-IOS-01-1, r-template-card-P-IOS-01-1, t-trends-M-TRUNC-2-1 |

## Findings (open, High → Low)

| Severity | ID | Rule | Combo | Summary |
|---|---|---|---|---|
| High | `ignia-s-history-N-FIGURE-1` | N-FIGURE | en-dark-se | On iPhone SE (375 pt) the History calendar wraps after 6 day cells, so every date sits under the wrong weekday header: Nov 15 (a Sunday) under M, Dec 13 (today, Sunday) under F, and the S column is e… |
| Medium | `ignia-s-barcode-P-IOS-01-1` | P-IOS-01 | en-dark-ax5 | At AX5 the barcode scanner (Log by barcode, a primary task) overflows its non-scrolling centred overlay: the title "Point at a barcode" runs up under the status bar ("…barcode" over the clock) and "T… |
| Medium | `ignia-s-food-detail-W-TERM-1` | W-TERM | es-PR-light | es-PR uses "comida" for two concepts on the same sheet: the meal picker label "Comida" (Desayuno/Almuerzo/Cena) and the saved-foods list "Guardar en Mis Comidas"; the barcode screen says "Las comidas… |
| Medium | `ignia-f-44-trends-new-U-WALK-4-1` | U-WALK-4 | en-dark-onb | Right after the first log, a new user's Protein card says "No food logged in the last 7 days." while the same screen counts the banana ("Log food on 3 days 1 of 3", "Used this week 122 of 1,720 kcal"… |
| Medium | `ignia-f-44-trends-new-W-UNIT-1` | W-UNIT | en-dark-onb | "Log 13 more and Ignia measures what you actually burn" has no unit: 13 more what? (daysToGo counts logged days). Same key on Today's hero, and es-PR "Registra 13 más", pt-BR "Registre mais 13" lack … |
| Medium | `ignia-t-body-X-ignia-03-1` | X-ignia-03 | es-PR-light | es-PR Body fat card reads "Estimado U.S. Navy" (English, and an adjective where a noun is needed) while es-PR's own info sheet says "la fórmula de la Marina de EE. UU." and pt-BR translates it ("Esti… |
| Medium | `ignia-r-template-card-P-IOS-01-1` | P-IOS-01 | en-dark-ax5 | At AX5 the template preview (the sheet that starts a session) shows no exercises: the fixed footer (Start Upper A + Edit template, each two lines) takes the whole 85% sheet, the exercise ScrollView b… |
| Low | `ignia-f-30-U-EMPTY-3-1` | U-EMPTY-3 | en-dark-onb | Partly fixed (still open): after the first log Today scrolls further than in round 5 (the "Banana, raw" name, time, protein and 122 kcal now readable), but the row's second line "29 g carbs · 0 g fat… |
| Low | `ignia-t-today-W-STYLE-1` | W-STYLE | en-dark-ax5 | At AX5 the hero line breaks between the operator and its number: "7-day average 2,090 kcal · guide ≤ / 2,200"; the space after "≤" is a normal space in all three locales. |
| Low | `ignia-s-add-mealtext-W-STYLE-1` | W-STYLE | es-PR-light | es-PR example placeholders switch abbreviation between neighbouring logging sheets: "ej. 2 huevos…" (Describe una comida), "ej. Pollo con arroz" (Escríbelo) but "p. ej., Chili de pavo" (Crea una rece… |
| Low | `ignia-t-train-M-LEN-2-1` | M-LEN-1 | en-dark | Partly fixed: History now shows 2 rows with Show all (9), but Train is still ~1.58 screens (frames 01->02 1520 px over 2622 px tiles; metrics.json 1.59 in every combo), over 1.5; past 1.5 sit the sec… |
| Low | `ignia-t-body-M-LEN-2-1` | M-LEN-1 | en-dark | Partly fixed: Body shows one inline weigh-in and a shorter chart, but is still ~1.52 screens (frames 01->02 1340 px; metrics.json 1.52, es-PR 1.57, pt-BR 1.59), just over 1.5; the Apple Health import… |
| Low | `ignia-t-trends-M-TRUNC-2-1` | M-TRUNC-2 | en-dark-ax5 | At AX5 the Protein legend "7-day average" runs past the card and off the screen edge (the final "e" is cut): legendItem has no flexShrink, so legendText's flexShrink never applies. |
| Low | `ignia-t-trends-M-LEN-1-1` | M-LEN-1 | en-dark | Trends is ~2.0 screens (metrics.json 2.00; frames 01->03 2589 px over 2622 px tiles), over the 1.5 line; past 1.5: the lower Protein chart and the Sleep, water and fasting row. |
| Low | `ignia-t-trends-U-HIER-3-2` | U-HIER-3 | en-dark | "Where you stand" is a 7-line bold paragraph that also explains the protein plan ("Your home plan sets its own protein target: 165 g, with a 150 g minimum … your usual target is 145 g"), which the Pr… |
| Low | `ignia-f-44-trends-new-U-HIER-3-1` | U-HIER-3 | en-dark-onb | A new user's maintenance card says "Formula estimate" twice: the pill over the number and the caption "Formula estimate, from your weight, height, age, sex and activity". |
| Low | `ignia-r-editor-U-OTHER-1` | U-OTHER | en-dark | Inside Edit template the Bench Press row reads "3 × 8 · 185 lb · up from the template's 170 lb": on the template's own editor it is unclear whether the template is 170 or 185 and which one Save keeps… |
| Low | `ignia-f-45-train-new-W-VERB-1` | W-VERB | en-dark-onb | A new user's primary Train button is the noun "Starters" (es-PR "Plantillas base") under NEXT UP, beside the verb links "Build your own", "Empty workout", "Log a run". |
| Low | `ignia-f-47-body-new-U-EMPTY-3-1` | U-EMPTY-3 | en-dark-onb | After the first weigh-in Body shows only "165.0 lb Today's weigh-in" and the button: nothing says a trend and pace appear after a second weigh-in (Trends' checklist says "Weigh in twice 1 of 2"). |

## Measured

Page length (screens; frame-offset method, approximate; Android not measured):

| Tab | en-dark (reference) | en-light | es-PR | pt-BR | SE | AX5 | Notes |
|---|---|---|---|---|---|---|---|
| Trends | 2.00 | 2.00 | 1.92 | 1.92 | 2.24 | 1.71 |  |
| Settings | 3.12 | 3.13 | 3.26 | 3.21 | 4.16 | 7.31 | list page |
| Train | 1.59 | 1.59 | 1.59 | 1.59 | 1.09 | 4.28 | SE 1.09 is the capture artifact (in-progress workout) |
| Today | 2.01 | 2.02 | 2.11 | 1.64 | 2.60 | 1.00 | list page; AX5 1.00 unmeasured |
| Body | 1.52 | 1.52 | 1.57 | 1.59 | 2.07 | 1.71 |  |

Other checks:
- Contrast: 0 of 78 pairs fail.
- Readability (advisory): 43 en / 133 es-PR advisory lines; `readability-en.json` / `readability-es-PR.json`.
- Sign-up to first meal: 9 steps from the account created (budget 10).
- `diff.md`: 16 new, 3 "regressed" (partly-fixed carries marked fixed in round 5), 25 closed; its one metric
  regression (Train 1.0 → 1.59) compares against round 5's misread 1.00 (its tiles showed ≈1.77): Train got shorter.

## Not checked

- **Screen reader**: none ran; C10 and C11 from tiles and code only.
- **Android**: page length, sheet heights, system back, dark theme, es-PR/pt-BR, large font; settings pages beyond the
  Settings tab's scroll frames.
- **Capture misses**: the tour (`f-30`–`f-36` show Today); at AX5 the weight, water, sleep, hunger, food-detail and
  history-day sheets show the screen underneath; `s-add-typed-kcal` shows the empty sheet; water missing in es-PR and
  pt-BR; scan screens (no camera); AX5 `r-session-01` shows the Train list; whether the AX5 entry menu scrolls to
  Delete.
- **Coverage**: en-light and SE sampled; pt-BR settings pages, plan/trip-mode states, editor/library/exercise detail
  partly read.
- **Capture artifacts**: a failed SE setup step left an in-progress "Upper A" workout (visible on SE Train; discarded on
  Android without saving); two "Upper A · Sun Dec 13" capture sessions in Train history.

## Recheck, 2026-12-14 (changed screens only)

The owner asked for all seven High/Medium fixed (`2432e0a21`) and only the changed screens rechecked. A Release build of
that commit was captured on the same simulators: SE sheets, AX5 sheets and Train, es-PR tabs and sheets, a fresh
onboarding (server-made throwaway, deleted after). The AX5 pass ran in es-PR (the account's language carried over); the
layouts are what was checked. All seven are **verified fixed** (`status: verified`, `recheck` on each line, frames in
`evidence/recheck-*.png`):

| Finding | Seen |
|---|---|
| `ignia-s-history-N-FIGURE-1` | SE calendar: 7 columns, every date under its weekday |
| `ignia-s-barcode-P-IOS-01-1` | AX5 scanner: starts below the status bar, scrolls to "Type the number" and Cancel |
| `ignia-r-template-card-P-IOS-01-1` | AX5 session-start sheet: the summary and exercises show; Start/Edit scroll with them |
| `ignia-f-44-trends-new-U-WALK-4-1` | first log: Protein says "Today shows here tomorrow" |
| `ignia-f-44-trends-new-W-UNIT-1` | "Log food on 13 more days and Ignia measures…" (plural in en, es-PR, pt-BR) |
| `ignia-s-food-detail-W-TERM-1` | es-PR "Guardar en Mis alimentos" |
| `ignia-t-body-X-ignia-03-1` | es-PR "Estimado de la Marina de EE. UU." |

Open after the recheck: 0 High, 0 Medium, the 12 Lows above. Not a full round: a clean round still needs a full pass.
