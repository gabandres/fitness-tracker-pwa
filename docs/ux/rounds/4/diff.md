# Round diff

Judged score not compared: no score in one of the rounds

| State | Count |
|---|---|
| new | 15 |
| open | 0 |
| fixed | 0 |
| regressed | 3 |
| closed | 70 |
| metric regressions | 0 |

## Regressed

- `ignia-t-body-M-LEN-2-1` Low: Partly fixed: 2 weigh-ins and Show all on the heading row, but Body is still ~1.63 screens (01→02: 1648 px), over 1.5; past 1.5: the weigh-in rows and the Apple Health row.
- `ignia-t-train-M-LEN-2-1` Low: Partly fixed: the tail now ends at the tab band, but Train is still ~1.87 screens (01→03: 1640+632 px), over 1.5; History and Show all sit past 1.5.
- `ignia-t-trends-M-LEN-2-1` Medium: Partly fixed: the Sleep/water/fasting collapse cut Trends from ~3.3 to ~2.65 screens (frame alignment 01→04: 1632+1540+1192 px over a 2622 px viewport; en-light aligns the same, 2.64), still over 2.0; the weekly-budget card that answers "am I on track?" is the last card, past the 2nd screen.

## New

- `ignia-f-30-U-EMPTY-3-1` Low: After the first log, Today shows the hero, the 'How Ignia works' card and 'Recorded today: First weigh-in'; the new Banana row sits below the fold behind the tab bar, so the first result is confirmed only by the toast and the ring.
- `ignia-f-45-U-HIER-1-1` Medium: New user's Train tab offers six ways to start, none primary over the others: 'Starters' button, 'Build your own', 'Empty workout', 'Log a run', then Templates 'Starters' and '+ New'; the hero says 'start one below' and History 'Start one above'.
- `ignia-r-session-01-W-UNIT-1` Medium: Bench Press card says "180 lb today, up from 170 lb" while its LAST column (and the Exercises list) show 175×8 from last time; 170 is the template's stored load, which nothing names, so the user reads two "last" weights; the template card/editor ("up from 170 lb") and Finish ("goes back to 170 lb") repeat the unnamed base.
- `ignia-r-session-01-X-ignia-03-1` Medium: pt-BR "Hoje 180 lb, sobe de 170 lb." reads as a literal "goes up from"; natural pt-BR would be "acima dos 170 lb" / "antes 170 lb" (same verb in the template preview and Finish "(sobe de {today})").
- `ignia-r-session-bottom-M-TRUNC-1-1` Medium: es-PR rest bar truncates its label at default text size: "Desca… 0:15" next to "−30 s", "+30 s", "Saltar" (the spaced " s" buttons are wider than en "−30s"); Train session is a primary path.
- `ignia-r-template-card-U-OTHER-1` Low: Upper A (3 exercises, 9 sets) says "usually 5 min": the two 1-set partial sessions outvote the one full 59-min session, so the typical duration a user plans around is off by 10×. Proposed rule: a "usually"/typical figure excludes incomplete runs or says it includes them.
- `ignia-s-entry-edit-02-P-MOB-A11-1` Medium: At AX5 the Edit entry Servings row overflows: "× 452 kcal" is cut to "× 452 kca" at the right edge and the + (more servings) button is pushed off-screen; the "−" glyph shrinks to a dash inside its fixed box.
- `ignia-s-entry-edit-02-P-MOB-A11-2` Medium: At AX5 the Edit entry Date pill "Dec 13, 2026" grows over both day arrows; the previous/next-day buttons sit behind the pill (the same overlap round 3 fixed on the History day header).
- `ignia-s-entry-edit-W-TERM-1` Medium: es-PR names one logged item two ways: "registro" (sheet title "Editar registro", History "3 registros", "Aún no hay registros") and "entrada" (Milestones "una entrada registrada", toasts "Entrada eliminada", "¿Descartar esta entrada?", errors). pt-BR uses "registro" throughout.
- `ignia-s-measure-P-IOS-01-1` Medium: At AX5 the two-column field grid truncates the previous values to "Last 3…" and "Last 1…": the number the hint exists to show is lost (A12: stack at large sizes).
- `ignia-s-weight-W-STYLE-2` Low: pt-BR weight sheet date pill reads "13/12/2026" while Edit entry’s pill reads "13 de dez. de 2026" and Today "dom., 13 de dez."; the es-PR fix (pickerLocaleTag) left pt-BR on its numeric medium style.
- `ignia-t-today-01-P-MOB-A14-1` Low: At AX5 the hero stays near default size (ring caption "g protein to target" capped at 1.1×, kcal/protein lines 1.5× and shrink-to-fit) while meal names grow ~3×: the screen’s most important figures are its smallest text.
- `ignia-t-today-X-ignia-03-1` Medium: pt-BR Today fasting row reads "EM JEJUM / Sem jejum" ("FASTING (in a fast) / Not fasting"): the label is a state, not a section name, so it contradicts the value; VoiceOver hears "Em jejum, Sem jejum".
- `ignia-t-train-P-MOB-A14-1` Low: At AX5 the "Sets per muscle" row's chart icon and chevron stay at default size (tiny beside 2-line AX5 text), so the row reads as plain text rather than a link.
- `ignia-t-trends-N-FIGURE-1` High: New account (first day Dec 13) sees the 'Maintenance history' formula line drawn for Dec 7–12, days before the account existed, at ~2,320 kcal, then dropping to 2,221 on Dec 13; the Trends hero says the formula estimate is 2,221. One formula figure, two values, for days with no data. May come from the server-made account's seed profile: recheck on an Apple sign-up.
