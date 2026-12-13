# Round diff

Judged score not compared: no score in one of the rounds

| State | Count |
|---|---|
| new | 8 |
| open | 0 |
| fixed | 0 |
| regressed | 5 |
| closed | 42 |
| metric regressions | 0 |

## Regressed

- `ignia-f-30-U-EMPTY-3-1` Low: Partly fixed: after the first log Today now scrolls, but stops with the new "Banana, raw" row only half in view: its name shows, its time, protein and 122 kcal sit under the tab bar fade (f-22, and still on f-40/f-41/f-42). The scroll target is computed from the meals block measured before the new row laid out, or without the fade band.
- `ignia-s-weight-W-STYLE-2` Low: Not fixed: the pt-BR weight sheet pill still reads "13/12/2026", and Edit entry's pill, worded in round 4 ("13 de dez. de 2026"), now reads "13/12/2026" too; Today, History and the day header say "dom., 13 de dez.". The DayStepper alignSelf:stretch change did not make UIKit pick the medium style.
- `ignia-t-body-M-LEN-2-1` Low: Partly fixed: the chart caption is one line and the Apple Health import is a one-line row, but Body is still ~1.62 screens (scroll 1054/652 pt; frames 01->02 ~1590 px), over 1.5; past 1.5: the second weigh-in row and the Apple Health row.
- `ignia-t-train-M-LEN-2-1` Low: Partly fixed: Exercises shows 3 with Show all (5), but Train is still ~1.77 screens by frame alignment (01->02 ~1750 px, 02->03 ~240 px over 2576 px tiles), over 1.5; metrics.json says 1.0 because its scroll read saw no scroll (content_height = viewport), which the tiles contradict. History sits past 1.5.
- `ignia-t-trends-M-LEN-2-1` Medium: Partly fixed: Weekly budget now sits under Where you stand on the first screen and Maintenance history moved into the hero, but Trends is still ~2.1 screens (scroll 1367/652 pt; frame alignment 01->02->03 the same), just over 2.0; past 2.0 sit the Protein chart and the Sleep, water and fasting row.

## New

- `ignia-f-43-trends-new-M-TRUNC-1-1` Medium: A new user's Weekly budget draws its "Used this week" label one letter per line ("U/s/e/d/t/h/i/s/w/e/e/k", running into f-44) because the value "122 + 10,320 assumed of 12,040 kcal" keeps its line (flexShrink 0) and squeezes the label to one glyph wide; any week with unlogged days gets the long "assumed" value. The weekly answer is the Weekly-reader top task.
- `ignia-f-43-trends-new-OQ-1` Advisory: On the account's first day the Weekly budget counts the six days before the account existed as eaten at target ("122 + 10,320 assumed of 12,040 kcal", "6 unlogged days counted at your target", "the week is on budget"), the same pre-account days the N-FIGURE fix removed from the maintenance chart.
- `ignia-f-45-U-HIER-3-1` Low: A new user's Train tab says the same thing three times on one screen: hero "No workouts yet — pick a starter below to begin.", Next up "No templates yet. Create one to start a workout in a tap.", History "No workouts yet. Pick a starter above to begin."
- `ignia-r-template-card-M-TRUNC-1-1` Medium: es-PR template preview breaks the exercise name mid-word, "Be / nch / Pre / ss", because the detail "3 × 8 · 180 lb · por encima de la plantilla (170 lb)" takes the row's width (the sheet that starts the session).
- `ignia-s-entry-menu-U-OTHER-1` Low: With "registro" now the word for a logged item, es-PR and pt-BR use the same word in the Quick add feature's name: the menu reads "Editar registro / Añadir a Registro rápido" (pt-BR "Editar registro / Adicionar ao Registro rápido"), so "add the registro to Registro rápido" reads as one thing inside another of the same name. Proposed rule: a term fixed for one concept is not reused inside another feature's name.
- `ignia-t-train-P-IOS-01-2` Medium: At AX5 the "Empty workout" / "Log a run" links run off both screen edges ("…pty …kout", "Log a…") and the "Templates" heading breaks to "Template / s"; already so in round 4's AX5 tile, unreported.
- `ignia-t-train-U-HIER-3-1` Low: A new user's empty Train tab says "No workouts yet" twice: the hero ("No workouts yet — pick a starter below to begin") and History ("No workouts yet. Pick a starter above to begin"), around the same Starters button.
- `ignia-t-trends-U-OTHER-1` Low: New user's Weekly budget says "122 + 10,320 assumed of 12,040 kcal"; what "assumed" means ("6 unlogged days counted at your target") sits under the bars, a screen lower. Proposed rule: a qualifier on a figure is explained in the same visual group.
