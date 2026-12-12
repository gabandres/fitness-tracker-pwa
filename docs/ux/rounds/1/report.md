# Ignia UX round 1 (iOS, default + both reviewers), 2026-12-12

Rubric core 1.0.0 · pack ios 1.0.0 (P-MOB-A1…A92) · judge Claude Opus 5.5 (A on ppe, B on sss; verify sss;
juror Fable 5.2) · capture Maestro, Release build on iPhone 17 simulator (iOS 27.2), `tabs` + `sheets` flows,
en-dark + es-PR-light (93 screens each) · commit 688b0f7d6 (captured), fixes on top of it.
**The score trend restarts here**: S16–S25 used Ignia's own 10-point surface rubric; those scores are history, not
comparable.

Scope: the default round's changed screens (Today hero, History calendar + day: `a264eaa11` floor/ceiling, protein
minimum, 7-day guide) plus a first baseline of Trends, Body, Train tab and Settings, split across two reviewers at the
owner's request ("both PPE and SSS"). The capture account carried a plan window (2,050–2,300 kcal, protein 165 /
minimum 150, guide 2,200) written by `scripts/ux-capture-plan.mts`.

## Results

**Compliance**: 4 High failures (all `N-FIGURE`), 2 Medium `X-ignia-04`; everything machine-checked passed.
**Judged score**: 90.4/100 (Reviewer A 91.5 over 10 criteria, C10/C11 unscored; Reviewer B 88.6), weighted by
surface (A 7, B 4.5). Caps applied: C1 at 6 (open `N-FIGURE`) for both reviewers.
**Findings after verify**: 4 High · 7 Medium · 10 Low · 2 owner questions · 2 dropped.
**Since round 0**: first round on this rubric: all new.
**Gate**: not clean (High open at capture time) · clean in a row 0 · non-clean in a row 1 → all findings fixed the
same day (owner: "take all findings"); round 2 verifies them on a new capture.

## Compliance checklist

| Rule | Result | Screens | Finding |
|---|---|---|---|
| N-CONTRAST | pass (78/78 token pairs) | theme tokens | |
| N-LOC-1 | pass (3,379 keys in en, es-PR, pt-BR) | all | |
| N-LOC-2 | pass (es-PR read on changed screens) | Today, History | |
| N-FIGURE | **fail** | s-budget-day, t-trends, t-settings | ignia-s-budget-day-N-FIGURE-1, -2; ignia-t-trends-N-FIGURE-1; ignia-t-settings-N-FIGURE-1 |
| X-ignia-04 (units) | **fail** | t-trends | ignia-t-trends-X-ignia-04-1, -2 |
| M-LEN-2 | **fail** | t-trends 2.49, t-train 2.31 | ignia-t-trends-M-LEN-2-1, ignia-t-train-M-LEN-2-1 |
| N-NAME, N-KEY, A-* audit | not tested | | no accessibility audit this round |
| Mojibake | pass (one grep hit is valid pt-BR "SESSÃO") | i18n | |

## Criteria

| # | Criterion | Weight | A | B | Held back by |
|---|---|---|---|---|---|
| C1 | System status | 8 | 5 | 5.5 | N-FIGURE findings (cap 6) |
| C2 | Plain words & copy | 8 | 7 | 6.5 | hero-tap W-TERM, history W-TERM, glossary A52, X-ignia-04 ×2 |
| C3 | Control & undo | 8 | 10 | 10 | |
| C4 | Platform consistency | 8 | 10 | 10 | |
| C5 | Recognition & IA | 10 | 10 | 7 | M-LEN-2 ×2 |
| C6 | Efficiency | 8 | 10 | 10 | |
| C7 | Hierarchy | 7 | 9 | 9 | U-HIER-3, U-HIER-2 ×2 |
| C8 | Errors & dialogs | 8 | 10 | 10 | |
| C9 | Empty/loading/first run | 6 | 10 | 10 | |
| C10 | Keyboard & focus | 8 | — | 10 (not tested) | |
| C11 | Names & announcements | 8 | — | 10 (not tested) | |
| C12 | Contrast, scaling, targets | 13 | 10 | 9 | s-measure M-TRUNC-2 |

## Findings (High → Low), all fixed in this session

| ID | Rule | Sev | Summary | Fix made |
|---|---|---|---|---|
| ignia-s-budget-day-N-FIGURE-1 | N-FIGURE | High | Past plan day: "of 2,334 kcal" beside "42 kcal under the 2,050 floor" | A range day's reference is "range 2,050–2,300 kcal" (`history/[date].tsx`) |
| ignia-s-budget-day-N-FIGURE-2 | N-FIGURE | High | Protein "150 g of 145 g · Target met" while the plan says 165 / min 150 | The day uses the window's protein target; reads "of 165 g · 150 g minimum met" |
| ignia-t-trends-N-FIGURE-1 | N-FIGURE | High | Weekly budget 7 × 2,331 under a 2,050–2,300 plan | Budget = plan guide × 7 (ceiling × 7 without a guide), labelled "Guide … kcal" |
| ignia-t-settings-N-FIGURE-1 | N-FIGURE | High | Daily targets 2,331 / 145 g, no word of the plan | Row adds "Plan until Feb 10: 2,050–2,300 kcal · 165 g protein, 150 g minimum" |
| ignia-s-hero-tap-N-FIGURE-1 | W-TERM (verify) | Medium | "Numbers explained" lead described calories left; hero shows protein to go | Lead picked by hero mode (`heroLeadProtein`) |
| ignia-s-history-W-TERM-1 | W-TERM | Medium | One glyph meant "under target" and "under floor"; range words absent from legend | Range days get their own legend row: under floor / over ceiling / in range |
| ignia-s-today-glossary-P-MOB-A52-1 | P-MOB-A52 | Medium | Glossary lacked range, minimum, 7-day guide | New entries when protein first is on; run and budget entries say how plan days count |
| ignia-t-trends-X-ignia-04-1 | X-ignia-04 | Medium | "averaging 2,080, inside your 2,050–2,300 range" without kcal | kcal on every figure (en, es-PR, pt-BR) |
| ignia-t-trends-X-ignia-04-2 | X-ignia-04 | Medium | "Target 2,331", "Range 2,050–2,300" bare | "Target 2,331 kcal", "Range … kcal" |
| ignia-t-trends-M-LEN-2-1 | M-LEN-2 | Medium | Trends 2.49 screens; empty Fasting card for a feature never used | Fasting card hidden until a fast exists or one is running |
| ignia-t-train-M-LEN-2-1 | M-LEN-2 | Medium | Train 2.31 screens: 5+ history cards | History shows 3, then "Show all" |
| ignia-t-body-M-LEN-2-1 | M-LEN-1 (juror) | Low | Body ~2.2 screens, 8 weigh-in rows under the chart | 5 rows, then "Show all" |
| ignia-t-today-01-U-HIER-3-1 | U-HIER-3 | Low | "50 g to target" twice in the hero | Line reads "35 g to your 150 g minimum" |
| ignia-t-settings-U-OTHER-1 | U-OTHER | Low | Protein first switch Off while the plan has it on | On and disabled, "On while your plan runs, until …" |
| ignia-t-trends-W-TERM-1 | U-OTHER (verify) | Low | Usual 145 g named before the plan's 165 g in force | Plan target (with minimum) leads the sentence |
| ignia-t-trends-P-MOB-A62-1 | P-MOB-A62 | Low | "the rest of the week's room is not for one day" | "No single day goes above your … maintenance, even with calories left in the week." |
| ignia-t-trends-W-STYLE-1 | W-STYLE | Low | "7h 9m" vs Train's "1 h 6 min" | English durations "7 h 9 min" everywhere |
| ignia-s-quickadd-manage-U-HIER-2-1 | U-HIER-2 | Low | Helper hugged the last chip | `space.md` above it |
| ignia-s-add-empty-W-STYLE-1 | W-STYLE | Low | "EDIT"/"DONE" in label caps | "Edit"/"Done" in the header action colour |
| ignia-s-measure-M-TRUNC-2-1 | M-TRUNC-2 | Low | Links row cut under the header when a field is revealed | Links row pinned in the header, outside the scroll |
| ignia-s-coach-U-HIER-2-1 | U-HIER-2 | Low | Helper centred under a left label | Left-aligned |

Also: the on-target run now counts a plan-range day against its ceiling (core `targetStreak(…, ceilingOn)`), so the
run, History's marks and the glossary agree.

Dropped: ignia-s-budget-day-X-ignia-03-1 ("piso", juror: idiomatic), ignia-s-trends-glossary-W-TERM-1 (duplicate of
the glossary A52 and legend findings).

## Owner questions (defaults taken; overrule any)

1. Trends' protein card on a plan with a minimum: **counts days at the minimum**, as History does ("At or above your
   protein minimum on N of the M days you logged, at target on K"). The minimum line is not drawn on the chart.
   (ignia-t-trends-OQ-1)
2. Weekly budget under a plan: **guide × 7** (15,400), ceiling × 7 when the plan has no guide. (ignia-t-trends-OQ-2)
3. Calibration: no agreed anchor scores exist. Reviewer proposals (C1–C12): t-today-01 A 7,8,9,9,9,9,8,9,9,8.5,8.5,9 /
   B 9,9,10,9,9,9,8,10,9,9,9,9; t-trends-01 A 9,8,9.5,9,9,9,8,9.5,9,8.5,8.5,9 / B 6,7,10,9,8,9,7,10,9,9,9,9;
   t-train-01 (for r-session-01) A 9.5,9,9.5,9,9,9.5,9,9.5,9,8.5,8.5,9 / B 9,9,10,9,9,9,9,10,9,9,9,9;
   t-settings-01 (for p-daily-targets) A 7,9,9.5,9,9,9.5,9.5,9.5,9.5,8.5,8.5,9 / B 6,9,10,9,9,9,9,10,10,9,9,9.
   The reviewers disagree most on C1 for Trends and Settings (both held the plan/target mismatch there).

## Measured

Page length (screens at 402 × 874 pt, from frame-to-frame scroll offsets, ±10 %, stand-in for scroll metrics):
t-settings 3.13–3.22 (list) · t-trends 2.01–2.49 · t-train 2.31 · t-body 2.18–2.20 · t-today 2.05–2.17 (list).
Audits: none ran. Contrast failures: 0/78. Truncations: 1 (s-measure). Readability (advisory, builtin engine): en Flesch
85.9 (29 sentences over 20 words), es-PR Szigriszt-Pazos 75.9 (39). Walkthroughs: none (default round).

## Before / after

No earlier round on this rubric. The fixes above are code; round 2 captures them.

## Not checked

- No accessibility audit (Xcode Accessibility Inspector), no VoiceOver: C10, C11 and N-NAME / N-KEY untested.
- No AX5 text size, no iPhone SE, no pt-BR captures, no Android (full rounds only), no en-light, es-PR beyond the
  changed screens and first frames.
- Capture misses: s-history-day (repeats Today: its day tap is a no-op), s-dial (keyboard, no dial), s-food-detail(-02)
  (still the search list), s-relog (Today). Train session screens (`r-*`), settings pages (`p-*`), first run and
  vacation states were not captured this round.
- The fixes were verified by unit tests and typecheck only, not by a new capture.
- The Sleep card's "No pattern to show" sentence (named in the Trends length finding) was kept: it is the card's result,
  not filler.
