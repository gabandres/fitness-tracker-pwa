# Ignia UX round 2 (iOS + Android, full), 2026-12-12

Rubric core 1.0.0 · packs ios 1.0.0, android 1.0.0 (P-MOB-A1…A92) · judge Claude Opus 5.5 (Reviewer A on ppe, B on
sss; walkers W1 sss, W2 ppe; verify sss ×2; juror Fable 5.2) · capture Maestro, Release build, iPhone 17 + iPhone SE
(3rd gen) simulators iOS 27.2; OnePlus 8T (vc 54 + OTA `6c5028c9`) by adb/uiautomator · commit dae9e7421 (round-1
fixes `dc5feda4b`, shipped as the 2026-12-12 OTA).

Matrix: en-dark (227 screens: tabs, sheets, fixups, settings pages, train, gaps), en-light and es-PR-light (177 each),
pt-BR-dark (93), en-dark AX5 text (93), en-dark iPhone SE 375 pt (93), first run (sign-up form 4 + onboarding 32, on
throwaway accounts deleted afterwards), Android en-light (38). Same capture account and plan window as round 1
(2,050–2,300 kcal, protein 165 / minimum 150, weekly guide 2,200).

## Results

**Compliance**: contrast, locale parity and mojibake pass · **fail**: N-FIGURE (3), X-ignia-04 (3), X-ignia-03 (4),
M-LEN-2 (2), P-MOB-A39 (1), A-3.2.4 (1) · not tested: N-NAME, N-KEY, A-* audit (no accessibility audit, no screen reader).
**Judged score**: 87.7/100, weighted as in round 1 (A 7, B 4.5): Reviewer A 89.6 over 10 criteria (C10/C11 unscored;
C9 and C12 from the SE + first-run supplement), Reviewer B 84.8 (81.9 without the untested C10/C11). Caps: C1 at 6
for B (open N-FIGURE). Round 1 was 90.4 on a narrower matrix (en-dark + es-PR only); most new findings come from the
cells round 1 never captured (pt-BR, AX5, SE, Android, settings pages, first run), not from screens that got worse.
**Findings after verify**: 4 High · 21 Medium · 23 Low · 1 advisory · 1 owner question (+ 1 duplicate). Verify:
27 of 29 High/Medium confirmed, 3 downgraded to Low, 1 sent to the juror (owner-check), 0 dropped.
**Since round 1**: 19 fixed (verified on tiles) · 4 still open (partly fixed: Trends maintenance-axis unit, Trends,
Train and Body length) · 47 new · metric regressions 0.
**Gate**: not clean (4 High, 21 Medium) · clean in a row 0 · non-clean in a row **2** → fix, then round 3. A third
non-clean round stops the loop: the owner gets the open questions and the Mediums that keep coming back.

## Compliance checklist

| Rule | Result | Screens | Finding |
|---|---|---|---|
| N-CONTRAST | pass (78/78 token pairs) | theme tokens | |
| N-LOC-1 | pass (3,400 keys in en, es-PR, pt-BR) | all | |
| Mojibake | pass | i18n | |
| N-FIGURE | **fail** | t-trends, p-daily-targets, p-advanced | ignia-t-trends-N-FIGURE-2, ignia-p-daily-targets-N-FIGURE-1, ignia-p-advanced-N-FIGURE-1 |
| X-ignia-04 (units, number format) | **fail** | s-budget-day (pt-BR), t-trends | ignia-s-budget-day-X-ignia-04-1, ignia-t-trends-X-ignia-04-2, ignia-t-trends-X-ignia-04-3 |
| X-ignia-03 (natural copy) | **fail** | es-PR/pt-BR rows, Trends, Daily targets | ignia-s-budget-day-X-ignia-03-2, ignia-t-trends-X-ignia-03-1, ignia-p-daily-targets-X-ignia-03-1, ignia-walk-es-pr-on-track-X-ignia-03-1 |
| M-LEN-2 | **fail** | t-trends 2.48 (tiles ≈3.3), t-train 2.12 | ignia-t-trends-M-LEN-2-1, ignia-t-train-M-LEN-2-1 |
| P-MOB-A39 | **fail** | s-measure at AX5 | ignia-s-measure-P-MOB-A39-1 |
| A-3.2.4 | **fail** | p-tour | ignia-p-tour-A-3.2.4-1 |
| N-NAME, N-KEY, A-* audit | not tested | | no accessibility audit or screen reader this round |

## Criteria

| # | Criterion | Weight | A | B | Held back by |
|---|---|---|---|---|---|
| C1 | System status | 8 | 10 | 6 (cap) | N-FIGURE ×3, t-settings-U-OTHER-2, p-whats-new-U-OTHER-1 |
| C2 | Plain words & copy | 8 | 7 | 6 | X-ignia-03 ×3, X-ignia-04 ×3, today-glossary W-TERM, p-advanced W-TERM, p-tour A-3.2.4 |
| C3 | Control & undo | 8 | 10 | 10 | |
| C4 | Platform consistency | 8 | 9 | 10 | s-entry-edit-U-OTHER-1 |
| C5 | Recognition & IA | 10 | 10 | 7 | M-LEN-2 ×2, t-body M-LEN-1 |
| C6 | Efficiency | 8 | 10 | 10 | (walkers: walk-signup U-EFF-1, walk-weigh-in U-EFF-1, not in the reviewers' scores) |
| C7 | Hierarchy | 7 | 8.5 | 10 | s-yesterday U-HIER-3, today U-HIER-2, food-detail U-HIER-2, add-search U-HIER-2 |
| C8 | Errors & dialogs | 8 | 10 | 6 | s-measure P-MOB-A39, P-MOB-A34 |
| C9 | Empty/loading/first run | 6 | 9 | 10 | f-02-P-MOB-A43-1 |
| C10 | Keyboard & focus | 8 | — | 10 (not tested) | |
| C11 | Names & announcements | 8 | — | 10 (not tested) | |
| C12 | Contrast, scaling, targets | 13 | 7 | 8 | t-today P-IOS-01 (AX5), s-add M-TRUNC-1 (Android), t-train P-IOS-01 (AX5), t-trends P-MOB-A14 |

## Findings (High → Low)

Evidence for each is in `findings.jsonl` (tile + box, `file:line`) and, for High/Medium, a crop in `evidence/<id>.png`.

| ID | Rule | Sev | Combo | Summary | Safe |
|---|---|---|---|---|---|
| ignia-p-advanced-N-FIGURE-1 | N-FIGURE | High | en-dark | Advanced › Daily calorie minimum says "Today’s target: 2,331 kcal" while today runs on the plan’s 2,050–2,300 kcal range. |  |
| ignia-p-daily-targets-N-FIGURE-1 | N-FIGURE | High | en-dark | Daily targets page shows "Calories 2,331 kcal", "Protein 145 g" and "eating at your target should slow that to about 0.8 lb a week" with no word of t… |  |
| ignia-s-measure-P-MOB-A39-1 | P-MOB-A39 | High | en-dark-ax5 | At AX5 the pinned header (title, date pill, Today, arrows, "How to measure", "+ Hip, bicep") fills the whole sheet above the keyboard: the focused fi… |  |
| ignia-t-trends-N-FIGURE-2 | N-FIGURE | High | en-dark | Under the 2,050–2,300 kcal plan the budget still caps a day at maintenance: "Then on Sun up to 2,731 kcal" and "No single day goes above your 2,731 k… |  |
| ignia-p-advanced-W-TERM-1 | W-TERM | Medium | en-dark | "Daily protein minimum — Off. Turn it on to keep your protein target at 130 g or more" uses the same term as the plan’s "150 g minimum" that Settings… |  |
| ignia-p-daily-targets-X-ignia-03-1 | X-ignia-03 | Medium | es-PR-light | "Estas metas son estimados" — gender agreement: metas is feminine. | yes |
| ignia-p-tour-A-3.2.4-1 | A-3.2.4 | Medium | en-dark | The tour says Settings is "behind your picture in the top-right corner" ("Your picture, top right", person-circle icon), but every tab shows a gear t… | yes |
| ignia-s-add-M-TRUNC-1-1 | M-TRUNC-1 | Medium | android-en-light | On Android the first Quick add chip truncates its figures to '610 kcal · 55 g prote…' on the primary 'log a saved meal' path; on iOS AX5 the same chi… |  |
| ignia-s-budget-day-X-ignia-03-2 | X-ignia-03 | Medium | es-PR-light | es-PR and pt-BR entry rows drop the preposition for protein only: '30 g proteína · 38 g de carbohidratos · 8 g de grasa' (pt-BR '30 g proteína · 38 g… | yes |
| ignia-s-budget-day-X-ignia-04-1 | X-ignia-04 | Medium | pt-BR-dark | pt-BR shows body weight with an English decimal point ('Peso 179.8 lb', History rows '178.5 lb') while the same screen formats kcal the pt-BR way ('2… |  |
| ignia-s-measure-P-MOB-A34-1 | P-MOB-A34 | Medium | en-dark | With the keyboard up, the first row’s labels ("Waist", "Neck") are scrolled under the pinned header: the focused field shows only "Last 33.3 in" and … |  |
| ignia-s-today-glossary-W-TERM-1 | W-TERM | Medium | en-dark | 'Protein target' is defined as the weight-based number ('It tracks your body weight rather than your calories'), which is Settings' 145 g, but while … | yes |
| ignia-t-today-01-P-IOS-01-1 | P-IOS-01 | Medium | en-dark-ax5 | At AX5 the hero ring does not grow but the caption 'g protein to target' sits lower and runs across the inner protein ring's stroke at both ends, so … |  |
| ignia-t-train-M-LEN-2-1 | M-LEN-2 | Medium | en-dark | Partly fixed: History now shows 3 + "Show all (5)", but Train still measures 2.12 screens (tiles agree: ≈2.1); the content itself ends ≈1.9 screens a… |  |
| ignia-t-train-P-IOS-01-1 | P-IOS-01 | Medium | en-dark-ax5 | At AX5 the stat pills on Train clip their text at the rounded ends: "Heaviest set" loses its H, "235 lb × 8" its 2, "Volume" its V. |  |
| ignia-t-trends-M-LEN-2-1 | M-LEN-2 | Medium | en-dark | Not fixed. Hiding the Fasting card did not shorten Trends: aligning the en-dark frames (01→05 shift ≈585+587+585+275 pt) gives ≈3.3 screens of 874 pt… |  |
| ignia-t-trends-X-ignia-03-1 | X-ignia-03 | Medium | es-PR-light | The protein card sentence is a word-for-word carry-over that does not parse: es-PR "En tu mínimo de proteína o más 15 de los 20 días… en la meta 2"; … | yes |
| ignia-t-trends-X-ignia-04-2 | X-ignia-04 | Medium | en-dark | Partly fixed: the chart labels now read "Range 2,050–2,300 kcal" and "Guide 2,200 kcal", but the Maintenance history y-axis still prints bare 1,500–3… | yes |
| ignia-t-trends-X-ignia-04-3 | X-ignia-04 | Medium | pt-BR-dark | In pt-BR the large numerals keep English separators beside correctly formatted text: Trends hero "2,731 kcal" (vs "2.607–2.855 kcal" under it), Body … |  |
| ignia-walk-es-pr-on-track-X-ignia-03-1 | X-ignia-03 | Medium | es-PR-light | es-PR answer sentence "La meta propia de tu plan en casa es 165 g, con un mínimo de 150 g." is a word-for-word calque ("meta propia", "plan en casa")… | yes |
| ignia-walk-quickadd-U-WALK-2-1 | U-WALK-2 | Medium | android-en-light | On Android the Add sheet opens with the keyboard up, and the keyboard covers the Quick add list after the 3rd chip: the 4th saved meal ("Greek yogurt… |  |
| ignia-walk-signup-first-meal-U-EFF-1-1 | U-EFF-1 | Medium | en-dark-onb | Sign up → first meal logged takes 20 taps/typed fields on the email path (5 sign-up, 15 onboarding incl. the log) against a budget of 10; even the sh… |  |
| ignia-walk-signup-first-meal-U-WALK-4-1 | U-WALK-4 | Medium | en-dark-onb | Right after the first meal is logged, Trends says "Log food on 3 days 0 of 3" and its chart says "No meals logged" while Today says "1 of 14 logged d… |  |
| ignia-walk-weekly-reader-U-WALK-3-1 | U-WALK-3 | Medium | en-dark | Asked "am I on track this week?", Trends' answer card speaks about a different window ("Since Nov 14, calories are averaging 2,080 kcal…"); this week… |  |
| ignia-walk-weigh-in-U-EFF-1-1 | U-EFF-1 | Medium | en-dark | Morning weigh-in takes 4 steps (Body tab, "Update today's weight", type, Save) against a budget of 3: Today, where the app opens, has no weigh-in con… |  |
| ignia-f-02-P-MOB-A43-1 | P-MOB-A43 | Low | en-dark-first | Email sign-up requires a first name ('Please enter your first name.' blocks submit), yet no target needs a name. The name row also pushes the Sign up… |  |
| ignia-f-12-U-HIER-2-1 | U-HIER-2 | Low | en-dark-onb | The weight step drops the 'STEP 2 OF 6' eyebrow that steps 1 and 3–6 carry, and its title starts higher, so the heading moves between steps. Its Cont… | yes |
| ignia-f-17-W-STYLE-1 | W-STYLE | Low | en-dark-onb | The plan card writes '120g' with no space, while Today, a moment later, writes '120 g protein' (and '1,720 kcal' carries its space on the same card). | yes |
| ignia-f-18-P-MOB-A28-1 | P-MOB-A28 | Low | en-dark-onb | Step 6 of 6 has no Back, while steps 2–5 do. Someone who wants to change the plan they just saw on step 5 has no way back to it. | yes |
| ignia-f-18-U-HIER-1-1 | U-IA-3 | Low | en-dark-onb | Step 6, 'Log what you last ate', offers four ways forward: three outlined rows ('Search a food', 'Snap a photo of the plate', 'Write it in'), each wi… |  |
| ignia-f-21-U-HIER-3-1 | U-HIER-3 | Low | en-dark-onb | The first log says '1,598 left' three times on one screen: in the hero ('1,598 kcal left'), in the 'Logged — 1,598 kcal left today.' card, and in the… |  |
| ignia-f-44-U-OTHER-1 (dup of ignia-walk-signup-first-meal-U-WALK-4-1) | U-OTHER | Low | en-dark-onb | Right after the first meal is logged, Trends' maintenance chart shades the whole week 'No meals logged'. The chart leaves today out (a partial day) a… | yes |
| ignia-p-whats-new-U-OTHER-1 | U-OTHER | Low | en-dark | What’s new offers "Turn on Protein first" while Protein first is already on (locked by the plan). Proposed rule (as round 1): a control’s offer match… |  |
| ignia-s-add-search-U-HIER-2-1 | U-HIER-2 | Low | en-dark | Search results start about 10 px under the 'Write it in' / 'More ways' buttons with no gap or header, so the first result crowds the button row. | yes |
| ignia-s-body-glossary-P-MOB-A59-1 | P-MOB-A59 | Low | en-dark | Body glossary writes numbers as words ("your last four weeks", "about three months", "four weeks ahead") while Body and Trends say "last 4 weeks". | yes |
| ignia-s-entry-edit-U-OTHER-1 | U-OTHER | Low | en-dark | The same date stepper is drawn two ways: rounded-square outlined arrows in Edit entry, circular arrows in the weigh-in sheet. Proposed rule: one cont… |  |
| ignia-s-food-detail-U-HIER-2-1 | U-HIER-2 | Low | en-dark | 'Meal' and 'Time' share one row, with the time pill beside the 'Meal' label and the meal chips on the row below, so the time pill reads as Meal's val… |  |
| ignia-s-quickadd-manage-W-STYLE-1 | W-STYLE | Low | en-dark | In Quick add edit mode the header action 'Done' is primary-text white while 'Edit' (same slot, and Recent's 'Edit' below it) is accent teal; one head… | yes |
| ignia-s-yesterday-U-HIER-3-1 | U-HIER-3 | Low | en-dark | A past day inside the plan range states the range twice in one column: 'range 2,050–2,300 kcal' and then 'In the 2,050–2,300 kcal range' (four lines … | yes |
| ignia-t-body-M-LEN-2-1 | M-LEN-1 | Low | en-dark | Partly fixed: weigh-ins now 5 + "Show all (28)", Body is 1.96 screens (tiles agree) — under 2.0, still over the 1.5 of M-LEN-1. Past 1.5: the weigh-i… |  |
| ignia-t-body-W-STYLE-1 | W-STYLE | Low | pt-BR-dark | pt-BR pace line ends "por volta de 18 de jan.." — the month abbreviation’s dot plus the sentence’s. |  |
| ignia-t-settings-U-OTHER-2 | U-OTHER | Low | en-dark | The Daily targets row leads with the usual "2,331 kcal · 145 g protein" in large text; the targets in force are its third line in small grey. Propose… |  |
| ignia-t-today-01-P-MOB-A10-1 | P-MOB-A10 | Low | es-PR-light | The hero's centre caption is 14 pt with minimumFontScale 0.7, so the longer es-PR/pt-BR strings ('g de proteína para la meta', 'g de proteína para a … |  |
| ignia-t-today-01-U-HIER-2-1 | U-HIER-2 | Low | android-en-light | On the OnePlus 8T at default font size the hero caption 'g protein to target' is wider than the ring's clear area and its first letters sit on the gr… |  |
| ignia-t-trends-M-TRUNC-1-1 | M-TRUNC-2 | Low | en-dark-se | On iPhone SE (375 pt) the weekly budget's bar for today is labelled 'TOD…': the column is too narrow for 'TODAY' at numberOfLines 1. The partial day … | yes |
| ignia-t-trends-P-MOB-A14-1 | P-MOB-A14 | Low | en-dark-ax5 | At AX5 the content people read most grows least: the "Where you stand" answer stays near default size while "Ask the Coach about this" and "More abou… |  |
| ignia-t-trends-U-HIER-2-1 | U-HIER-2 | Low | en-dark-se | At 375 pt the weekly budget's 'Used this week' row wraps on both sides: the label becomes 'Used this / week' and the figure becomes '11,892 of / 15,4… | yes |
| ignia-t-trends-W-STYLE-2 | W-STYLE | Low | es-PR-light | es-PR sleep axis "10h"/"0h" while es-PR durations and en use "10 h". | yes |
| ignia-walk-weekly-reader-U-WALK-3-2 | U-OTHER | Low | en-dark | "Week" means three spans: Trends' budget runs Monday–Sunday ("This week · Dec 7–13"), History's calendar rows run Sunday–Saturday, and the 7-day aver… |  |
| ignia-f-onboarding-P-MOB-A44-1 | P-MOB-A44 | Advisory | en-dark-onb | Onboarding length, launch to first logged item: 9 screens (welcome, sign-up, goal, weight, about you, activity, plan, first log, Add sheet). About 10… |  |

## Owner questions

1. **Sign-up keyboard (iPhone SE hand test)** (`ignia-f-04-P-MOB-A39-1`, juror: owner-check). In sign-up, type an
   email and press Next on the keyboard: is Password visible above the keyboard? Visible → drop. Hidden → High.
   The tap path is covered by `automaticallyAdjustKeyboardInsets` (`sign-in.tsx:301`). Return-key focus with the
   keyboard already up (`sign-in.tsx:479-481`) may not scroll. The captured frame came from a broken Maestro run, so it
   proves nothing either way.
2. **Train's page length** (`ignia-t-train-M-LEN-2-1`): the verifier disputed it because Train is a hub of three
   lists. `ux-project.md` records Train start as a non-list page, so it stands. If Train should count as a list page,
   change that row.

## Measured

Page length (screens at the reference size, iPhone 17 en-dark; the frame-offset method is approximate, ±10 % and worse
across locales): Settings 3.14 (list) · Trends 2.48 (Reviewer B counts ≈3.3 from tiles) · Train 2.12 · Today 2.08
(list) · Body 1.96. iPhone SE, reported only: Settings 4.21 (list) · Trends 3.94 · Today 2.66 (list) · Body 2.34 ·
Train 1.84. Android: Trends 3.91 · Settings 3.51 · Today 2.86 · Body 2.47 · Train 2.37. AX5 could not be measured
(the offset method reads 1.0). Contrast failures: 0 of 78 token pairs. Readability (advisory): en Flesch 85.5,
es-PR Szigriszt 76.2. Locale parity: 3,400 keys × 3 locales, 0 missing.

Walkthroughs (steps vs budget):
- **New user**, sign-up to first meal: done in 20 steps against 10 (the shortest email path is 15, Apple about 13).
  On the first Trends visit the log does not show as counted.
- **Daily logger**:
  - Quick add: 2 of 3 on iOS. On Android the keyboard covers the 4th chip and the ones after it.
  - Search: 3–5 of 5.
  - Barcode: 3 of 4, walked from code because the simulator has no camera.
  - Weigh-in: 4 against 3.
- **Weekly reader**: 1–2 of 2, but the answer covers "since Nov 14", not this week. This week's average against the
  guide is never stated.
- **Lifter**: 6 of 8 for 2 sets.
- **es-PR reader**: every task done within budget. One calque in the on-track answer. No app copy left in English
  (the food names are user data).

## Before / after (round-1 findings, verified on round-2 tiles)

- `ignia-s-budget-day-N-FIGURE-1`: fixed. Verified fixed: Dec 7 now reads '2,008 · range 2,050–2,300 kcal · 42 kcal under the 2,050 floor'; the stray '…
- `ignia-s-budget-day-N-FIGURE-2`: fixed. Verified fixed: protein reads '150 g of 165 g · ✓ 150 g minimum met' (Dec 7) and '155 g of 165 g · 150 g mini…
- `ignia-s-hero-tap-N-FIGURE-1`: fixed. Verified fixed: in protein first the lead now reads 'The big number is the protein still to go today … Calori…
- `ignia-s-history-W-TERM-1`: fixed. Verified fixed: legend on plan-range weeks is '▲ over ceiling ▼ under floor ● in range ○ weigh-in'; same in e…
- `ignia-s-today-glossary-P-MOB-A52-1`: fixed. Verified fixed: 'Calorie range' (floor/ceiling), 'Protein minimum', '7-day guide' entries present; 'On-target…
- `ignia-t-today-01-U-HIER-3-1`: fixed. Verified fixed: the line under the rings reads '35 g to your 150 g minimum'; '50' appears once.
- `ignia-s-quickadd-manage-U-HIER-2-1`: fixed. Verified fixed: the '× removes the shortcut only. Undo brings it back.' helper now has a section gap above it…
- `ignia-s-add-empty-W-STYLE-1`: fixed. Verified fixed: section actions read 'Edit' in title case and accent colour (Quick add and Recent), en/es-PR/…
- `ignia-t-trends-N-FIGURE-1`: fixed. Fixed: the weekly budget is now the plan guide x 7 ("This week · Dec 7–13 · 7 × your plan’s 2,200 kcal guide"…
- `ignia-t-settings-N-FIGURE-1`: fixed. Fixed on the Settings row: "Plan until Feb 10: 2,050–2,300 kcal · 165 g protein, 150 g minimum" (en, es-PR, p…
- `ignia-t-settings-U-OTHER-1`: fixed. Fixed: Protein first shows on and locked, "On while your plan runs, until Feb 10; targets don’t change" (all …
- `ignia-t-trends-W-TERM-1`: fixed. Fixed: "Your home plan’s own target is 165 g, with a 150 g minimum" now leads; the usual 145 g follows.
- `ignia-t-trends-X-ignia-04-1`: fixed. Fixed: "averaging 2,080 kcal, inside your 2,050–2,300 kcal range" (es-PR, pt-BR the same).
- `ignia-t-trends-P-MOB-A62-1`: fixed. Fixed: "No single day goes above your 2,731 kcal maintenance, even with calories left in the week."
- `ignia-t-trends-W-STYLE-1`: fixed. Fixed in English: Trends sleep "7 h 9 min", Train "1 h 6 min" (es-PR axis kept "10h": filed as ignia-t-trends…
- `ignia-s-measure-M-TRUNC-2-1`: fixed. Fixed: "How to measure" and "+ Hip, bicep" are whole, pinned under the date. The pinned header now hides the …
- `ignia-s-coach-U-HIER-2-1`: fixed. Fixed: "Suggested question: edit it, or tap Ask." is left-aligned under its label.
- `ignia-t-trends-OQ-1`: fixed. Default implemented: "At or above your protein minimum on 15 of the 20 days you logged before today, at targe…
- `ignia-t-trends-OQ-2`: fixed. Default implemented: budget = plan guide × 7 (15,400). The per-day cap was not decided and now contradicts th…

Still open from round 1 (partly fixed): `ignia-t-trends-X-ignia-04-2` (the chart labels now carry kcal; the
Maintenance y-axis still has no unit), `ignia-t-trends-M-LEN-2-1`, `ignia-t-train-M-LEN-2-1`, `ignia-t-body-M-LEN-2-1`
(now 1.96 screens, M-LEN-1 Low).

## Not checked

- **Accessibility audit and screen reader**: none ran (no VoiceOver, no TalkBack). C10 and C11 were judged from tiles
  and code only, and N-NAME, N-KEY and A-* are not tested.
- **Capture misses** (the tile shows another screen):
  - s-water shows Train; s-hunger shows Today.
  - s-scan, s-scan-02 and g-scan show only the Add sheet (the simulator has no camera).
  - AX5 s-budget-day shows Trends.
  - g-food-detail-02/-03 repeat the same image.
  - On SE: s-food-detail, s-measure and t-settings-01 show other screens, and the swipe-typing tip covers s-dial.
  - The tour (f-30…f-36) only opens on request, so those frames repeat Today.
  - f-03 (empty submit) repeats f-02.
  - The first run rendered in light theme (it follows the device).
- **Sign-up by typing**: Maestro's typing on iOS 27 leaves the password empty, so the first run's account was made on
  the server (`onboard.yaml`) and the sign-up form was judged from its first four frames.
- **Coverage**:
  - Android was captured in en-light only, on six surfaces; Android back behaviour was not exercised.
  - es-PR and pt-BR were reviewed on the main and fixed screens, not every settings page.
  - No iPad, no landscape.
- **Page length**: not measured at AX5. The figures disagree across locales on Trends (es-PR 1.91, pt-BR 3.11), so
  the reviewers judged length from the tiles.
- **Usage gates**: overridden for ppe at the owner's request ("Override gates").
