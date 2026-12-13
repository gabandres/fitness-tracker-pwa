# Ignia UX round 4 (iOS, full sign-off matrix), 2026-12-13

Rubric core 1.0.0 · packs ios 1.0.0, android 1.0.0 (P-MOB-A1…A92) · judge Claude Opus 5.5 on ppe (Reviewers A and B,
a supplementary first-run pass by A, verify) · capture Maestro, Release build of `main` (round-3 fixes `2e23bd55`,
shipped as the 2026-12-13 OTA), iPhone 17 + iPhone SE (3rd gen) simulators iOS 27.2, account reseeded 2026-12-13.

Matrix: en-dark (227 screens), en-light (93), es-PR-light (177), pt-BR-dark (123), en-dark AX5 text incl. Train (177),
iPhone SE (93), sign-up form incl. the Next-key frames f-04a/f-04b (38), onboarding from a server-made throwaway signed
in through the Email field's Next key, deleted afterwards (32). **No Android** (the OnePlus stayed locked).

The owner answered round 3's stop with "do all": both product calls taken (Trends' Sleep, water and fasting collapse
into one section; the email sign-up path is budgeted at 13, `ux-project.md`), all 27 open findings fixed and shipped,
and this round run as the sign-off round.

## Results

**Compliance**:
- Pass: contrast (78/78), locale parity (3,445 keys × 3), mojibake (one regex hit is the word "SESSÃO").
- **Fail**: N-FIGURE (Trends, new account), M-LEN-2 (Trends), P-MOB-A11 (2), M-TRUNC-1 (1), P-IOS-01 (1), W-TERM (1),
  X-ignia-03 (1), W-UNIT (1).
- Not tested: N-NAME, N-KEY, A-* audit.

**Judged score**: 89.3/100 after the cap (Reviewer A 89.8, Reviewer B 88.4; uncapped 93.0 / 90.8 = 92.1; weighted A 7 /
B 4.5 as in rounds 1–3). Cap: the open `N-FIGURE` caps C1 at 6. Trend: 90.4 → 87.7 → 87.9 → **89.3** (92.1 without the cap).

**Findings after verify**: **1 High** · 9 Medium (1 disputed) · 8 Low · 0 dropped.

**Since round 3**: 26 verified fixed, among them every one of round 3's Mediums except Trends' length, the High
sign-up keyboard (Email fully visible, Next focuses Password: the onboarding capture signed in that way), the iOS Add
sheet opening keyboard-down, the AX5 steppers, day header and measurement sheet. Trends, Train and Body are shorter
but still over their lines (diff.md lists them as "regressed" only because round 3's file marked them fixed). 15 new.

**Gate**: not clean (1 High, 9 Medium) · non-clean in a row: 4. The loop does not continue on its own: the owner
decides whether to fix this round's findings and run round 5.

## What is left that matters

| Finding | What it would take |
|---|---|
| `ignia-t-trends-N-FIGURE-1` (High): a new user's Maintenance history draws the formula line for the 6 days before the account existed, at a different value from the hero | start the series at the first day (`tdeeSeries` / the "All" range minimum of 7 days); verify confirmed it reaches every new user, not just the server-made account |
| `ignia-t-trends-M-LEN-2-1`: Trends ≈2.7 screens (was ≈3.3) | the Protein chart and the Weekly budget card sit past 2.0: move Maintenance history behind "How this number is worked out" and Weight trend to Body (it already links there), or accept Trends as a list page |
| `ignia-r-session-01-W-UNIT-1`: "180 lb today, up from 170 lb" beside LAST 175×8 | name the base ("up from the template's 170 lb") or compare against the last session |
| AX5 Edit entry (2), AX5 measurement hints, es-PR rest bar, es-PR "registro/entrada", pt-BR "EM JEJUM" | layout and copy fixes of the kind rounds 2–3 shipped |

## Owner questions

1. `ignia-r-session-01-X-ignia-03-1` (disputed): does pt-BR "Hoje 180 lb, sobe de 170 lb." read naturally? A native
   reader decides; the verifier found it clipped but understandable.

## Criteria

| # | Criterion | Weight | A | B | Held back by |
|---|---|---|---|---|---|
| C1 | System status | 8 | 6 (cap; 10) | 6 (cap; 9) | t-trends-N-FIGURE-1 (cap), r-template-card-U-OTHER-1 |
| C2 | Plain words & copy | 8 | 7 | 7.5 | s-entry-edit-W-TERM-1, t-today-X-ignia-03-1, r-session-01-W-UNIT-1, r-session-01-X-ignia-03-1, s-weight-W-STYLE-2 |
| C3 | Control & undo | 8 | 10 | 10 | |
| C4 | Platform consistency | 8 | 10 | 10 | |
| C5 | Recognition & IA | 10 | 10 | 7.5 | t-trends-M-LEN-2-1; Train/Body M-LEN (Low) |
| C6 | Efficiency | 8 | 9.5 | 10 | f-onboarding-P-MOB-A44-1 (9 screens, within the 13-step budget) |
| C7 | Hierarchy | 7 | 10 | 10 | |
| C8 | Errors & dialogs | 8 | 10 | 10 | |
| C9 | Empty/loading/first run | 6 | 9.5 | 10 | f-30-U-EMPTY-3-1 |
| C10 | Keyboard & focus | 8 | 10 | 10 | tiles and code only |
| C11 | Names & announcements | 8 | 10 | 10 | tiles and code only |
| C12 | Contrast, scaling, targets | 13 | 7 | 7 | s-entry-edit-02 P-MOB-A11 ×2, s-measure-P-IOS-01-1, r-session-bottom-M-TRUNC-1-1, AX5 A14 Lows |

The High (`t-trends-N-FIGURE-1`) came from the supplementary pass after both reviewers had scored; the cap is applied
here (core: an open N-* caps its criterion at 6).

## Findings (open, High → Low)

| Severity | ID | Rule | Combo | Summary |
|---|---|---|---|---|
| High | `ignia-t-trends-N-FIGURE-1` | N-FIGURE | en-dark-onb | New account (first day Dec 13) sees the 'Maintenance history' formula line drawn for Dec 7–12, days before the account existed, at ~2,320 kcal, then dropping to 2,221 on Dec 13; the Trends hero says the formula estimate is 2,221.  |
| Medium | `ignia-r-session-01-W-UNIT-1` | W-UNIT | en-dark | Bench Press card says "180 lb today, up from 170 lb" while its LAST column (and the Exercises list) show 175×8 from last time; 170 is the template's stored load, which nothing names, so the user reads two "last" weights; the templ |
| Medium (disputed) | `ignia-r-session-01-X-ignia-03-1` | X-ignia-03 | pt-BR-dark | pt-BR "Hoje 180 lb, sobe de 170 lb." reads as a literal "goes up from"; natural pt-BR would be "acima dos 170 lb" / "antes 170 lb" (same verb in the template preview and Finish "(sobe de {today})"). |
| Medium | `ignia-r-session-bottom-M-TRUNC-1-1` | M-TRUNC-1 | es-PR-light | es-PR rest bar truncates its label at default text size: "Desca… 0:15" next to "−30 s", "+30 s", "Saltar" (the spaced " s" buttons are wider than en "−30s"); Train session is a primary path. |
| Medium | `ignia-s-entry-edit-02-P-MOB-A11-1` | P-MOB-A11 | en-dark-ax5 | At AX5 the Edit entry Servings row overflows: "× 452 kcal" is cut to "× 452 kca" at the right edge and the + (more servings) button is pushed off-screen; the "−" glyph shrinks to a dash inside its fixed box. |
| Medium | `ignia-s-entry-edit-02-P-MOB-A11-2` | P-MOB-A11 | en-dark-ax5 | At AX5 the Edit entry Date pill "Dec 13, 2026" grows over both day arrows; the previous/next-day buttons sit behind the pill (the same overlap round 3 fixed on the History day header). |
| Medium | `ignia-s-entry-edit-W-TERM-1` | W-TERM | es-PR-light | es-PR names one logged item two ways: "registro" (sheet title "Editar registro", History "3 registros", "Aún no hay registros") and "entrada" (Milestones "una entrada registrada", toasts "Entrada eliminada", "¿Descartar esta entra |
| Medium | `ignia-s-measure-P-IOS-01-1` | P-IOS-01 | en-dark-ax5 | At AX5 the two-column field grid truncates the previous values to "Last 3…" and "Last 1…": the number the hint exists to show is lost (A12: stack at large sizes). |
| Medium | `ignia-t-today-X-ignia-03-1` | X-ignia-03 | pt-BR-dark | pt-BR Today fasting row reads "EM JEJUM / Sem jejum" ("FASTING (in a fast) / Not fasting"): the label is a state, not a section name, so it contradicts the value; VoiceOver hears "Em jejum, Sem jejum". |
| Medium | `ignia-t-trends-M-LEN-2-1` | M-LEN-2 | en-dark | Partly fixed: the Sleep/water/fasting collapse cut Trends from ~3.3 to ~2.65 screens (frame alignment 01→04: 1632+1540+1192 px over a 2622 px viewport; en-light aligns the same, 2.64), still over 2.0; the weekly-budget card that a |
| Low | `ignia-f-30-U-EMPTY-3-1` | U-EMPTY-3 | en-dark-onb | After the first log, Today shows the hero, the 'How Ignia works' card and 'Recorded today: First weigh-in'; the new Banana row sits below the fold behind the tab bar, so the first result is confirmed only by the toast and the ring |
| Low | `ignia-f-45-U-HIER-1-1` | U-IA-3 | en-dark-onb | New user's Train tab offers six ways to start, none primary over the others: 'Starters' button, 'Build your own', 'Empty workout', 'Log a run', then Templates 'Starters' and '+ New'; the hero says 'start one below' and History 'St |
| Low | `ignia-r-template-card-U-OTHER-1` | U-OTHER | en-dark | Upper A (3 exercises, 9 sets) says "usually 5 min": the two 1-set partial sessions outvote the one full 59-min session, so the typical duration a user plans around is off by 10×. Proposed rule: a "usually"/typical figure excludes  |
| Low | `ignia-s-weight-W-STYLE-2` | W-STYLE | pt-BR-dark | pt-BR weight sheet date pill reads "13/12/2026" while Edit entry’s pill reads "13 de dez. de 2026" and Today "dom., 13 de dez."; the es-PR fix (pickerLocaleTag) left pt-BR on its numeric medium style. |
| Low | `ignia-t-body-M-LEN-2-1` | M-LEN-1 | en-dark | Partly fixed: 2 weigh-ins and Show all on the heading row, but Body is still ~1.63 screens (01→02: 1648 px), over 1.5; past 1.5: the weigh-in rows and the Apple Health row. |
| Low | `ignia-t-today-01-P-MOB-A14-1` | P-MOB-A14 | en-dark-ax5 | At AX5 the hero stays near default size (ring caption "g protein to target" capped at 1.1×, kcal/protein lines 1.5× and shrink-to-fit) while meal names grow ~3×: the screen’s most important figures are its smallest text. |
| Low | `ignia-t-train-M-LEN-2-1` | M-LEN-1 | en-dark | Partly fixed: the tail now ends at the tab band, but Train is still ~1.87 screens (01→03: 1640+632 px), over 1.5; History and Show all sit past 1.5. |
| Low | `ignia-t-train-P-MOB-A14-1` | P-MOB-A14 | en-dark-ax5 | At AX5 the "Sets per muscle" row's chart icon and chevron stay at default size (tiny beside 2-line AX5 text), so the row reads as plain text rather than a link. |

## Measured

Page length (screens; frame-offset method, noisy: en-light reads Trends 1.95 where the tiles show ≈2.7):

| Tab | en-dark (reference) | en-light | es-PR | pt-BR | SE | AX5 | Notes |
|---|---|---|---|---|---|---|---|
| Trends | 2.61 | 1.95 | 2.58 | 2.54 | 3.63 | 2.71 |  |
| Settings | 3.12 | 3.12 | 3.26 | 3.21 | 4.09 | 7.32 | list page |
| Train | 1.92 | 1.92 | 1.77 | 1.92 | 1.10 | 5.04 |  |
| Today | 2.08 | 2.07 | 2.17 | 2.18 | 2.33 | 1.31 | list page |
| Body | 1.64 | 1.65 | 1.67 | 1.60 | 1.55 | 2.12 |  |

Other checks:
- Contrast: 0 of 78 pairs fail.
- Readability (advisory): see readability-en.json / readability-es-PR.json.
- Sign-up to first meal: 9 steps from the account created (budget 10), 13 on the email path (budget 13).

## Not checked

- **Android**: no capture (the phone was locked). Round 2's Android-only fixes stay unverified.
- **Screen reader**: none ran; C10 and C11 from tiles and code only.
- **Capture misses**: the expanded Sleep, water and fasting section; the tour (opens only on request); the water and
  hunger sheets; the auto-end toast as rendered; scan screens (no camera).
- **Coverage**: es-PR and pt-BR sheets sampled; AX5 and SE settings pages beyond Daily targets.
- **Capture notes**: the reinstall signed the simulator out and the first AX5 pass failed at the welcome screen (the
  flow now scrolls to Sign in); the first onboarding pass lost the password typing (the flow now uses the Next key).
