# Round diff

Judged score not compared: no score in one of the rounds

| State | Count |
|---|---|
| new | 20 |
| open | 2 |
| fixed | 0 |
| regressed | 5 |
| closed | 63 |
| metric regressions | 1 |

## Regressed

- `ignia-t-body-M-LEN-2-1` Low: Partly: 3 weigh-ins now, but Body is still ≈1.83 screens (metrics 1.82), over M-LEN-1 1.5; past 1.5: weigh-in rows, Show all, Apple Health row.
- `ignia-t-train-M-LEN-2-1` Low: Partly: Train measures 2.02 screens (tiles: 01→03 shift ≈2,625 px); the content ends ≈1.8 screens and the rest is the tab-bar inset. Borderline; owner still to record Train as a list page or not.
- `ignia-t-trends-M-LEN-2-1` Medium: Not fixed: frame alignment 01→05 (≈1760+1790+1755+630 px of 2576) gives ≈3.3 screens, metrics.json 3.07; Sleep/Water card and an empty bottom inset still sit past the 2nd screen.
- `ignia-walk-quickadd-U-WALK-2-1` Medium: Still open on iOS: the keyboard-down fix is Android-only, so the Add sheet opens with the keyboard up and hides Quick add chips (SE: chips 3–4 hidden; AX5: only chip 1 visible). Android not re-captured.
- `ignia-walk-signup-first-meal-U-EFF-1-1` Medium: Partly fixed, still open: email sign-up to first logged food is ~12–13 steps (Create account, email, password, Sign up, goal, weight, Continue, Skip, activity, Start tracking, search, pick) vs budget 10; was 20. Apple path ~12.

## New

- `ignia-f-12-M-TRUNC-1-1` Medium: Weight step's lb/kg toggle is half-hidden behind the pinned Continue bar until a number is typed (fine in f-13).
- `ignia-p-daily-targets-P-IOS-01-1` Medium: At AX5 the Weekly pace − / + buttons lose their glyphs: the scaled "−" disappears and only a corner of "+" shows inside the fixed 44-pt circle.
- `ignia-p-daily-targets-U-OTHER-1` Low: "Weekly pace: Lose 0.8 lb a week" sits directly above "…your plan’s 2,200 kcal should slow that to about 1.1 lb a week" with nothing saying 0.8 is the usual target’s pace that applies after Feb 11 (same proposal as ignia-t-settings-U-OTHER-2: the figure in force first).
- `ignia-p-daily-targets-X-ignia-03-2` Medium: es-PR "mientras el plan esté corriendo" is a calque of "while the plan runs" (a plan doesn’t "run" in Spanish); same in the glossary’s proteinPlanBody.
- `ignia-p-tour-X-ignia-03-1` Medium: es-PR tour maintenance line "Si comes más o menos eso, tu peso se mantiene" reads as "if you eat more or less than that"; the English means "about that much".
- `ignia-r-finish-U-OTHER-1` Low: Finish sheet gives "Held 8 reps on every set for 2 sessions." (an earned increase) as the reason under a default "Start at 170 lb", 5 lb below the 175 lb lifted today and last time; the session card said "1 so far" and the template preview offered 175. Proposed rule: a recommendation’s stated reason supports its default.
- `ignia-r-past-session-W-STYLE-1` Low: Past-session sheet tile reads "1 / SETS" (Finish sheet already says "1 SET"); the label ignores the count, and its a11y label is "Sets: 1".
- `ignia-s-add-empty-M-TRUNC-1-1` Medium: Recent rows truncate food names ('Greek yogurt, berries, gr…', 'Chicken thighs, jasmine r…') because the 'g de proteína' column is wider; also pt-BR and SE.
- `ignia-s-add-empty-U-HIER-2-1` Low: Quick add chips mix two layouts: some wrap macros under the name, others keep them inline, regardless of length (shortest '3 eggs + toast' wraps).
- `ignia-s-history-M-TRUNC-2-1` Low: Calendar month labels truncate to '9 de…' and '1 de d…' in pt-BR.
- `ignia-s-weight-W-STYLE-1` Low: Weight sheet date pill reads 'Dic 13, 2026' (English order, capitalised) while Today reads 'dom, 13 dic'; the picker locale is forced to es-US.
- `ignia-s-yesterday-P-MOB-A11-1` Medium: At AX5 the day pill 'Yesterday · Sat, Dec 12' overlaps the back button and runs off the right edge; the next-day arrow is pushed off-screen.
- `ignia-s-yesterday-U-OTHER-1` Low: The range breaks inside itself ('range 2,050–' / '2,300 kcal'). Proposed rule: a figure range never breaks inside.
- `ignia-t-body-P-MOB-A59-1` Low: Body fat card says "every two weeks is plenty" in words while the glossary fix moved Body to numerals ("4 weeks").
- `ignia-t-settings-U-OTHER-3` Low: The toggle is named by a quoted question, “"Did you log everything today?" check”, but Today asks it as "Did you log everything yesterday?" in the morning, so the quote matches nothing on screen then. Proposed rule: a setting is named by its feature, not by one wording of its prompt.
- `ignia-t-today-01-W-TERM-1` Medium: es-PR uses 'anotar' for log on Today and the glossary ('mejora según anotas', 'días anotados') but 'registrar' elsewhere ('Registro rápido', 'Registrar otra vez'); pt-BR is consistent.
- `ignia-t-train-W-UNIT-1` Medium: Auto-end toast "Workout ended at 1:43 AM — your last set + 5 min (5 min)." gives a bare "(5 min)" that reads as a repeat of "+ 5 min"; it is the saved duration but nothing says so.
- `ignia-t-trends-P-IOS-01-1` Low: At AX5 the maintenance hero’s "Measured · improves as you log" capsule spills its three lines past the rounded pill (first and last lines sit outside it) and "maintenance" crowds the 2,731 below; the Train pills got the square-from-AX1 fix, this one did not.
- `ignia-t-trends-U-HIER-2-2` Low: Sleep legend "Line: your typical night (the median), 7 h / 9 min" breaks the figure across lines (also SE).
- `ignia-t-trends-W-UNIT-1` Medium: On a plan-range day the budget says "Today ends your week: 736 kcal left" without saying left of what: Today shows only "1,464 kcal · range 2,050–2,300" (no "left"), and 736 is the gap to the 2,200 guide, not to the floor (586) or ceiling (836).

## Open

- `ignia-f-04-P-MOB-A39-1` High: Partly fixed, still open: focused Email field's lower third sits under the keyboard and the Password field stays fully hidden (the flow's tap left focus on Email); Next-key traversal claimed by e0917d883 is not visible on tiles.
- `ignia-f-onboarding-P-MOB-A44-1` Advisory: 9 screens from launch to first log (welcome, sign-up, goal, weight, about you, activity, plan, first log, Add sheet), ~12–13 taps.

## Metric regressions

- `ignia-t-trends-M-LEN-GROW-1` Low: t-trends grew from 2.48 to 3.07 screens
