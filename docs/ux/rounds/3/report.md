# Ignia UX round 3 (iOS, default scope over the near-full matrix), 2026-12-13

Rubric core 1.0.0 · packs ios 1.0.0, android 1.0.0 (P-MOB-A1…A92) · judge Claude Opus 5.5, all on ppe at the owner's
request (Reviewers A and B, verify) · capture Maestro, Release build of `main` 4ed07512b (round-2 fixes `e0917d88`,
shipped as the 2026-12-12 OTA), iPhone 17 + iPhone SE (3rd gen) simulators iOS 27.2, account reseeded 2026-12-13.

Matrix: en-dark (227 screens), es-PR-light (177), pt-BR-dark (123), en-dark AX5 text (147), iPhone SE (93), sign-up
form (4) + onboarding from a server-made throwaway, deleted afterwards (32). **No Android this round** (the OnePlus
was locked). No walkthrough agents: the reviewers recounted the round-2 walk tasks.

## Results

**Compliance**:
- Pass: contrast (78/78), locale parity (3,423 keys × 3), mojibake.
- **Fail**: M-LEN-2 (Trends), X-ignia-03 (1), P-IOS-01 (1), M-TRUNC-1 (2), P-MOB-A11 (1).
- Not tested: N-NAME, N-KEY, A-* audit.

**Judged score**: 87.9/100 (Reviewer A 87.4, Reviewer B 88.8, weighted as in rounds 1–2, A 7 / B 4.5). Caps: none.

**Findings after verify**: **0 High** · 11 Medium · 13 Low · 1 advisory · 1 owner question · 1 dropped.

**Since round 2**:
- 43 verified fixed. 3 more were implemented but couldn't be seen: the AX5 frames showed other screens, and Android
  wasn't captured.
- 6 still open: first-run steps, iOS Quick add, Trends/Train/Body length, the sign-up keyboard hand test.
- 20 new. Most come from the round-2 fixes or from a closer look at es-PR, pt-BR and AX5.
- 1 metric regression: Trends measures 3.07 against 2.48. The method is noisy; round 2's tiles already showed ≈3.3.

**Gate**: not clean (11 Medium) · non-clean in a row: **3 → the loop stops here** (skill rule: no fourth round). The
owner gets the open questions and the Mediums that keep coming back (below), and decides.

## The Mediums that keep coming back

| Finding | Rounds | What it would take |
|---|---|---|
| `ignia-t-trends-M-LEN-2-1`: Trends ≈3 screens | 1, 2, 3 | a product call: which cards Trends keeps on its first two screens (the weekly answer, Maintenance, Protein, Weekly budget, Sleep, Water, Fasting), the rest behind a link or a second tab |
| `ignia-walk-signup-first-meal-U-EFF-1-1`: sign-up to first meal 13 steps against 10 | 2, 3 | a product call: drop a step (weight or activity → later), or raise the budget to 13 for the email path (Apple ≈10) |
| `ignia-walk-quickadd-U-WALK-2-1`: iOS Add sheet opens with the keyboard over Quick add | 2, 3 | apply the Android fix on iOS (open with the keyboard down when Quick add has entries) |

## Owner questions

1. **Sign-up keyboard, a hand test** (`ignia-f-04-P-MOB-A39-1`, verify: disputed twice). In sign-up, tap Email, type,
   press Next: is Password visible above the keyboard? The captured frames come from a broken Maestro typing run. Code
   reveals the focused field (`useRevealFocusedInput`, round-2 fix). Visible → drop; hidden → High.
2. **Trends' length** and **the first-run budget**: see the table above.

## Criteria

| # | Criterion | Weight | A | B | Held back by |
|---|---|---|---|---|---|
| C1 | System status | 8 | 10 | 9 | r-finish-U-OTHER-1, p-daily-targets-U-OTHER-1 |
| C2 | Plain words & copy | 8 | 8 | 6.5 | t-today-01-W-TERM-1, t-trends-W-UNIT-1, t-train-W-UNIT-1, p-daily-targets-X-ignia-03-2, Lows |
| C3 | Control & undo | 8 | 10 | 10 | |
| C4 | Platform consistency | 8 | 10 | 10 | |
| C5 | Recognition & IA | 10 | 8 | 7 | t-trends-M-LEN-2-1, walk-quickadd-U-WALK-2-1, Train/Body M-LEN-1 |
| C6 | Efficiency | 8 | 8 | 10 | walk-signup-first-meal-U-EFF-1-1 |
| C7 | Hierarchy | 7 | 9 | 9 | s-add-empty-U-HIER-2-1, t-trends-U-HIER-2-2 |
| C8 | Errors & dialogs | 8 | 7 | 10 | f-04 (owner-check; A scored it before verify) |
| C9 | Empty/loading/first run | 6 | 10 | 10 | |
| C10 | Keyboard & focus | 8 | 9.5 | 10 | tiles and code only |
| C11 | Names & announcements | 8 | 10 | 10 | tiles and code only |
| C12 | Contrast, scaling, targets | 13 | 7 | 7 | f-12 M-TRUNC-1, s-add-empty M-TRUNC-1, s-yesterday P-MOB-A11, p-daily-targets P-IOS-01 |

## Findings (open, High → Low)

| ID | Rule | Sev | Since | Combo | Summary | Safe |
|---|---|---|---|---|---|---|
| ignia-f-12-M-TRUNC-1-1 | M-TRUNC-1 | Medium | r3 | en-dark-onb | Weight step's lb/kg toggle is half-hidden behind the pinned Continue bar until a number is typed (fine in f-13). |  |
| ignia-p-daily-targets-P-IOS-01-1 | P-IOS-01 | Medium | r3 | en-dark-ax5 | At AX5 the Weekly pace − / + buttons lose their glyphs: the scaled "−" disappears and only a corner of "+" shows inside the fixed 44-pt circle. | yes |
| ignia-p-daily-targets-X-ignia-03-2 | X-ignia-03 | Medium | r3 | es-PR-light | es-PR "mientras el plan esté corriendo" is a calque of "while the plan runs" (a plan doesn’t "run" in Spanish); same in the glossary’s proteinPlanBod… | yes |
| ignia-s-add-empty-M-TRUNC-1-1 | M-TRUNC-1 | Medium | r3 | es-PR-light | Recent rows truncate food names ('Greek yogurt, berries, gr…', 'Chicken thighs, jasmine r…') because the 'g de proteína' column is wider; also pt-BR … |  |
| ignia-s-yesterday-P-MOB-A11-1 | P-MOB-A11 | Medium | r3 | en-dark-ax5 | At AX5 the day pill 'Yesterday · Sat, Dec 12' overlaps the back button and runs off the right edge; the next-day arrow is pushed off-screen. |  |
| ignia-t-today-01-W-TERM-1 | W-TERM | Medium | r3 | es-PR-light | es-PR uses 'anotar' for log on Today and the glossary ('mejora según anotas', 'días anotados') but 'registrar' elsewhere ('Registro rápido', 'Registr… | yes |
| ignia-t-train-W-UNIT-1 | W-UNIT | Medium | r3 | en-dark-se | Auto-end toast "Workout ended at 1:43 AM — your last set + 5 min (5 min)." gives a bare "(5 min)" that reads as a repeat of "+ 5 min"; it is the save… | yes |
| ignia-t-trends-M-LEN-2-1 | M-LEN-2 | Medium | r1 | en-dark | Not fixed: frame alignment 01→05 (≈1760+1790+1755+630 px of 2576) gives ≈3.3 screens, metrics.json 3.07; Sleep/Water card and an empty bottom inset s… |  |
| ignia-t-trends-W-UNIT-1 | W-UNIT | Medium | r3 | en-dark | On a plan-range day the budget says "Today ends your week: 736 kcal left" without saying left of what: Today shows only "1,464 kcal · range 2,050–2,3… | yes |
| ignia-walk-quickadd-U-WALK-2-1 | U-WALK-2 | Medium | r2 | en-dark-se | Still open on iOS: the keyboard-down fix is Android-only, so the Add sheet opens with the keyboard up and hides Quick add chips (SE: chips 3–4 hidden… |  |
| ignia-walk-signup-first-meal-U-EFF-1-1 | U-EFF-1 | Medium | r2 | en-dark-onb | Partly fixed, still open: email sign-up to first logged food is ~12–13 steps (Create account, email, password, Sign up, goal, weight, Continue, Skip,… |  |
| ignia-p-daily-targets-U-OTHER-1 | U-OTHER | Low | r3 | en-dark | "Weekly pace: Lose 0.8 lb a week" sits directly above "…your plan’s 2,200 kcal should slow that to about 1.1 lb a week" with nothing saying 0.8 is th… | yes |
| ignia-r-finish-U-OTHER-1 | U-OTHER | Low | r3 | en-dark | Finish sheet gives "Held 8 reps on every set for 2 sessions." (an earned increase) as the reason under a default "Start at 170 lb", 5 lb below the 17… |  |
| ignia-r-past-session-W-STYLE-1 | W-STYLE | Low | r3 | en-dark | Past-session sheet tile reads "1 / SETS" (Finish sheet already says "1 SET"); the label ignores the count, and its a11y label is "Sets: 1". | yes |
| ignia-s-add-empty-U-HIER-2-1 | U-HIER-2 | Low | r3 | en-dark | Quick add chips mix two layouts: some wrap macros under the name, others keep them inline, regardless of length (shortest '3 eggs + toast' wraps). |  |
| ignia-s-history-M-TRUNC-2-1 | M-TRUNC-2 | Low | r3 | pt-BR-dark | Calendar month labels truncate to '9 de…' and '1 de d…' in pt-BR. |  |
| ignia-s-weight-W-STYLE-1 | W-STYLE | Low | r3 | es-PR-light | Weight sheet date pill reads 'Dic 13, 2026' (English order, capitalised) while Today reads 'dom, 13 dic'; the picker locale is forced to es-US. |  |
| ignia-s-yesterday-U-OTHER-1 | U-OTHER | Low | r3 | en-dark | The range breaks inside itself ('range 2,050–' / '2,300 kcal'). Proposed rule: a figure range never breaks inside. | yes |
| ignia-t-body-M-LEN-2-1 | M-LEN-1 | Low | r1 | en-dark | Partly: 3 weigh-ins now, but Body is still ≈1.83 screens (metrics 1.82), over M-LEN-1 1.5; past 1.5: weigh-in rows, Show all, Apple Health row. |  |
| ignia-t-body-P-MOB-A59-1 | P-MOB-A59 | Low | r3 | en-dark | Body fat card says "every two weeks is plenty" in words while the glossary fix moved Body to numerals ("4 weeks"). | yes |
| ignia-t-settings-U-OTHER-3 | U-OTHER | Low | r3 | en-dark | The toggle is named by a quoted question, “"Did you log everything today?" check”, but Today asks it as "Did you log everything yesterday?" in the mo… | yes |
| ignia-t-train-M-LEN-2-1 | M-LEN-1 | Low | r1 | en-dark | Partly: Train measures 2.02 screens (tiles: 01→03 shift ≈2,625 px); the content ends ≈1.8 screens and the rest is the tab-bar inset. Borderline; owne… |  |
| ignia-t-trends-P-IOS-01-1 | U-HIER-2 | Low | r3 | en-dark-ax5 | At AX5 the maintenance hero’s "Measured · improves as you log" capsule spills its three lines past the rounded pill (first and last lines sit outside… |  |
| ignia-t-trends-U-HIER-2-2 | U-HIER-2 | Low | r3 | en-dark | Sleep legend "Line: your typical night (the median), 7 h / 9 min" breaks the figure across lines (also SE). | yes |
| ignia-f-onboarding-P-MOB-A44-1 | P-MOB-A44 | Advisory | r3 | en-dark-onb | 9 screens from launch to first log (welcome, sign-up, goal, weight, about you, activity, plan, first log, Add sheet), ~12–13 taps. |  |

## Measured

Page length (screens; frame-offset method, ±10 %):

| Tab | en-dark (reference) | es-PR | pt-BR | SE | Notes |
|---|---|---|---|---|---|
| Trends | 3.07 | 3.00 | 2.91 | 4.25 | |
| Settings | 2.95 | 3.28 | 3.12 | 4.19 | list page |
| Train | 2.02 | 1.86 | 1.93 | 1.72 | content ends ≈1.8 (verify) |
| Today | 1.98 | 2.12 | 2.12 | 2.26 | list page |
| Body | 1.82 | 1.86 | 1.78 | 2.16 | |

AX5 can't be measured this way.

Other checks:
- Contrast: 0 of 78 pairs fail.
- Readability (advisory): en Flesch 85.5, es-PR Szigriszt 76.5.
- Walk tasks, recounted:
  - Sign-up to first meal: 13 steps against a budget of 10 (Apple ≈10).
  - Weigh-in: 3 against 3, through the new Today row (code; the seeded day already had a weigh-in).
  - Weekly reader: 1 step.
  - Quick add on iOS: still under the keyboard.

## Not checked

- **Android**: no capture (the phone was locked). Round 2's Android fixes are unverified: the Quick add chip, the
  hero caption and Add opening with the keyboard down.
- **Screen reader**: none ran, so C10 and C11 were judged from tiles and code only.
- **Capture misses**:
  - The AX5 measurement sheet, Train home and Advanced showed other screens, so `ignia-s-measure-P-MOB-A39-1` and
    `ignia-t-train-P-IOS-01-1` are not verified.
  - The water and sleep sheets, and the AX5 weight, hunger and budget-day sheets.
  - The tour, which opens only on request.
  - f-03 (the empty-submit error).
  - The camera screens.
- **Coverage**:
  - en-light was not captured (no theme change since round 2).
  - es-PR and pt-BR sheets were sampled.
  - The rest and RIR sheets, the exercise library and settings sub-pages past their first frame.
- **Capture incident**: a resumed capture script deleted the first pass of five combos and they were recaptured. The
  account was reseeded after midnight, so every combo is on 2026-12-13 data.
