# Round diff

Judged score not compared: no score in one of the rounds

| State | Count |
|---|---|
| new | 16 |
| open | 0 |
| fixed | 0 |
| regressed | 3 |
| closed | 25 |
| metric regressions | 1 |

## Regressed

- `ignia-f-30-U-EMPTY-3-1` Low: Partly fixed (still open): after the first log Today scrolls further than in round 5 (the "Banana, raw" name, time, protein and 122 kcal now readable), but the row's second line "29 g carbs · 0 g fat" still sits in the tab-bar fade on f-22 and on f-30…f-36/f-40; the "Recorded today: First weigh-in" card above the meals pushes the row down after the scroll target is taken, or topClear stops the scroll short.
- `ignia-t-body-M-LEN-2-1` Low: Partly fixed: Body shows one inline weigh-in and a shorter chart, but is still ~1.52 screens (frames 01->02 1340 px; metrics.json 1.52, es-PR 1.57, pt-BR 1.59), just over 1.5; the Apple Health import row is what sits past it.
- `ignia-t-train-M-LEN-2-1` Low: Partly fixed: History now shows 2 rows with Show all (9), but Train is still ~1.58 screens (frames 01->02 1520 px over 2622 px tiles; metrics.json 1.59 in every combo), over 1.5; past 1.5 sit the second History row and Show all.

## New

- `ignia-f-44-trends-new-U-HIER-3-1` Low: A new user's maintenance card says "Formula estimate" twice: the pill over the number and the caption "Formula estimate, from your weight, height, age, sex and activity".
- `ignia-f-44-trends-new-U-WALK-4-1` Medium: Right after the first log, a new user's Protein card says "No food logged in the last 7 days." while the same screen counts the banana ("Log food on 3 days 1 of 3", "Used this week 122 of 1,720 kcal"): the Protein chart lacks the calorie chart's today-only case (todayOnly -> "shows tomorrow"), so the first sign on Trends says the log did not happen.
- `ignia-f-44-trends-new-W-UNIT-1` Medium: "Log 13 more and Ignia measures what you actually burn" has no unit: 13 more what? (daysToGo counts logged days). Same key on Today's hero, and es-PR "Registra 13 más", pt-BR "Registre mais 13" lack it too.
- `ignia-f-45-train-new-W-VERB-1` Low: A new user's primary Train button is the noun "Starters" (es-PR "Plantillas base") under NEXT UP, beside the verb links "Build your own", "Empty workout", "Log a run".
- `ignia-f-47-body-new-U-EMPTY-3-1` Low: After the first weigh-in Body shows only "165.0 lb Today's weigh-in" and the button: nothing says a trend and pace appear after a second weigh-in (Trends' checklist says "Weigh in twice 1 of 2").
- `ignia-r-editor-U-OTHER-1` Low: Inside Edit template the Bench Press row reads "3 × 8 · 185 lb · up from the template's 170 lb": on the template's own editor it is unclear whether the template is 170 or 185 and which one Save keeps. Proposed rule: an editor shows the stored value; a derived value is labelled as what the next session does.
- `ignia-r-template-card-P-IOS-01-1` Medium: At AX5 the template preview (the sheet that starts a session) shows no exercises: the fixed footer (Start Upper A + Edit template, each two lines) takes the whole 85% sheet, the exercise ScrollView between header and footer collapses to zero, and "Edit template" is cut off at the sheet bottom.
- `ignia-s-add-mealtext-W-STYLE-1` Low: es-PR example placeholders switch abbreviation between neighbouring logging sheets: "ej. 2 huevos…" (Describe una comida), "ej. Pollo con arroz" (Escríbelo) but "p. ej., Chili de pavo" (Crea una receta).
- `ignia-s-barcode-P-IOS-01-1` Medium: At AX5 the barcode scanner (Log by barcode, a primary task) overflows its non-scrolling centred overlay: the title "Point at a barcode" runs up under the status bar ("…barcode" over the clock) and "Type the number" and Cancel fall off the bottom, so the manual fallback and the only visible close are unreachable.
- `ignia-s-food-detail-W-TERM-1` Medium: es-PR uses "comida" for two concepts on the same sheet: the meal picker label "Comida" (Desayuno/Almuerzo/Cena) and the saved-foods list "Guardar en Mis Comidas"; the barcode screen says "Las comidas que guardaste" while "Mantener abierto" and search say "alimentos". pt-BR keeps them apart ("Refeição" / "Meus alimentos").
- `ignia-s-history-N-FIGURE-1` High: On iPhone SE (375 pt) the History calendar wraps after 6 day cells, so every date sits under the wrong weekday header: Nov 15 (a Sunday) under M, Dec 13 (today, Sunday) under F, and the S column is empty; 7 cells of width 100/7 % plus flexWrap round past the row width. Same in the round-5 SE tile (unreported). iPhone 17 and Android show 7 columns. (Verify: rule fit — the day numbers are right, their weekday placement is wrong.)
- `ignia-t-body-X-ignia-03-1` Medium: es-PR Body fat card reads "Estimado U.S. Navy" (English, and an adjective where a noun is needed) while es-PR's own info sheet says "la fórmula de la Marina de EE. UU." and pt-BR translates it ("Estimativa da Marinha dos EUA").
- `ignia-t-today-W-STYLE-1` Low: At AX5 the hero line breaks between the operator and its number: "7-day average 2,090 kcal · guide ≤ / 2,200"; the space after "≤" is a normal space in all three locales.
- `ignia-t-trends-M-LEN-1-1` Low: Trends is ~2.0 screens (metrics.json 2.00; frames 01->03 2589 px over 2622 px tiles), over the 1.5 line; past 1.5: the lower Protein chart and the Sleep, water and fasting row.
- `ignia-t-trends-M-TRUNC-2-1` Low: At AX5 the Protein legend "7-day average" runs past the card and off the screen edge (the final "e" is cut): legendItem has no flexShrink, so legendText's flexShrink never applies.
- `ignia-t-trends-U-HIER-3-2` Low: "Where you stand" is a 7-line bold paragraph that also explains the protein plan ("Your home plan sets its own protein target: 165 g, with a 150 g minimum … your usual target is 145 g"), which the Protein card and Daily targets say again; the answer to "am I on track?" (2,090 kcal a day, under the 2,200 guide) sits in grey under it, and on SE the paragraph fills the first screen.

## Metric regressions

- `ignia-t-train-M-LEN-GROW-1` Low: t-train grew from 1.0 to 1.59 screens
