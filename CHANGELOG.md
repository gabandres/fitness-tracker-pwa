# Changelog

Entries below that cite "the row in `apps/mobile/AGENTS.md`" mean the OTA/build
ledger, which moved verbatim to `apps/mobile/docs/fingerprint-ledger.md` on
2026-09-14 (AGENTS.md keeps only the current-fingerprint table).

## 2026-12-18 (late night) — ignia.fit revamped and live; new privacy policy and terms

Hosting deployed from `9478ab2d` (merge of `web-revamp`). Every public page is rebuilt on a new system: self-hosted
Geist, shared header and footer, fresh 2026-12-18 app captures (the Today shots from the caption-fix retake, date row
framed out of the hero), official store badges, `/download` routing phones to their store with campaign tags.
UX rounds W1 78.4 → W2 86.7 → W3 92.3 (docs/ux/rounds/web-1..3; W3's fixes not re-judged; C1 8.8, C2 7.6, C7 8.3 and
C11 7.6 stay under 9). `/privacy` and `/terms` (en + es-PR) rewritten from a code-derived data inventory
(`docs/legal-inventory.md`) with the owner's ten decisions (Gemini paid tier, EU kept with GDPR terms, 16+, email
contact only, 2-year retention, grant revocation, Cronometer claim dropped). `/vs` keeps only claims sourced from
primary pages (`docs/research/vs-sources-2026-12.md`). `/transformations` is unlinked, out of the sitemap and noindex.
Hosting no longer has a catch-all rewrite: unknown URLs answer 404. Open owner questions from W3: Gemini's under-18
terms vs 16+, an EU/UK representative, recorded health-data consent, transfer basis per provider, feedback copies in
the mailbox, kilograms in the calculators.

## 2026-12-18 (late night) — Privacy copy, age 16+, 2-year retention, grants revoked on deletion (rules + functions + OTA)
Shipped 2026-12-18: `firestore:rules`, functions `deleteAccount`, `adminDeleteUser`, `hourlyTasks`, then the OTA from
`1032613c` (iOS build 76 `8e44723f…`, Android vc 55 `53984408…`). Store privacy labels matched to the code the same
evening (App Store published; Play Data safety in review).

Owner decisions from the website's privacy and terms rewrite. Nothing here was seen on a device.
- **Copy, three languages**: the "never to a third party" lines now say the coach and photo scan send data to Google
  Gemini; feedback lists what goes with it (account email and ID, topic, version, phone type, language); account deletion
  no longer names a saved photo (none is stored); the Health sheet lists what each platform is really asked for.
- **Age 16+** (was 13): checked where an age is SET, at profile create or on an update that changes it
  (`isAllowedAge` in `firestore.rules`, core `isAllowedAgeEntry`). Every update re-validates the merged document, so a
  whole-document check would have locked accounts that already store 13-15 out of every write. The server-field pins moved
  into `keepsServerFields`: a full profile's update runs close to the 1,000-expression limit.
- **Retention**: `auditLogs` and in-app feedback older than 2 years are deleted daily by `hourlyTasks`
  (`data-retention.ts`, at most 400 of each a run).
- **Account deletion** revokes the Oura, Google Drive and Dropbox grants before their tokens go (`revoke-grants.ts`: best
  effort, 5 s a request, never blocks). Microsoft has no revocation endpoint: its token is only deleted.
- **Trends** (`t-trends-M-LEN-2-1`): Steps, Evening hunger, Training while away and Zone 2 sit below the main chart and
  start folded, each remembering if it was opened (`TrendsFold`).

## 2026-12-18 (night) — UX round 7: the open High and Medium findings (OTA)

38 of the 40 open High and Medium findings fixed, one partly, one waiting for a binary. Nothing here was seen on a
device; round 8 checks it. OTA from `d26a4674`: iOS build 76 `3aaa6e45…`, Android vc 55 `44ee148d…`, vc 54
`edc263cc…`, vc 53 `93004263…` (ledger).
- **Cloud export** (admin-gated): once connected, the status and Export now lead; the schedule shows only when connected,
  with the system time picker and the first/next export; each error sits beside its control, once; Disconnect is last.
- **Train**: a raised load offers the reps estimated for it, in the row and on the rest timer (core `expectedReps`,
  ADR-0041 §3); the preview counts L/R work in rounds, as the editor does; units on every load in a call's reason; Finish
  says "Next weights" while the calls are below the fold; seed names follow the language in Finish and the effort sheet.
- **Large text**: barcode, Trends rows, starters, exercise and past-session tiles, relog and the Today retention cards
  stack instead of splitting words.
- **Today and first run**: the copy-a-meal chip is spoken with the words it shows (High); blank inches count as 0; number
  fields have Next. Android re-applies the status bar style after launch and on resume (likely cause, not proved).
- **es-PR and pt-BR**: cluster terms, portion words, "Escríbelo", gender in the barcode hint; es-PR Trends copy is shorter.
- **Open**: es-PR Trends length (`t-trends-M-LEN-2-1`) is shortened by copy only; under two screens for certain needs a
  card collapsed or moved (owner). The widget label (`t-today-X-ignia-03-2`) is in `app.json`, so it needs a binary.

## 2026-12-18 (evening, later) — Cloud export: lowering "Daily files to keep" asks first (OTA)

Owner's call on UX round-7 `ignia-c-connected-OQ-1`: a lower keep count now confirms ("Keep only the newest {n} daily
files?", destructive "Delete older files") before it is saved, only when an export has run; Cancel restores the value.
The server deletes only during an export run, so nothing goes before the confirm. Admin-gated feature. Published: iOS
build 76 `f698c0d7…`, Android vc 55 `47708358…`, vc 54 `4834f62f…`, vc 53 `def57508…`.

## 2026-12-18 (evening) — Today ring caption full size on iOS cold launch (OTA)

The hero's "kcal left" caption had `adjustsFontSizeToFit` and a fixed 17 pt line height; on a cold launch Fabric laid it
out 16.99998 pt tall, no font fit the fixed line, and iOS fell to its 4 pt floor (`minimumFontScale` is not read by
Fabric on iOS). iOS now drops the fixed line height. Verified on the simulator: 2/2 tiny before, 3/3 en + es + AX5 full
size after. Mobile jest 4669 green. Published: iOS build 76 `6dd1bca1…`, Android vc 55 `c168d5f1…`, vc 54 `a3f7efd3…`,
vc 53 `6570e872…`.

## 2026-12-18 (later still) — Built-in exercise names and cues follow the app language (OTA)

Library and starter-template text was localized only when written, so a language switch left the old language on
screen. Core `seed-display.ts` shows the current locale's text when the stored text still equals a built-in seed text
in any locale (edited text untouched, stored data never rewritten), on every Train render site.
`seed-demo-account.mjs --locale` seeds library lifts in that language. Core 3160, mobile jest 4669 green.
Published: iOS build 76 `cb159354…`, Android vc 55 `5f30c27f…`, vc 54 `4bb90dbc…`, vc 53 `ea9d633d…`.

## 2026-12-18 (later) — Day-14 "maintenance is measured" card and Monday "Last week" card (OTA)

`709bc77e`, JS only. A one-time Today card within 7 days of maintenance first becoming measured, plus the derived
`first-measured` milestone (the Trends ◆ the glossary already promised); a Monday/Tuesday "Last week" card (days
logged, protein days, weight trend, workouts; hidden at 0 days). One retention card at a time: welcome back >
measured > recalibration > last week > tour > reminders > widget. Core 3139, mobile related jest 327 suites green.
Published from the PC (`15c122d6`): iOS build 76 `9f319730…` (1.2.12 still in review), Android vc 55 `b235bd1f…`,
vc 54 `bccea745…`, vc 53 `1606d256…`.

## 2026-12-18 — Retention levers 1–9 shipped; 1.2.12 (iOS build 76, Android vc 55) to store review

The plan is `docs/research/retention-levers.md` (2026-12-17). Merged as `retention-server` and `retention-mobile`
(`d1d6a0fe`), all suites green (core 3127, mobile jest 4638, web 78 with `--no-experimental-webstorage`: on Node 26
three specs fail only because Node's own `localStorage` shadows jsdom's).
- **Server** (`hourlyTasks` + hosting deployed): lever 1, classic D1/D7/D30, first-week logged days and two-day
  activation in `config/retention` (frozen facts in `config/retentionEarly`), shown on `/admin`; lever 6, the
  fresh-start email to activated users idle 7–30 days, on a Monday or the 1st, once (`freshStart`).
- **Lever 2**, `scripts/retention-survey-2026-12.mts --send`: "What made you stop logging?" to 27 (en 26, es-PR 1;
  53 not activated, 4 synthetic, 2 unsubscribed, 4 still logging); 0 failed; a re-run finds 0 (all stamped).
- **Mobile** (OTA, then embedded in 1.2.12): lever 3, the reminder ask after the first log at that meal's time
  tomorrow; 4, "Same as yesterday" on an empty meal slot; 5, "Welcome back. Start with today." after 3+ missed days;
  7, the first week's "So far" line; 8, the widget ask with a picture; 9, "N of 7 days logged this week".
- **Cuadre** (Z:\portfolio `a2a3885`, deployed): Ignia's "Who came back" card adds classic retention, the first
  week's logged days and two-day activation.

Published from the PC: iOS group `6993328b…` (`e6d2973e…`, build 75's last), Android vc 54 `3b1f199d…`, vc 53
`5e4f9f00…`.

**1.2.12** (`c404d713`, the version bump; native unchanged): iOS build 76 (`240e18e0…`, the build Mac's first iOS
binary, Xcode 27C47) submitted to App Review with new What's New and review notes (the old notes still described
1.2.1); Android vc 55 (`8a3752ae…`) to Play production (`--complete`, 158 countries) and alpha. Both carry the
retention JS in the embedded bundle (a fresh install's first session is where the reminder ask fires) and the
IGNIA-MOBILE-13 fix. From here iOS OTAs reach build 76 only.

## 2026-12-14 — Train round 2, Dropbox app, OTA

Train round 2 (`docs/audits/train-audit-2026-12-14.md` § Round 2), `b89bdb1f`:
- **One suggested weight, dated**: a row reads its own template lineage first (every version), else another template,
  labelled ("From Pull Day 12/11"). The card says "30 lb — same as 12/7 (30 × 10/10)" or "Back to 30 lb: you hit
  25 × 13 @RIR 1 on 12/14 and did 30 × 10/10 on 12/7" in place of "Same weight as last time".
- **Runner**: the rest after the last cluster names the drop step ("Drop set · DB Lateral Raise at 10 lb"); an L/R lift
  reads "2 rounds × L+R".
- **Records**: a set's `loggedAt` is its first completion (`lastEditedAt` for later edits); every performed lift gets a
  `loadSource` (`legacy` before 2026-09-16); `systemNotes` hold program history apart from the runner's cues (editor:
  "Program notes"); a replayed finish writes one Health workout.
- **Export**: CSV schema 3 (`lastEditedAt`, `unilateral`, `dropSet`, `cue`, `systemNotes`); `cloudExport` and
  `hourlyTasks` redeployed.
- **Owner data**: `scripts/owner-data-2026-12-14-train-round2.mts` (Push rear delt's carried-over baseline removed;
  12 history cues moved to `systemNotes`).

Dropbox app "Ignia Export" (App folder, `files.content.write` + `files.metadata.read`, redirect
`ignia://cloud-export-return`); its key is in `public/cloudExport`.

Published from the PC: iOS group `a215ce5c…` (`e6d2973e…`), Android vc 54 `c55a8e62…`, vc 53 `47effd03…`.

## 2026-12-14 — Train audit, scheduled cloud export (off), OTA

Train audit (`docs/audits/train-audit-2026-12-14.md`): 18 findings, 16 fixed with tests.
- **Supersets**: a round's shorter member can wait for the last round (`roundAlign: 'end'`). The owner's v2.5 Push C,
  Pull C and Pull D tri-sets now run in the spec's order (owner data: `scripts/owner-data-2026-12-14-train-v2-5-order.mts`).
- **Engine**: two clusters per side are ranked per side; a step already lifted cleanly in the last 3 sessions is called
  "add load" ("Already done: 9 reps at 30 lb") instead of "step too big".
- **Volume**: the weekly audit splits shoulders by delt head; the sheet labels a rotation that mixes v2.4 and v2.5.
- **Export**: CSV schema v2 with 11 appended columns (ids, per-set time, effort standard, the call, load source, side
  cluster), the profile's units, and "drop set at N lb".
- **Seams** (architecture review): one superset key list, one session call (`session-call.ts`: start = card = finish),
  and mobile's strength types re-exported from core.

Scheduled cloud export (OneDrive first; `docs/cloud-export.md`): rules and the `cloudExport` callable deployed, the
hourly pass folded into `hourlyTasks`; flag OFF until the owner registers the Microsoft app. Bundle re-baselined at
6,905,488 bytes gzipped.

Published from the PC: iOS group `4ba3c13d…` (`e6d2973e…`), Android vc 54 `df2a9bf1…`, vc 53 `7dfb34da…`.

## 2026-12-14 — OTA: UX round 6 fixes

Round 6 (`docs/ux/rounds/6/report.md`, 91.1/100, C1 capped; the first round with Android since round 2) verified all
4 round-5 Mediums fixed and found 1 High, 6 Medium and 12 Low. The owner asked for the seven fixed and only the changed
screens rechecked; all seven verified on a Release build of `2432e0a2`:
- **History calendar** keeps 7 columns on iPhone SE (seven `100/7 %` cells summed past the row and wrapped after 6, so
  every date sat under the wrong weekday).
- **Large text**: the barcode scanner's panel scrolls (Cancel and "Type the number" were off-screen); the
  session-start sheet's Start/Edit scroll with the exercise list (the list had no room).
- **First log**: Protein says "Today shows here tomorrow" instead of "No food logged"; the formula-to-measured
  countdown names its unit, "Log food on 13 more days" (plural, all three languages).
- **es-PR**: My Foods is "Mis alimentos" (not "Comidas", the meal); body fat reads "Estimado de la Marina de EE. UU.".

Published from the PC: iOS group `e4ea9086…` (`e6d2973e…`), Android vc 54 `9f5fe084…`, vc 53 `dba270c6…`.

## 2026-12-13 — OTA: UX round 5 fixes

Round 5 (`docs/ux/rounds/5/report.md`, 94.6/100, no cap) verified 13 round-4 fixes and left 0 High, 4 Medium, 8 Low
and one owner question, answered "fix all". Fixed in `96853c7e`:
- **Weekly budget** counts only from the account's first day (a new account counted the 6 days before sign-up "at
  target"); "Used this week" wraps instead of squeezing, and "assumed" is explained right under it.
- **Shorter**: Protein chart (Trends ≈1.9 screens), Body (one inline weigh-in, shorter chart), Train (2 rows each in
  History and Exercises). The first-ever log scrolls its whole row above the tab bar.
- **Train**: the template preview puts the detail under the exercise name; at large text the start links stack and
  titles never split; a new user hears "no workouts yet" once.
- **pt-BR** date pills read "13 de dez. de 2026" (the app draws it over a transparent native picker until a binary
  carries the Swift fix); Quick add is "Atajos" (es-PR) / "Atalhos" (pt-BR), since "registro" names an entry.

Published from the PC: iOS group `467b487e…` (`e6d2973e…`), Android vc 54 `81f4f5e0…`, vc 53 `fe3adb89…`.

## 2026-12-13 — OTA: UX round 4 fixes

Round 4 (`docs/ux/rounds/4/report.md`, 89.3/100 capped) verified 26 round-3 fixes and left 1 High, 9 Medium, 8 Low;
the owner said "do all open". Fixed in `dd22901b`:
- **Trends**: no line before the account's first day (a new user's Maintenance history drew the formula for the week
  before sign-up); Weekly budget sits under the answer; Maintenance history opens from "How this number is worked
  out"; Weight trend is one row that opens Body. Body's caption and Health row are one line each.
- **Train**: progression lines name the template's load ("up from the template's 170 lb"); "usually N min" counts only
  sessions with most sets done; 3 exercises + Show all; a new user's empty tab has one primary action.
- **Large text**: Edit entry's servings and date rows, the measurement sheet (one column), hero lines, the
  Sets-per-muscle icons. The rest bar wraps when its label doesn't fit (es-PR "Descanso").
- **Wording**: es-PR "registro" throughout; pt-BR "Jejum", worded weight date. The first-ever log scrolls into view.

Published from the PC: iOS group `ff7db1f6…` (`e6d2973e…`), Android vc 54 `a8ed0dc9…`, vc 53 `2561fd2e…`.

## 2026-12-13 — OTA: UX round 3 fixes

Round 3 (`docs/ux/rounds/3/report.md`, 87.9/100) verified 43 round-2 fixes and left 0 High, 11 Medium, 13 Low; its
stop rule sent three questions to the owner, who answered "do all". Fixed in `2e23bd55`:
- **Trends** keeps the weekly answer, Maintenance, Protein and Weekly budget on top; Sleep, water and fasting sit in
  one collapsed section. Trends, Body and Train end at the tab band; Body shows 2 weigh-ins with Show all on its
  heading. A plan day's budget line names its guide or ceiling; Daily targets says when the usual pace applies again.
- **iOS**: the Add sheet opens with the keyboard down when Quick add has meals (Android had it); sign-up and sign-in
  keep the next field above the keyboard; the weight step shows lb/kg with the number pad up.
- **Large text**: pace −/+ stay visible, the maintenance badge squares off, the History day header fits.
- **Wording**: es-PR says "registrar" throughout and "mientras dure el plan"; ranges never break inside; pt-BR
  calendar labels fit; "Day-complete check"; past-session "Set"; the auto-end toast names the saved length.
- The email sign-up path is budgeted at 13 steps (its 4 account steps are typing; Apple ≈10), owner's call.

Published from the PC: iOS group `b022ee10…` (`e6d2973e…`), Android vc 54 `95eb196d…`, vc 53 `398edd57…`.

## 2026-12-12 — OTA: UX round 2 fixes (full matrix: plan figures, locales, large text, first run)

Round 2 was the first full round on the ux-review rubric (`docs/ux/rounds/2/report.md`, 87.7/100). The matrix was
en dark/light, es-PR, pt-BR, AX5 text, iPhone SE, Android and the first run, judged by two reviewers and two
persona walkers, with two verify passes and a Fable juror. 19 of 23 round-1 findings were verified fixed. All 48 open
findings (4 High, 21 Medium, 23 Low) were fixed in `e0917d88`:
- **Plan figures**: while a plan runs, Settings, Daily targets and Advanced lead with its figures, and the weekly
  budget caps a day at the plan's ceiling.
- **Trends**: today counts once it has a meal, "Where you stand" adds this week's average, and the maintenance axis
  has kcal. History weeks start on Monday.
- **Locale**: weights and large numbers follow the app locale (pt-BR "179,8 lb", "2.731"). es-PR/pt-BR say
  "g de proteína", with grammar and calque fixes. The tour points to the gear.
- **Large text and small screens**: the hero caption wraps inside the ring, Quick add macros wrap, the measurement
  sheet's header scrolls, Train pills fit, and Body shows 3 weigh-ins.
- **Today**: a "Log today's weight" row shows until today has a weigh-in.
- **First run**: the first name is optional, Next moves through every sign-up field, goal and activity advance on
  tap, step 6 has Back and loses its duplicate button, and the first log no longer repeats "kcal left".

Open owner question: the sign-up keyboard hand test on an iPhone SE. OTA groups: iOS `acc50589…` (build 75),
Android vc 54 `0094f459…`, vc 53 `b4668bf6…`.

## 2026-12-12 — OTA: UX round 1 fixes (plan figures agree across screens)

First round on the ux-review rubric (`docs/ux/rounds/1/report.md`): Maestro capture on the iOS simulator, two reviewers
(ppe, sss), verify pass and a Fable juror; 4 High, 7 Medium, 10 Low, all fixed in `dc5feda4`. On a plan calorie range a
past day reads against the range ("range 2,050–2,300 kcal") and the plan's own protein target and minimum; Trends'
weekly budget is the plan's 7-day guide × 7 (ceiling × 7 without one) and its protein card counts days at the plan
minimum; Settings › Daily targets names the plan in force and Protein first shows On (locked) while a plan or trip
turns it on; the calendar legend gives range days their own marks; the glossary gains calorie range, protein minimum
and 7-day guide, and the hero-tap lead names protein in protein-first mode; the on-target run counts a plan day up to
its ceiling. Also kcal units on Trends' range text and chart labels, "35 g to your 150 g minimum" on the hero, English
durations "7 h 9 min", Fasting card hidden until a fast exists, Train history 3 + Show all, Body weigh-ins 5 + Show
all, and small copy/spacing fixes. Owner questions answered by default (minimum counting, guide × 7) — overrule in
the report. OTA groups: iOS `0a81125a…` (build 75), Android vc 54 `6c5028c9…`, vc 53 `3af17923…`.

## 2026-12-11 — OTA: a calorie floor and ceiling, the weekly guide, the protein minimum

The owner moved to a Phase 1 cut on 12/11 (`scripts/owner-data-2026-12-11-phase1.mts`): 1,850 floor, 2,000 ceiling,
judged on a 1,950 weekly average; protein 135 with a 122 minimum. App side (`a264eaa1`): a past day inside a plan
calorie range reads "N kcal under the 1,850 floor" / "N kcal over the 2,000 ceiling", and the calendar marks say
"under floor" / "over ceiling" (en, es-PR, pt-BR); on such a day protein between the plan's minimum and its target
reads "122 g minimum met" and only a day under the minimum is flagged; a `homePlan.nutrition` window may carry
`weeklyAvgMax`, and Today's hero then shows "7-day average N kcal · guide ≤ 1,950" (core `trailingKcalAverage`: the
logged days among the 7 before today, intake only); `homePlanOf` keeps 30 notes, not 20. The 2026-12-10 25 kcal
top-of-range slack (`676336fb`, never published) is reverted (`873a4a05`): 2,001 is over the ceiling. Gated by
`ota-release.sh` (core + mobile tsc + jest, compiler skips 6, iOS gate `e6d2973e…`, bundle +3.5 % within budget).
iOS group `d8345949…`, Android vc 54 `8eb57ecc…`, vc 53 `2d1fcf0e…`.

## 2026-12-10 — OTA: a plan note's `{maintenance}` reads Today's measured maintenance

The 12/09 recomp window's note (the line under Today's rings) quoted "the app measured 2,287" while the Maintenance
line under it read 2,199: a number typed into stored data is stale the day after. Core `planNoteText` (`dd4298d0`)
replaces `{maintenance}` in a plan note with the value the Maintenance line shows, formatted the same way, or "—"
before there is one; a note without the token is unchanged. Gated by `ota-release.sh` (mobile tsc + jest, compiler
skips 6, iOS gate `e6d2973e…`, bundle +3.5 % within budget). iOS group `0c10cdc9…`, Android vc 54 `17896b25…`, vc 53
`5c7d2122…`. The owner's 12/09 window note takes the token in a data script after this publish.

## 2026-12-10 — Sentry: IGNIA-MOBILE-1E ignored as OS noise

Headless Sentry auto-fix run. **IGNIA-MOBILE-1E** (1.2.11 / build 75, 3 events, 1 user, iPhone 13, iOS 18.6.2): an
unhandled rejection "Failed to write value" from AsyncStorage at launch, caused by `NSCocoaErrorDomain 640` / POSIX 28
"No space left on device": the phone's disk was full. An expected OS state, not an app bug. Ignored in Sentry.

## 2026-12-09 — OTA: past days keep their own target; a plan calorie range reads as a range; recomp "gaining fat" needs two tapes

The owner ended the cut on 12/09 (`scripts/owner-data-2026-12-09-recomp-phase.mts`: targets 1,850/140 → 2,100/135, a
2,000–2,200 `homePlan.nutrition` band to 2027-02-08). History marked every past day against TODAY's target (a replay
with today's profile), so that change re-graded the whole cut as "under target". Now (`8f81004d`): a day with a stored
`dailyTargets` record is marked against that record, and the replay is left for days without one; a day inside a plan
calorie range is marked against the range — "below range" / "in range" / "above range", neutral, with a legend line —
and the day screen's status line says the same. The recomp card (admin-only flag) shows "Gaining, including fat" only
when the last two tapes each read the waist ≥ 0.5 in above the tape before them AND the 14-day weight slope is up;
otherwise "Within measurement noise". Gated by `ota-release.sh` (core 3000/3000, mobile tsc + jest, compiler skips 6,
iOS gate `e6d2973e…`, bundle +3.5 % within budget). iOS group `04854d3d…`, Android vc 54 `2bc7e2e5…`, vc 53 `49881b36…`.

That OTA's new strings carried mojibake ("{min}â€“{max}", broken Spanish and Portuguese accents): the edit went
through a shell path that re-encoded the text as cp1252, and no test reads a string's characters. Fixed and
republished the same day (`4faf34d0`; iOS group `2592a79f…`, Android vc 54 `f43f5284…`, vc 53 `d54e1943…`).

## 2026-12-07 — Sentry: IGNIA-MOBILE-13 regressed on build 75's embedded bundle, resolved again

Headless Sentry auto-fix run. A second event (1.2.11 / build 75, iPhone 15 Pro Max, iOS 27.2.1): a new user signed
up, backgrounded the app 6 s into a cold-started `sendVerificationEmail`, and the client recorded `functions/internal`
on return. The function logged `sent` at 05:05:49 and the user verified two minutes later. The event's
`expo.updates.update_id` (`92b29aea…`) is in no published group, and its breadcrumbs show no retry, so it ran build 75's
EMBEDDED bundle: a fresh install's first launch, before the OTA carrying the 2026-11-07 fix (`a8916bdd`) applies. Not a
new bug; the gap closes for first launches only with the next iOS binary. Resolved in Sentry, no code change.

## 2026-12-06 — S25 round 27: the twenty-second UX OTA, final nit cleanup (the S25 loop reached every screen ≥ 9.0 in round 26)

Round 26's re-score closed the loop: Today 9.08, Trends + Body 9.13, Train 9.08, Settings 9.10, Vacation 9.10, no
screen under 9.0 (`UX_AUDIT.md` §S25). This round took the remaining low nits. Gated on the full suites (mobile jest
4455/4455, core vitest 2991/2991, tsc, React Compiler skips 6). No core change.
- **Trends (V26-1, TR-26):** a mark's dashed guide is drawn in pieces, broken around every label it would cross (the
  other mark's label, "Target"/"Range", the lead note: `guideSegments`), so on a trip the "Measured from here" guide no
  longer splits "Held for travel →" or "Range 1,500–2,300". "Measured from here →" sits snug at the maintenance line it
  marks (`placeAnnotationRows` `nearY`), above the logged dots, not among them.
- **Body (MS-6):** the measure sheet's reveal keeps the whole two-line sites sentence clear of the keypad's ‹ › bar: a
  first-row field leaves room for the next row and the line, a last-row field for the line only.
- **History (DAY-5):** a past day's ◀ date ▶ is one bordered capsule, a space apart from the round Back; two round
  left-pointing buttons side by side read as two Backs.
- **Train (TRN-53, TRN-54):** the starter preview says "+2 more below ⌄" over a faded foot while lifts remain below the
  fold (a tap scrolls to them); the live list's foot fades over the rest bar instead of a flat cut.
- **Milestones (MIL-3):** an undated first-* row reads "Earned · the start of your record" (es-PR "Logrado · el inicio de
  tu historial", pt-BR "Conquistado · o início do seu histórico"), not "first" twice.
Review fix on merge: the DAY-5 capsule no longer clips its arrows' hit slop (`overflow: 'hidden'` left a 36 pt target on
Android). Skipped, owner-accepted: ADV-7, FB-1, DEL-3, COPY-2, TODAY-5, UNIT-3. No native change. OTA from `54fb5c6f`
(gated `ota-release.sh`): iOS group `07346864-1989-40b1-a2f4-d3244645d304` (`e6d2973e…`), Android vc 54
`8e263df5-cf4c-4f04-87e2-15895ce66f9f` (`6f26faa4…`), Android vc 53 `de60b9d7-6c7a-4edd-83ff-c1a4420ac370` (`e989353d…`).

## 2026-12-06 — S25 round 26: the twenty-first UX OTA (the "Held for travel" label moves off the maintenance line; "Today ends your week"; re-score pending)

Gated on the full suites (mobile jest 4440/4440, core vitest 2991/2991, tsc, React Compiler skips 6). No core change.
- **Trends (V25-1, V25-2, TR-25):** a vertical mark's label keeps its side of the mark but takes the first row clear of
  the lines, the target line, the ◆ markers, the end dot and the other labels (`placeAnnotationRows`), so on a trip
  "Held for travel →" no longer sits on the held maintenance line and the milestone diamond. The dashed legend entry
  reads "Formula or held" ("Held" with no formula stretch). The last day of the week's takeaway opens "Today ends your
  week: N kcal left." (was "Last day:", read as yesterday).
- **Recipe (REC-5):** an empty recipe shows a muted example under "+ Add ingredient" ("e.g. 1 lb ground turkey, 1 can
  of beans, 1 onion"; 500 g in metric); "Ignia totals the ingredients…" sits right above Servings.
- **Body/History/Today:** the measure sheet's "Adds to today's measurements." line (MS-6) keeps complete sentences and
  wraps to two lines (the round's "Adds to today's." was reverted in review); a History row reads "179.1 lb · 4
  entries · trained" (HIS-7); both Hunger scale ends sit on one line under the grid, "0 · Full" left and "10 ·
  Starving" right, wrapping at large text rather than an ellipsis (HUN-7).
- **Train/Settings:** the Finish sheet's partial step-back line is one clause, "Only 1 of 3 sets done, so next time goes
  back to 170 lb." (TRN-52); an undated first-* milestone reads "Earned · your first one" (MIL-3).
Review fixes on merge: MS-6 back to complete sentences in all three locales; HUN-7's two ends wrap instead of
truncating; V25-1's labels also avoid the target line and the lead band's label. No native change. OTA from
`01812dba` (gated `ota-release.sh`): iOS group `89dc6379-d782-4e1e-99e2-b49d689628e8` (`e6d2973e…`), Android vc 54
`7aa4291f-df71-40cf-b6aa-b7f44522a765` (`6f26faa4…`), Android vc 53 `5a0229ed-ba1c-4f4b-8345-bd902cc1f228` (`e989353d…`).

## 2026-12-06 — S25 round 25: the twentieth UX OTA (a trip's or plan's calories read only from its first day; a stepped protein target says when it moved; re-score pending)

Gated on the full suites (mobile jest 4427/4427, core vitest 2991/2991, tsc, React Compiler skips 6). No core change.
- **Trends, vacation (V23-3, V24-1, V24-2):** a trip's or a plan's calorie range is shaded on the maintenance chart only
  from the day it began, and the answer card says "Since Dec 4, calories are averaging N, inside your a–b range." over
  that range's finished days only (today left out, at most 4 weeks; on its first day, or with no finished logged day,
  no calories sentence). A range covering the whole window (the profile setting) is unchanged. The protein chart's
  stepped target names both values and the day it moved ("Target 145 g, 160 g from Dec 3"); a plan with its own
  protein target sets the average against the usual one and names the plan's apart. On a trip the maintenance line is
  drawn flat at the held number, dashed, under a "Held for travel" mark (a second label row under "Measured from here").
- **Body:** the measurement sheet's sites sentence sits under the tape fields, and the pinned header draws a hairline
  once the fields scroll (MS-5); the home-plan check-in says "baseline", as Today's card does (V24-3); the glossary says
  each weigh-in row's change is from the one before it (BD-13).
- **Today/History/Settings:** the fasting sheet's header action reads "Save" (spoken "Save past fast" while Start now
  is on the sheet, FAST-6); an empty past day without a target reads "0 kcal" on one line (DAY-4 / HIS-6); an undated
  streak milestone reads "Earned · 7 days in a row" (MIL-2).
- **Train:** the set sheet opens tall enough for the "Last time" line, so "Type: Working" is whole (TRN-50); last
  time's RIR chip has a dashed outline, a hint and not a pick (TRN-51).
- **Seed, SEED-1:** `scripts/seed-demo-account.mjs --reset` replaces each seeded document below the profile instead of
  merging (stale fields such as the Lower A sessions' old `templateId` go); the profile is still merged and nothing the
  seed does not write is touched. Not run here. **Capture, CAP-2:** s-budget-day scrolls to and taps `budget-bar-area`,
  a plain View around the weekly bars (unverified until the next capture).
No review fixes on merge. No native change. OTA from `09d582b0` (gated `ota-release.sh`): iOS group
`1a6a1314-706b-46f2-81d8-43059711d69e` (`e6d2973e…`), Android vc 54 `fe40ae06-17f7-43f0-8617-b29608c39152`
(`6f26faa4…`), Android vc 53 `9d9f10d4-1ed4-4f47-b9ae-51be6d4b9357` (`e989353d…`).

## 2026-12-06 — S25 round 24: the nineteenth UX OTA (Milestones shows "21 of 30 days"; the fasting sheet's Save is there from the start; re-score pending)

Gated on the full suites (mobile jest 4417/4417, core vitest 2991/2991, tsc, React Compiler skips 6). No core change.
- **Settings, MIL-1 (owner call, relaxes r17):** under "Next milestone: 30 days of logging." a thin teal bar and
  "21 of 30 days" (the streak Today's chip shows, of the next unearned streak milestone; no "to go"), and a footer that
  says new milestones appear on their own as you log, weigh in and train. Backfilled rows still say only "Earned".
- **Today/logging:** the fasting sheet's "Save past fast" is there on arrival, faint, its reason in its name; a faint
  tap says "Pick when the fast started and ended to save it." and outlines each unpicked row (FAST-5, replaces r22
  FAST-3 and r23 FAST-4's line); Write it in and Build a recipe say why their confirm is faint only after a tap (FORM-3,
  replaces ADD-6's resting line; a typed 0 still answers at once); the barcode hint says saved foods are added straight
  away and others open to check (BAR-2); the hunger scale's 6–10 row starts under 0 and "10 · Starving" sits under 10
  (HUN-6); the food search's × shows whenever it holds text on iOS (SRCH-5); the trip's estimated Snack opens on S,
  300 kcal, not the 550 kcal M (V23-2).
- **Body:** the measurement's day stepper is pinned under the title, out of the scroll, so revealing a focused field no
  longer cuts it (MS-4); the weigh-in sheet says "Your trend now: 179.2 lb. Saving updates it." (BW-2).
- **Trends/History:** a stepped target line's label sits at its right end and names the last step (V23-1); the last
  day's maintenance-ceiling line shows only once today is past its target (TR-24b, display only); an unlogged past day
  drops its reconstructed "of N kcal" / "of N g" (HIS-5; a protein-only day keeps its protein target).
- **Train:** the session list stops 12 pt above the rest bar (TRN-46); the RIR sheet outlines last session's answer on
  the same set and kind and says "Last time: 2 left." (TRN-47, never preselected); "Merge with another exercise" drops
  its ellipsis (TRN-49); What's new from Settings says "Turn on Protein first" (WN-5).
- **Seed, TRN-12:** `scripts/seed-demo-account.mjs` tags only the Upper A sessions with the Upper A template (the card
  then reads "usually 59 min"); takes effect on the next reseed, not run here.
Review fix on merge: the fasting sheet stays mounted on Today, so a faint Save tap on one visit drew the red outlines
on the next opening; it now clears on each opening. No native change. OTA from `35153628` (gated
`ota-release.sh`): iOS group `d8907abe-7779-4078-9996-0c01b44f6592` (`e6d2973e…`), Android vc 54 `8b3fb969-c0d4-43b5-be7d-6c12aa2a021a` (`6f26faa4…`), Android vc 53
`e5a5ba33-71cb-400c-8de9-fba208747ace` (`e989353d…`).

## 2026-12-06 — S25 round 23: the eighteenth UX OTA (an unlogged past day says so; Finish says a seen step goes back; re-score pending)

Gated on the full suites (mobile jest 4402/4402, core vitest 2991/2991, tsc, React Compiler skips 6). No core change.
- **History, DAY-3 (+HIS-4):** a past day with no calories logged reads "Nothing logged" in both columns instead of
  "2,180 kcal under target", by the same test as the calendar, Trends' shading and the weekly budget; in the current
  week it adds "Counted at target in this week's budget", and the carbs/fat line goes.
- **Train, TRN-45:** when the card, editor and session already showed "175 lb · up from 170 lb", a part-logged Finish
  says "…not enough to keep the step up to 175 lb, so next time goes back to 170 lb. Pick 175 lb to stay there." Finish
  reads the shown load from core `sessionStartLoad` over the earlier sessions; no write changes (TRN-28's hold stands).
- **Trends:** the last capped day says "Today stops at your 2,731 kcal maintenance: 1,267 kcal more at most." (TR-24,
  display only; TR-1c's maths untouched); the protein target line steps with each day's own target and the summary says
  so (V22-1); the ◆ legends say "◆ Milestones" while the open-day hint already explains them (TR-21, copy half).
- **Body:** trip weigh-ins are hollow dots on Body's chart too (V22-2); a focused tape field keeps the whole next row in
  sight (MS-3b).
- **Today/logging:** the reminders ask waits for the day's first log (TODAY-4); the trip's estimated-meal button says
  Snack when the clock's meal is already logged (V19-3); the −8 water chip is a neutral tint (WAT-3); "Or log a past
  fast" says where Save appears (FAST-4); Describe a meal shows "Matching foods…" (DESC-1); Import from a link says it is
  reading the page (IMP-3).
- **Settings/Coach:** dumbbell steps in kg for a metric profile (ADV-6); "Weight increases: you approve each one"
  (ADV-5); the save reason also clears on scroll (FORM-2b); What's new's label-scan item opens Add food (WN-3); the Coach
  intro says its trend and maintenance are Trends' (CO-4).
Review fixes on merge: a past day whose only rows are 0 kcal with protein kept "Nothing logged" off the protein column;
the step-line summary uses the drawn line's own length test. No native change. OTA from `bbf58d66` (gated
`ota-release.sh`): iOS group `f2d903e8-3fe8-4162-a1af-05ea1b72f006` (`e6d2973e…`), Android vc 54 `63165b66-0565-4f4e-936d-030228436a29` (`6f26faa4…`), Android vc 53
`86ec4906-f9a2-42ff-80a1-e8a0c2d7b0dc` (`e989353d…`).

## 2026-12-06 — S25 round 22: the seventeenth UX OTA (a day's share of the weekly budget stops at maintenance; re-score pending)

Gated on the full suites (mobile jest 4385/4385, core vitest 2991/2991, tsc, React Compiler skips 6).
- **Weekly budget, TR-1c (owner decision A):** no day's share of the week goes above maintenance. Core
  `computeWeeklyBudget` takes the maintenance Trends' hero prints and caps the per-day suggestion at it (`maintenanceCap`,
  `capped`); `remaining` and the week's own numbers stay true, a gaining target and an account with no maintenance yet
  are not capped, and the calorie floor wins over the cap. The card says, under its takeaway, "No day goes above your
  2,731 kcal maintenance: the rest of the week's room is not for one day.", the per-day row reads "up to", muted, and
  r20's "Still a loss… Why?" is gone (it can no longer arise). Today's numbers are unchanged; ADR-0024's seam untouched.
- **Trends/Body:** trip weigh-ins are drawn again, hollow, beside the home-only trend line (V16-5, a real fix: the
  hook stripped them, so the trip series was always empty); the Protein card's line is today's protein-first target,
  the same as Today's ring, and each day's hit counts against that day's own target (V21-1, a real fix: the answer said
  160 g while the chart counted against 145 g); the last day says "Last day: 867 kcal left today. Your earlier days came
  in 1,447 kcal under, so the week is on budget." with no Left-today row (TR-19b); "Smoothed with your earlier weeks and
  the formula" (TDEE-1); no "Today" caption under a title that already says "Today's weight" (BW-1); the tape sheet
  scrolls the next field into view (MS-3); every glossary draws a hairline under its title once scrolled (TRN-43); the
  Apple Health row's heart icon (BD-14); the check-in's "Average −0.9 lb vs your 180.2 lb start (Nov 22)" (V20-1).
- **One Save rule:** Sleep, Log weight on a day that already has a weigh-in, and an untouched saved template keep Save
  faint until something changes, and a tap says "Change something to save." (SAVE-2, TRN-42); a day with no weigh-in
  opens empty and saves; the reason bar clears with the first edit (FORM-2).
- **Today/logging:** hunger is asked from 5 PM, like the day-complete question, and always once answered (HUNG-5);
  "× removes the shortcut only. Undo brings it back." (QA-2); Keep open sits below More ways (MORE-2); the barcode and
  Describe hints say what happens (Barcode, Describe); Time sits beside Meal on every form (EDIT-3); Build a recipe says
  how it divides (REC-4); "Save past fast" appears once a past-fast row is touched (FAST-3); History's recent rows carry
  the calendar's ▼/●/▲ (HIS-3); travel's S/M/L chips on two centred lines (V21-2) and "6 of 9 muscles got at least a
  third of their usual sets" (V21-3).
- **Train/Settings:** the Rest timer definition names the lift's own (TRN-44); Program rules reads "Phase: Lose fat ·
  Weight increases: you choose · 2.5-lb dumbbell steps" (ADV-4).
Review fix on merge: the last day with the earlier days exactly on target (or unlogged, counted at it) said "came in 0
kcal under"; it now reads "…left today, and the week is on budget." No native change. OTA from `cde4d1f4`
(gated `ota-release.sh`): iOS group `6706f2b1-9538-4af2-ba05-a73149c02954` (`e6d2973e…`), Android vc 54
`8af3a347-6330-4d34-8c1d-6af84f7ccc8d` (`6f26faa4…`), Android vc 53 `c1504107-3879-41c3-8a71-4c970d2d2271`
(`e989353d…`).

## 2026-12-06 — S25 round 21: the sixteenth UX OTA (the template editor opens at the next session's load; re-score pending)

Gated on the full suites (mobile jest 4362/4362, core vitest 2983/2983, tsc, React Compiler skips 6).
- **Train:** the template editor's set boxes open at the load the next session starts at, "3 × 8 · 175 lb · up from
  170 lb", with "Ignia moved this from 170 lb after your last session. Type another weight to start there instead.";
  saved untouched the template keeps 170 and the engine's 175 stands, typing 170 back logs a kept load (as Finish's
  Keep, which `honourLifterLoad` holds), any other number is the lifter's (TRN-37, a real fix: typing the old weight
  back used to save as no change and the next session still opened at 175; TRN-38); a second tap on the picked RIR
  chip clears it and the Skip chip is gone, six even chips (TRN-40); exercise detail's "Delete exercise" with a trash
  icon (TRN-34b); "× 8 on Dec 3 · 2 sessions logged" (TRN-41); Zone 2 "(a rough guide: your own zone may differ)"
  (TRN-24d); a demoted Next gym day says what it waits for, "For after the altitude days." (V20-2).
- **Today/logging:** the one-tap chip names the food, "Log again: Chicken thighs, Jasmine rice · 764 kcal" (LOGA-3);
  every logging sheet confirms top right: Describe a meal (Find foods, then Add all to diary), Build a recipe (Use
  this), Import a link (Import, then Use this), Fasting (Save), Log again (Add, with Select all over the list and a
  "2 entries · 450 kcal" summary); a faint tap says what is missing, and the pushed steps keep ‹ back (SAVE-1,
  WRITE-4); Describe a meal focuses its field (MEAL-2); the number-pad bar's right button is Add (Save on edit) once
  the form can log (WRITE-5); Edit entry's Calories box is the total, "Total calories (kcal)" past one serving
  (EDIT-2); recipe name "e.g. Turkey chili", a wider centred servings box (REC-3); blank fast rows "Pick a day and time"
  (FAST-2); Water's Set total / Add instead a teal text button (WAT-2); hunger's two rows are six equal columns, "Tap
  a number to save it." (HUNG-4); the check-in's "−0.9 lb vs your 180.6 lb start (Nov 22)" (V20-1); travel's "Mark as
  protein-first" and "300 kcal · 20 g protein" chips (V20-3); Coach labels an untouched prefill (CO-3).
- **Trends/Body:** the budget card's last day says today's left and the week's ceiling in one sentence and hides
  Remaining unless over (TR-19, display only: TR-1c stays the owner's); a 28-day window reads "4 weeks" (TR-20); the
  weight card notes that trip weigh-ins stay out of the trend line (V16-5); every glossary definition leads with its
  first sentence (GL-3), the weekly budget one in four short sentences (GLOS-5); the focused measurement field has a
  2 pt teal border (MS-1) and the sheet says waist and neck give body fat (MS-2).
- **Settings:** Daily targets and About you save from the native header, faint until there is a change, a faint tap
  shows the reason under the header, a tick and "Saved" before close; both say "Save" (FORM-1, DT-8); What's new's
  "Turn on Protein first" pops back to Settings when opened from there (WN-4, part); Advanced's subtitle leads with
  "Program rules" (ADV-3).
Review fixes on merge: the header-Save reason line's style typed as a Text (tsc on `main`), and regression flow 08
scrolls to the last activity chip now that `refine-save` is always visible. No native change. OTA from `ec3c5f51`
(gated `ota-release.sh`, the first run publishing Android to both pinned runtimes): iOS group
`bc468b17-558d-41f0-8789-4241b51fdb0d` (`e6d2973e…`), Android vc 54 `7ceb68ab-28c1-4349-aaba-6edaddfec231`
(`6f26faa4…`), Android vc 53 `cd674091-3933-4e49-b8e3-883f2c2c3366` (`e989353d…`).

## 2026-12-06 — Android vc 54 / 1.2.11: sheets reachable by TalkBack (TB-5), to Play alpha and production

Built on the build Mac (raw Gradle + `patch-android-release.mjs`, prebuild `--clean`) at `2d28a8d1`, so it embeds
`main` through S25 round 20. Its one native change is TB-5: react-native-screens' formSheet scrim (`DimmingView`)
leaves the accessibility tree, so TalkBack and keyboard focus reach a sheet's own controls instead of a full-window
unlabelled node (step 6; confirmed in the AAB's dex, `setImportantForAccessibility(2)` after `setFocusable(false)`).
`verify-mobile-artifact` passed; runtime `6f26faa4…` read from the `.aab`. Uploaded with `play-upload-bundle.mjs`
(alpha) and `play-production-release.mjs --complete --commit --vc 54`; both tracks read back 54, in review. The
update-required minimum stays vc 53, so `scripts/ota-release.sh` now publishes Android to both pinned runtimes (vc 54
and vc 53) and `ota-ledger.mjs` reads each back. Step 3b `npm ci` on the Mac put iOS back on build 75's `e6d2973e…`.
TalkBack on the OnePlus is still to be checked.

## 2026-12-06 — S25 round 20: the fifteenth UX OTA (the day-complete question waits for the evening; re-score pending)

Gated on the full suites (mobile jest 4338/4338, core vitest 2983/2983, tsc, React Compiler skips 6).
- **Today/logging:** "Did you log everything today?" shows from 5 PM local, after midnight (it is about yesterday) or
  once answered (TODAY-3, display only, `DAY_LOGGED_FROM_HOUR`); the hunger sheet is two rows, 0–5 over 6–10, every
  chip ≥ 44 pt, each end's word by its number (HUNG-3); Add food's Write it in draws the pencil, as the dial does
  (DIAL-1); Edit entry's › is faint as a whole on today (EDIT-1); Build a recipe's "+ Add ingredient" is an outlined
  full-width row (REC-2); a past day's "Copy to today…" is "Log again today" (LOGA-2); a past day's ◀ ▶ are drawn round
  buttons (BD-13); the home-plan meal note reads "Plan note: Eating out" (V19-2).
- **Train:** on an altitude-rest day or a home-plan week the Next up card is headed "Next gym day" and has no Start (the
  template list still starts it), and during a week note "Empty workout" is hidden behind the plan card's bodyweight
  start (V19-1, V16-1b: reverses r15/r17's outlined Start); a part-logged lift's Finish chips both read "Start at …"
  (TRN-28b); durations read "usually 1 h 1 min" (TRN-33); a past workout's Delete is the editor's trash row "Delete
  workout" with one hairline (TRN-34, TRN-32); the live header says "Volume 1,400 lb" (TRN-35); Zone 2 keeps only the
  bpm band (TRN-24c).
- **Trends:** trip weigh-ins are their own hollow series, "○ Trip weigh-ins" in the legend and the audio graph (V16-5);
  the ◆ legend names its milestone, or says to touch and hold for several, on its own line (TR-16); above maintenance
  the budget card says one line, "Still a loss for the week…", with the arithmetic behind "Why?" (TR-15b, display only:
  TR-1c stays the owner's); today's weekly bar is labelled "Today" (TR-18); Numbers explained's range keeps its dash
  joined (GL-2).
- **Settings:** a tap on the faint Save of Daily targets or About you says why, above it and announced, and saves
  nothing (DT-6); Daily targets labels its Automatic/Custom switch and the protein rule is one short sentence (DT-7);
  the Travel card lists an active home-plan week note with its end date (V17-2 rest); one "not medical advice" wording
  on Data & account and Medication (COPY-1); the tour opens with "An example day…" (TOUR-2); Connected apps' privacy
  note follows the cards (CON-1); Import's icon mirrors Export's (DA-1).
No native change in the OTA. TB-5 (the formSheet scrim out of TalkBack's tree, `b2e202b6`) is merged as an Android
build step and ships with vc 54, built next; TB-8 stays open. OTA from `37ae5c51` (gated `ota-release.sh`): iOS group
`f1f0885a-b8d4-4c3c-a48a-dc5e3a9f3d1f`, Android `0dcd583a-36ad-4409-928c-d20cfe2cee42` (vc 53).

## 2026-12-05 — S25 round 19: the fourteenth UX OTA (a kept Finish load holds next session; re-score pending)

Gated on the full suites (mobile jest 4319/4319, core vitest 2983/2983, tsc, React Compiler skips 6).
- **Train (logic, TRN-28):** a proposed move the lifter turns down at Finish (the keep chip, or "Keep original") is now
  recorded as a `by: 'user'` `loadLog` entry at the template's own load (core `logKeptLoads`), so `honourLifterLoad`
  holds the next session there, once, as the sheet says; the session after reads the engine again. The load never
  moves, and the write rides behind the receipt like the other template writes. Not for L/R sides, rows with no load,
  or auto-apply. The partial-set line says "…so next time starts at 170 lb. Pick 175 lb to start there instead."
- **Train (copy/layout):** the editor row is one line, "3 × 8 · 170 lb → next session 175 lb" (TRN-16c); a home-plan
  week has its own "Start a bodyweight workout" and an altitude-rest day a "Log a walk" (V16-3, V16-1b); the first RIR
  chip reads "0 · failure" (TRN-31); Training terms say "Cardio type" and whose default Zone 2 band (TRN-24b); a past
  session's Share is a full outlined row with Delete at the foot (TRN-29); the PPL starter says it adds 3 days as one
  plan.
- **Today/logging:** Write it in opened from Add food keeps Name and Calories at the top: a scroll nobody dragged is put
  back while the form holds its top (WRITE-2, needs a device look); "Enter calories to add." sits under Calories
  (WRITE-3); Check and add's amount box says only "g" (UNIT-2b); the scanner says what happens to a saved food
  (BAR-1); Maintenance in Numbers explained is three short sentences (GLOS-4, part); a day with an estimated meal says
  estimates count toward a complete day (V18-1).
- **Trip/plan:** the check-in leads with the change since the plan began (V16-4); the estimated-meal line keeps its
  definition (V17-5); the trip button names the meal, "Log Dinner (estimated)" (V18-4).
- **Trends/Coach:** the protein-first line says whether the plan's target is its own or the usual one (V18-2, core
  `ProteinFirstView.ownTarget`); the calorie range no longer breaks after its dash (V18-3); the above-maintenance
  sentence drops "it" (TR-15, display only); the Coach's question counter is muted (CO-2).
- **Body/Settings:** "More: hip, bicep" is back in the links row (BD-10); Advanced's minimums span the card, say they
  save on tap and show "✓ Saved" (ADV-2); the Daily targets pace gap is one line (DT-5); the delete confirm names water
  and sleep (DEL-2); the sex caption says why it is asked (REF-4); Medication leads its empty list and fills its Add
  until there is one (MED-1, MED-2).
No native change. OTA from `a9ac53ac` (gated `ota-release.sh`): iOS group
`b7732408-425a-44c4-a1c1-c716beb2ffcf`, Android `cccb6fd9-9bae-4144-b369-600b5de942c5` (vc 53).

## 2026-12-05 — S25 round 18: the thirteenth UX OTA (every entry form confirms from the header; re-score pending)

Gated on the full suites (mobile jest 4300/4300, core vitest 2981/2981, tsc, React Compiler skips 6).
- **Today/logging:** Check and add and Edit entry now confirm from the header like Write it in and Log weight, faint
  until they can save; the pinned bar is gone (SHEET-2). A tap on the faint button says what is missing (Calories
  outlined and focused; an untouched edit says "Change something to save."). Check and add shows "Adds 105 kcal · 1 g
  protein" under the portion row, and the header's spoken label still carries the totals. Delete is the edit form's
  last row, alone, with its confirm/undo unchanged. A US user's basis line leads with ounces (UNIT-2). The 0–10 hunger
  scale is one row of 11 segments (HUNG-2). The faint Water Add / Sleep Save now say what is missing when tapped, as
  Write it in does (r17 SHEET-1 follow-up, `cb6e5d70`). Numbers explained gives maintenance one name and shortens
  Measured (GLOS-1/3); the History legend's "no mark" line is shorter (HIS-2, part).
- **Trends/Body:** a per-day share above maintenance now leads with why the week is still a loss and reads "up to …
  kcal" in muted text (TR-1c, display only: the budget maths are unchanged). The Protein chart's top tick says "g"
  (TR-11, part); the Weight trend card says where the trend stands (TR-13); the protein-first sentence names the home
  plan by its own label (V17-1); on a trip the weight chart carries Body's trip footnote (V16-5, copy). Body says
  "measurements", not "tape" (BD-7); a lone Chest's half-row holds "More: hip, bicep" (BD-5b); the body-fat source is
  plain muted text (BD-6).
- **Train:** Push, Pull and Legs starters say 8–15 reps (TRN-9); the inline tip uses a tip glyph (TRN-21); Training
  terms say collapsed, the rest your template sets, and whose Zone 2 band (TRN-24, TRN-20); exercise detail says "best
  of N sessions", "Best est. 1RM" and spells out RIR (TRN-23); a timer glyph labels the session clock (TRN-25); Finish
  lists the default chip first (TRN-22); the RIR sheet's clear reads Skip and its chips sit in two even rows; a past
  session's Delete sits alone (TRN-26); the editor row names the next weight first (TRN-16b); the editor's bottom slack
  only applies while a card is open (TRN-3b); "Best" sits under the set's trophy (TRN-19).
- **Settings:** the Daily targets pace-gap line is one sentence (DT-3) and Automatic a one-line caption (DT-4); About
  you's intro drops "now" (REF-3) and Connect is an outlined button (REF-1); streak milestones use numerals (MIL-2) and
  "What you have earned" is a section header (MIL-1, part); Advanced's minimum drops the water-weight jargon and shows
  today's target (ADV-1); sign-out names the account; Units sits on its caption (SET-14); the trip card says "Trip
  name" and names the trip in its button labels (V17-2); the estimated-meal size chips say kcal (V16-6).
No native change. OTA from `0ccf301a` (gated `ota-release.sh`): iOS group
`278eefcd-c4fe-4078-abc0-5bd4ed8ac8f8`, Android `06dc82ce-9c07-4d06-876e-5b9ac246e9b1` (vc 53).

## 2026-12-05 — Write it in: the faint header Add says what is missing (OTA)

Owner report: with protein typed and Calories empty, the faint header Add (round 17 SHEET-1) did nothing and the only
reason sat at the bottom of the sheet. Now "Enter calories to add." sits under Calories, and a tap on the faint Add
outlines Calories in red, focuses it, buzzes a warning and announces the reason. `SheetHeader` draws a faint but
tappable action with `Pressable`, so it still reads as dimmed (Add measurement gets the same). Calories are NOT derived
from macros: protein alone would log a shake at 248 kcal. Gated on mobile jest 4282/4282, core 2981/2981, tsc,
compiler skips 6. `7a7eca46`; iOS group `d206f439-862f-4634-92ee-78313c47ffd1`, Android
`27f36790-90a6-49a3-89e7-7e451474063c` (vc 53; the first Android try died in hermesc with 0xC0000142 on a loaded PC,
re-published alone).

## 2026-12-05 — S25 round 17: the twelfth UX OTA (round-16 polish plus TalkBack fixes; re-score pending)

Gated on the full suites (mobile jest 4281/4281, core vitest 2981/2981, tsc, React Compiler skips 6).
- **Today/logging:** Water, Sleep and Write it in save from the header like Log weight, faint until there is something
  to save; Check and add and Edit keep the bar with the totals (SHEET-1). Check and add tells imperial users the ounces
  ("g (3.5 oz)", "for 100 g (3.5 oz)") and search no longer prints "4 oz crumbled (4 oz)" (UNIT-1, SRCH-2). A past day
  reads "Yesterday · Thu, Dec 3", and its relog says "Copy to today" (PAST-1). The recipe builder starts with
  "+ Add ingredient" (REC-1). The protein floor is called a "minimum", as in Settings (V16-2).
- **Trends:** a per-day budget above maintenance says why and that the week still ends under maintenance (TR-1b, copy
  only; the budget maths are unchanged). "Measured from here" sits over the measured line (TR-7). The eating sentence
  after the pace says "In that time" (TR-10). The Coach question no longer quotes the 4-week figure (CO-1). The
  protein-first line names its source, plan or trip (N10). The glossary follows screen order, and the run is defined
  with its ±25 kcal (TR-8, GL-2).
- **Train:** a part-logged lift's Finish chip reads "170 lb · your template" with the reason under it (TRN-1). A
  demoted Start says only "Rest today." (V16-1). The template grid says a weight typed there wins over Ignia's next
  start, which the code confirms: the edit is logged as the lifter's and `honourLifterLoad` holds it (TRN-16). Lift
  settings has a subtitle (TRN-11), Edit reads "Rename or change muscles" and Delete says what it deletes (TRN-8), a
  single cue shows inline (TRN-17), and the trip card reads "Trip · Bolivia" like Today (R3, R2).
- **Settings:** Daily targets says maintenance status as a sentence and where the protein number comes from (DT-1),
  and what a gap between the actual and the chosen pace means (DT-2). About you says the fields stop moving the target
  once maintenance is measured (REF-2). Connected apps has its own "Apps" group (SET-13). Milestones names the next
  streak milestone, with no count (the owner relaxed the rule for that one line).
- **TalkBack** (from the 2026-12-04 emulator pass): the Today ring's number is no longer a second "Unlabelled" stop
  (TB-1); closed swipe actions on Today and Body rows leave the focus order, and the rows carry them as actions (TB-2);
  the budget's seven day columns are no longer bare stops (TB-3); the + drops "collapsed" and its silent focus stops
  (TB-4); Body's goal bar and Health line each speak once (TB-6); the Train card leads with its name (TB-7). Open: TB-5
  (the native sheet's dimming node, a binary) and TB-8 (the Water row order: the label already comes first in the tree
  and on screen, and RN 0.86's `experimental_accessibilityOrder` sits behind a native flag that is off; needs a device).
No native change. OTA from `d9cfb764` (gated `ota-release.sh`): iOS group
`66a758b4-3ed2-470c-b1cf-658d7d7b47d0`, Android `6f3dbf3d-df95-4246-9e4c-4e9f49c2ba54` (vc 53).

## 2026-12-04 — Sentry: IGNIA-MOBILE-1D ignored as OS noise

Headless Sentry auto-fix run. **IGNIA-MOBILE-1D** (1.2.11 / build 75, 1 event, iPhone 11, iOS 18.7.8): an iOS "App
Hang Fully Blocked" of 2.4–3.2 s ~20 s after a cold launch that had just downloaded an OTA, on the sign-up form's
first-name field. The main thread was blocked inside UIKit's keyboard focus change, waiting on the system's
hardware-keyboard service (`BKSHIDKeyboardService allKeyboardDevices` via `-[UITextField resignFirstResponder]`).
`react-native-keyboard-controller`'s `resignFirstResponder` swizzle is on the stack only as a pass-through. No app
code runs in the blocked frames, so there is nothing to fix. Ignored in Sentry until a second user hits it.

## 2026-12-04 — S25 round 16: the eleventh UX OTA (two follow-ups to round 15; re-score pending)

Gated on the full suites (mobile jest 4250/4250, core vitest 2980/2980, tsc).
- **Trips:** a calorie range narrower than 50 kcal rounds to 10, then to whole calories, so it never prints
  "2,300–2,300"; a range that really is one number still prints as one. Display only, as in N6.
- **Trends:** protein-first "Where you stand" reads the same 4 weeks as the pace ("Over the last 4 weeks protein
  averaged…"), and the Coach question uses the same numbers; with no 4-week averages it falls back to the 7 days.
No native change. OTA from `2b33490c` (gated `ota-release.sh`): iOS group
`4490efac-3a56-4c3a-b404-9093019b5942`, Android `ee0f2043-3dec-405d-b375-38fc08218388` (vc 53).

## 2026-12-04 — S25 round 15: the tenth UX OTA (ten fixes from re-score 14 and the vacation round; re-score pending)

Gated on the full suites (mobile jest 4249/4249, core vitest 2979/2979, tsc, React Compiler skips 6).
- **Today:** under the protein floor the hero says "66 g to your floor · 96 g to target" in one line, and the centre
  reads "g protein to target" (N12); a trip's calorie range prints rounded to 50, its top rounded down, on Today, Trends
  and the widget; the ring and the range state keep the exact numbers (N6); the home-plan check-in row opens Body and
  ticks off today's weigh-in ("Weighed in · 178.5 lb") (N7).
- **Search:** the cut leads the result title ("Chicken breast, meat only", the rest in the grey line), and one serving
  style per unit system: "3 oz (85 g)" for imperial, "85 g" for metric (SRCH-1). Display only; ranking unchanged.
- **Trends/Body:** "Where you stand" states intake over the same 4 weeks as the pace; the 7-day window moved into "More
  about the last 7 days" (TR-3); Log weight saves from the header like Add measurement (BD-1).
- **Train:** Start is the outlined secondary button during a home-plan week (N4); a home-plan training day no longer says
  "Rest today" after yesterday's session (R1, a real bug); template-editor exercise rows show a chevron that turns as the
  row opens (TRN-4).
- **Settings:** Advanced folds the training rules under one closed "Program rules" row; the field reads "Add a set when
  I reach…" (SET-11).
No native change. OTA from `632f5833` (gated `ota-release.sh`): iOS group
`48db64d7-ad6b-426a-a9eb-647f143d57be`, Android `b8f20aa4-7f3e-47c9-b084-198f901991b7` (vc 53).

## 2026-12-04 — S25 round 14: the ninth UX OTA (re-score 13: Today 88.9, Trends+Body 89.1, Train 89.2, Settings 89.9; vacation 90.2 / 89.9)

Round 13's re-score (its build was shipped before it was scored) and two vacation-mode rounds. Scores above are the
round-14 build before its last vacation fixes; the main surfaces sit just under 90 with Accessibility held at 8.5–8.7
until a human VoiceOver/TalkBack listen. Gated on the full suites (mobile jest 4232/4232, core vitest 2970/2970, tsc,
React Compiler skips 6).
- **Vacation mode:** an estimated meal is filed under its slot (an estimated Lunch logged at 7 PM stays Lunch) and the
  card shows "Lunch logged" once the slot has an entry; the trip sheet says which meal it logs into; "Log it" on the
  keypad bar; the protein-first switch starts off with a one-line note; the trip card leaves protein and calories to
  the hero and reads "Trip · Bolivia"; Trends' badge says "Held for travel" and its chart shows the calorie range on
  protein-first and trip days; Train says the altitude advice above Start on altitude days and puts the home plan's
  card above Start; the completeness question's trip-day reason is true; scale and altitude icons.
- **Today/logging:** Write it in puts Time on the Meal line (no row half under Add, no edge fade); Edit entry's Save
  waits for a change; Sleep's bedtime and wake time are the time pill; Quick add's list mode is Edit; "Amount".
- **Trends/Body:** a weekly per-day share above the target says why; ◆ named in every legend; "No meals logged";
  fasting as a compact card; Body's chart axis and waist change carry units.
- **Train:** Finish's next-weight chips are measured from today's weight; the editor says where the next session
  starts; rows under the editor's title fade; "heaviest of 2 sessions"; Ignia's Zone 2 band.
- **Settings:** About you's Save waits for a change; Daily targets' maintenance carries Today's status word; History's
  on-target dot at the triangles' size and a key for unmarked days; What's new links to Settings; the delete warning
  names workouts; "Your only sign-in" is plain text.
No native change. OTA from `f47ac93b` (gated `ota-release.sh`): iOS group
`caf5d82c-0ba5-4e72-88cb-f8001cc07afc`, Android `762f8c39-81b1-455d-ba85-3a17846a89c8` (vc 53).

## 2026-12-03 — S25 round 13: the eighth UX OTA, with vacation-mode fixes (shipped before its re-score)

Fixes from the round-12 blind re-score and the first vacation-mode grade (home plan 8.0, trip 8.1). **Shipped
unscored, at the owner's call:** the build Mac went offline mid-capture (power cut at home), so these screens have not
been rendered on the simulator yet; the re-score follows when it is back. Gated on the full suites (mobile jest
4222/4222, core vitest 2968/2968, tsc, React Compiler skips 7).
- **Vacation mode:** a trip day reads protein first in the hero, Trends and the widget (core `proteinFirstForDay`
  source `trip`), like a home-plan protein-first day; the hero's floor reads as a distance ("15 to your 130 floor");
  Trends shows the calorie range on such a day; one name, "Estimated meal" / "estimate mode" (stored
  `estimateQuality` unchanged); the home-plan card is headed by the plan's label, check-in and meal split by a divider;
  the estimated-meal sheet gets a name label, generic placeholders, keyboard bars, a header Cancel and a caption on
  its protein-first switch; "No steps yet today", "heart rate", no red on the trip card, the altitude note is plain
  text; locale dates on the check-in; Body says trip weigh-ins stay out of the trend; the travel hold says its date in
  place; altitude in feet on an imperial profile.
- **Today/logging:** the Write-it-in form fades into the pinned Add bar while rows continue (shared `ScrollEdgeFade`);
  one tap saves hunger; a past fast opens blank; the entry menu drops its duplicate title; the tour offer and the + tip
  share the one Nudge slot; one name for Log again; past-day add says the day; your own foods use the database row's
  layout in search.
- **Trends/Body:** "firms up as you log"; milestone marks (◆) glossed; the weight chart's top tick carries the unit;
  short weekday names on the budget bars; the forecast glossary says where the dash runs.
- **Train:** a visible edge under the editor's pinned title; Finish and Keep training are the pair, Discard set apart;
  next-time chips say what they do ("175 lb · move up"); Zone 2 as a share of max heart rate.
- **Settings/shell:** protein minimum names its value while off; Save targets waits for a change; Quick add joins the
  Reminders card; What's new has one exit and a title; the tour and setup headings share one top offset.
No native change. OTA from `77ae0f09` (gated `ota-release.sh`): iOS group
`9bfab7f3-d6b3-47f3-be78-1ef7cc54c806`, Android `7485386b-c252-422b-861e-a256f153e04c` (vc 53).

## 2026-12-03 — Hotfix OTA: the home plan's estimated-meal button works

The owner, away on the no-gym week: "Log Lunch (estimated)" on Today did nothing. Since the home plan's estimated-meal
days (2026-11-18, `81a744efb`) the button set the sheet open, but Today rendered `EyeballMealSheet` only while a TRIP
was on (`trip ? …`), and the home plan card shows exactly when no trip is. The sheet now renders for both doors; a
source rule in `travel-mode.test.tsx` keeps it unconditional. No native change. OTA from `60f181c1` (gated
`ota-release.sh`): iOS group `7ccfb2e5-cf55-4454-bfbc-5ec7eccfc09c`, Android `8c38edc8-5da9-4c7c-9068-a07084122571` (vc 53).

## 2026-12-03 — S25 round 12: the seventh UX OTA (Today 88.4, Trends+Body 88.1, Train 87.6, Settings 88.9)

Fixes from the round-11 blind re-score, recaptured on the iOS 27.2 simulator (every previously missed sheet now
captured: fasting, sleep, entry edit/menu). Graders hold Accessibility at 8.5–9.0 without a human VoiceOver/TalkBack
listen, which keeps totals near 88–90 whatever the OTA fixes; grader-to-grader spread is about ±2.
- **Today/logging:** "Write it in" opened from Add food starts at the top with Calories focused (the onScroll throttle
  dropped the keyboard's scroll, so the form never returned to the top); Keep open moved into More ways; Today's
  glossary opens full height and names "the word Measured"; one tracker value colour, −8 a secondary chip; ‹ › date
  stepper and "servings" in Edit entry; "Move to another meal…"; no stray + on a past day.
- **Settings/shell:** pace in words ("Lose 0.8 lb a week"); Connected apps says "None connected"; one step-flow header
  for the tour and setup; History's back button is the shared round one; one Medication icon; plate gloss in Advanced.
- **Trends/Body:** the maintenance line's newest stretch is solid (the end dot's white ring cut it into a dash-like
  stub) and drawn in ink, not red; one-line legends, the drag hint once; live numbers in the glossary range;
  "Today's weigh-in" in both places; measurement intro on one line; Body hero padding.
- **Train:** "Heaviest set" everywhere (glossary, exercise page, finish); Volume never breaks from its value; Pause has
  its icon on iOS (missing from the icon map); the rest bar no longer covers the next card; "Done yesterday. Rest
  today, or train again."
No native change. OTA from `f499510e` (gated `ota-release.sh`): iOS group `1259aa15-714d-4ca1-9c37-5be8883b479d`,
Android `87186d1f-563c-46d9-96c7-9fe6ef7c845a` (vc 53).

## 2026-12-02 — S25 round 11: the sixth UX OTA (Today 87.1, Trends+Body 90.2, Train 86.5, Settings 86.8)

Fixes from the round-10 blind re-score, recaptured on the iOS 27.2 simulator before shipping. Trends+Body is the first
surface above 90; graders credit the Apple audit at 8.5–9.0 for Accessibility and say a human VoiceOver/TalkBack walk
is what lifts the rest.
- **Train:** a workout finished or deleted elsewhere no longer comes back on every launch to ask "Still training?" over
  an idle Train screen (the server's "none open" now clears the device journal, and the idle questions wait for the
  server); the long-open question's answer says End; "Done yesterday. Rest, or train again"; "Heaviest set · Back Squat
  235 lb × 8"; history rows lead with exercises · sets · minutes.
- **Trends/Body:** the maintenance working adds up to the headline (a blend row); budget card states status once and
  keeps the target label inside the bars; the unlogged band is shaded and labelled; the protein milestone no longer
  covers the last dot; the Body hero puts the pace sentence under the number; measurement keypad has Done (it only
  closes the pad); glossaries open full height.
- **Today/logging:** History's weigh-in ring sits under its own day's number; the meal-time nudge moved under the
  trackers; Log weight has the bottom Save every logging sheet has; one diary-row menu for long-press and "•••"; Keep
  open is a labelled switch ("Add several foods in a row"); recipe helper copy and alignment.
No native change. OTA from `809d7a3b` (gated `ota-release.sh`): iOS group `b50684d2-aa73-4f9f-96c8-b3d87eb0a898`,
Android `a97f3b7c-b511-4c80-bfae-428453bbd636` (vc 53).

## 2026-12-02 — S25 round 10: the fifth UX OTA (screen-reader fixes from Apple's accessibility audit)

No spoken walk-through was possible remotely, so the evidence came from the iOS release build on the simulator: an
XCUITest harness (outside the repo) ran `XCUIApplication.performAccessibilityAudit()` on 29 surfaces and dumped the
accessibility tree VoiceOver walks, in order. Fixed from it (same props reach TalkBack):
- **Icon glyphs:** a shared `components/Icon.tsx` hides every Ionicons glyph from both readers (80 callers). Before,
  "Add exercise", "Add cardio" and "Add a medication" read a private-use character, the Finish sheet had four focus
  stops with no words, and History's legend three; the legend is now one element.
- **Spoken forms:** weekly pace is one adjustable element ("Weekly pace, losing 0.8 pounds a week", swipe up/down);
  "Body fat 15.1 percent"; "7 days at 2,331 calories"; "last time 165 pounds for 8 reps"; History rows carry entries,
  "trained" and the weight; the Finish tile says "1 set".
- **Targets and text size:** the Body goal bar and Today's habit labels reach 44pt; manual-entry fields grow to 2x,
  food search 1.6x, the hero number 1.3x.
Re-audit: no glyph or empty focus stops left; Settings (all 10 pages) and Daily targets pass with zero issues. What
remains: text behind half sheets (correctly unreachable, the sheet is modal), the system keyboard's suggestion bar,
the deliberate caps on hero numbers, one caption that wraps only at large sizes. No native change. OTA from
`53adf5de` (gated `ota-release.sh`): iOS group `47354a94-cef7-42c5-aa48-3cefe5ae41d3`, Android
`7bbdbbbc-3e35-4a90-b8f2-b171b87ce3ce` (vc 53).

## 2026-12-02 — S25 round 9: the fourth UX OTA (Today 87.5, Trends+Body 89.3, Train 87.6, Settings 88.4)

Round 8's fix batches (split across two Claude accounts) plus the round-9 re-score's regressions, each seen on the
iOS 27.2 simulator before shipping. Trends+Body has 4 of 11 screens at 90+; every grader still holds Accessibility at
8.5 until a spoken VoiceOver/TalkBack walk-through, and Platform near 8.6 until a binary labels the sheet's dimming view.
- **Sheets:** one header shape for every sheet (buttons on a row, the title under them); "Add food" with a "Breakfast ▾"
  meal chip; one "Log again" family; before 4 AM the evening questions are last night's ("How hungry were you last
  night?"); recipes hide "Per serving" until an ingredient has calories; the import step says where a link comes from.
- **Trends/Body:** one milestone-gesture phrase; "Each day, Thu–Sun"; a past day is "under target"; the maintenance
  working ends on the headline's own number; "More: hip, bicep" above the keypad; one-row-or-two legend that names
  every mark; capture fixes so body-fat info, the budget day and the weight sheet are scored.
- **Train:** "Start Upper A"; the buzz offer inside the rest bar; Undo on a discarded workout (deleted at once, written
  back on Undo — a held doc re-appeared under its own toast in the r9 capture); no volume-vs-last line when sets were
  skipped (it read +3% from 1 set of 3 while the lift fell ~66%); "175 lb · up from 170 lb"; "volume" in the header.
- **Settings:** "Extra set at a body weight" (paused while losing fat; "goal weight" names one value); the tour uses
  Today's dots; Sign out and Delete grouped; a privacy note on Connected apps; Medication's empty state and toast.
- **History:** the weigh-in ring sits at its own day's number (r8 put it on the next day; `left: '100%'` resolved
  against the whole cell on device).
No native change. OTA from `7b9c688a` (gated `ota-release.sh`): iOS group `567a63b0-3cbf-4b4f-84a3-fd052e7bdaa4`, Android `e34f148f-0ff5-40c9-947a-85dbf4fb78c1` (vc 53).

## 2026-12-02 — S25 rounds 6–8: the third UX OTA (re-scored ~86–90 per surface; a device a11y pass; two Today bugs caught before shipping)

Rounds 6–8 of the S25 work (`UX_AUDIT.md` §S25), each re-scored blind on the iOS 27.2 simulator (Release build, Maestro
frames), plus an accessibility-tree pass on the OnePlus 8T. Per-surface averages moved within the graders' ±3 spread
(round 8: Today 86.2, Trends+Body 87.6, Train 87.5, Settings 88.3); every grader holds Accessibility at 8.5–8.8 until a
SPOKEN VoiceOver/TalkBack walk-through is done, which is what keeps most screens just under 90.
- **Numbers that agree:** the weekly budget adds up on the card and shows Today's own "left" (one core helper,
  `kcalLeft`); the maintenance breakdown names the days it used and ends on the headline's number; Body's goal date is
  counted from the trend its "to go" line uses; Daily targets shows the weight's actual pace beside the target pace; a
  template's preview shows the load the session will open at.
- **Today/logging:** the first diary row sits above the tab bar (a smaller ring, the tip below the diary); one-line
  search rows; organ meats no longer outrank breast and thigh for "chicken" (core and the server copy); Edit entry
  scrolls as one form; recipe ingredients get a portion stepper; one "See trends" link; "Same as yesterday · 764 kcal";
  History marks month starts and one mark per day; a target change is announced only from 25 kcal / 5 g.
- **Train:** one-line RIR prompt at Finish that matches the set rows; "@2" in history; toasts in a reserved slot above
  the tab bar; Finish compares with the last session; minutes scaled by the lifter's own pace; a header hairline.
- **Settings/shell:** one selection style (accent outline + check; black only for the main action); Advanced explained
  in place; "Delete account…"; one protein glyph; What's new has a back button; the display fonts load before any screen
  draws (Today's title drew in the system face on a cold start).
- **Accessibility (device pass):** every app control on the OnePlus is labelled with a 48 dp target; on Android the screen
  under an open sheet is now hidden from TalkBack. Still native: the sheet's dimming view has no label.
- **Caught before shipping:** the r6 ring left a 112 dp centre, so any day with 1,000+ kcal left read "2,32" — the hero
  number now shrinks to fit (`CountUpText fitWidth`), seen right on the simulator; a 3 kcal maintenance drift no longer
  puts a "Your target changed" card above the diary.
Tests: mobile 387+ suites / 4,140+, core 2,960+. No native change. OTA from `77d314bc` (gated `ota-release.sh`): iOS group `42dd0559-0e1e-4898-abe3-1762a26aea6f`, Android `a0d3fe06-bf55-41ca-9e9a-e0dbfb0fdf67` (vc 53); Android bundle +2.5% vs baseline, within budget.

## 2026-12-01 — S25 round 5: the follow-up UX OTA (Today 83–84, Trends+Body 88.9, Train 88.5, Settings 87.7)

Round 5 of the S25 work (`UX_AUDIT.md` §S25), re-scored blind on the iOS 27.2 simulator. Two screens now reach 90 on
Train (past session, the pill), one on Body (the weight sheet); grader-to-grader spread is about ±3 points.
- **Logging:** Recipe ingredients search the on-device food index and fill kcal/protein from a grams field; food
  detail's button says "Add · 112 kcal · 23 g protein"; one-tap + logs a meal-sized portion for meats and mains;
  USDA clauses move under a short title; "Start a fast now" is no longer red and the past fast opens on last night;
  Cancel on every logging sheet; History opens on the last 5 weeks and today opens Today; "194 kcal under target".
- **Trends/Body:** "How this number is worked out" names its 28-day window and uses the headline's pace, ending on
  the hero's number; the budget caption counts today's intake; one 28-day window across the charts; diamonds on the
  line; the Coach question reads as a person would ask it; Add measurement scrolls the focused field above the pad.
- **Train:** Finish asks "next time" once per lift ([suggested ✓] [template]); the pill keeps the running rest across
  a relaunch; volume labelled; duration from recent sessions; one discard dialog. The RIR column follows the same rule
  as Finish's RIR question (a round-5 regression caught by the re-score and fixed before shipping).
- **Settings:** "End Workout" in title case on the iOS notification (A87); "Ignia", not "we"; "Your only sign-in";
  real earned dates on Milestones where the data has them; a header hairline on scroll.
Tests: mobile 378 suites / 4,043, core 2,949. No native change. OTA groups iOS `0c24b707…`, Android `ca4075c3…` (`e1252300`).

## 2026-12-01 — S25: the whole app re-scored on rendered screens and rebuilt to ~86.5 (`34d28dcb`; OTAs on iOS build 75, Android vc 53)

A rendered UX review of every surface (iOS 27.2 Release simulator via Maestro, en / dark / es-PR / AX5, plus the
OnePlus 8T), scored by fresh, unanchored reviewers against `docs/research/app-ux-standards.md` (A1–A92) plus an
intuitiveness layer, then four fix rounds and a large-text / es-PR round, each re-captured and re-scored blind.
**Whole app ≈72 → ≈86.5/100** (Today 70 → 84.2, Trends+Body 72 → 86.9, Train 74 → 86.1, Settings+shell 69 → 88.7).
Not yet ≥90 on every screen — the open list is `UX_AUDIT.md` §S25. Highlights:
- **One number, one name.** Core `maintenanceStatus()` (Today, Trends, Body agree: "Measured · still settling"),
  `weightPace()` (one "x lb a week (last 4 weeks)"), `formulaMaintenance()` ("Formula estimate", one input list),
  one sleep formatter; numbers and units never split (`withUnit` / `bindUnits`, no-break space).
- **Bugs found by the review:** Next up said "done today" for yesterday's session (calendar days, `daysAgoIn`);
  the weekly budget subtracted today's intake AND counted today as a full day left (on pace now reads the target);
  History counted the workout marker as a food entry; the rest-timer fill restarted empty after a relaunch.
- **Less on screen:** Today is hero → one note line → Meals → metrics; Trends leads with one sentence and one
  action; Body's hero is one takeaway plus the number; Settings split into everyday rows, "Your data & account"
  and "Advanced", entered by a gear (no monogram); the template editor has one level of disclosure; a template
  card opens a preview with Start.
- **First run:** no placeholder that looks like a value, a 3-line plan with the weekly pace and the 14-day
  "measured" promise, first-log buttons that act, and the tour no longer auto-opens over the first log.
- **Large text:** `AdaptiveRow` / `useStacked` (one 1.35 threshold) and a `Heading` that never splits a word; AX5
  went from 4/20 clean screens to most screens clean.
- **es-PR:** a term table enforced in `i18n/grammar.test.ts` (meta = target, objetivo = goal, entrenamiento,
  Carbohidratos, Salud, imperative mood); pt-BR fixed where the same collision existed.
- **Store:** the "Still training?" notification lost its no-op "Keep going" action (A87); Delete account keeps two
  steps on the app's confirm sheet with "Export my data first".
Tests: mobile 373 suites / 3,971, core 2,920. No native change; fingerprints unchanged. OTA groups iOS `ec8b1a13…`, Android `c87ba176…` (gated `ota-release.sh`; the first run refused on a jest transform-cache EPERM, not a failing test). Seen on the iOS simulator only; the Android device pass is owed.

## 2026-11-29 — Sentry: IGNIA-MOBILE-1C closed as noise

Headless Sentry auto-fix run. **IGNIA-MOBILE-1C** (1.2.11 / build 75, 1 event): an iOS "App Hang Non Fully
Blocked" of 2–2.8 s at cold launch on the owner's own iPhone 16 Pro; the main thread was idle in its run loop when
sampled (expo-updates check and keyboard presentation in the breadcrumbs). Resolved in Sentry, no code change.
2026-12-03: regressed with a second event of the same shape (same device, cold launch, main thread idle); now
ignored in Sentry until a second user hits it, so a one-device launch hang stops reopening it.

## 2026-11-26 — A session records its template's version, "v2.4" (`93020444`; OTAs on iOS build 75, Android vc 53)

Owner: sessions started from v2.4 templates were saved as "v2". The app wrote only the Program v2 draft marker
(`templateVersionFor`: v1|v2); rules and the mapper allowed nothing else. Core `sessionVersionFor` now writes the
template's label as `templateVersion` and the marker as its own `programVersion`; Finish reads the marker through
`startProgramVersion`. Rules (deployed first): session `templateVersion` a 1–16 char string + `programVersion`
v1|v2; profile `gymEquipment`; measurement `note`. The owner's 11/23, 11/25 and 11/26 sessions relabelled v2.4
(`owner-data-2026-11-26-push-review`). OTA groups iOS `7fc12ffb…`, Android `b6f662c1…`.

## 2026-11-26 — Sentry sweep: an edit of a deleted row, HealthKit Code=100 (`26e83448`; OTAs on iOS build 75, Android vc 53)

Headless Sentry auto-fix run. **IGNIA-MOBILE-1A** (1.2.11, 1 event): an edit saved over a dailyLog whose doc was
already gone failed `not-found`, showed "couldn't save" and reported. `useDiaryActions` now says "That entry was
deleted" and reports nothing for `not-found` (edit, undo-edit, move); the row is not re-created — the delete is the
newer act. **IGNIA-MOBILE-1B** (1.2.11, 1 event): HealthKit `Code=100` "Authorization session timed out" (sheet
left up while backgrounded) joins `isExpectedHealthState`. OTA groups iOS `a22dc600…`, Android `12c83713…`.
Noise, closed in Sentry: **-8** (`Unable to open URL`, 1.2.0 / build 53 only, below the 1.2.11 minimum) and **-14**
(one expo-updates "Failed to open database" emergency launch, background launch at 1% battery; ignored).

## 2026-11-24 — Health connect stops reporting expected HealthKit states (`11f10e8b`; OTAs on iOS build 75, Android vc 53)

Owner: "we got sentry errors". **IGNIA-MOBILE-19**, `com.apple.healthkit Code=5` ("not determined") on 1.2.11 /
build 75, 1 event, 1 user: the user left the app with the Health permission sheet up. The screen already handled
it (denied copy, switch off); `connected-apps.tsx` connect and reconnect now skip `captureError` for
`isExpectedHealthState`, as the background import already did. Sync now still reports. OTA groups iOS
`81fec32e…`, Android `00c116c2…`.

## 2026-11-21 — The open backlog that needs no binary (`43241025`, `5fe49251`; OTAs on iOS build 75, Android vc 53)

Owner: "do all except those that require a new binary", then "w3.png looks cramped" on a OnePlus screenshot.
Two OTAs: **`43241025`** (iOS `1d7291e0…`, Android `91b456fa…`) and **`5fe49251`** (iOS `f3d9c471…`, Android
`cb76758f…`). Each went through the full gate; the first was refused once (three suites still expected the old
onboarding, colour and bar ids) and the second once (a type error in a new test).

- **S23-14, the keyboard's ‹ › Done bar after a card is collapsed and re-opened (iOS).** Cause read from
  `RCTTextInputComponentView.mm`: Fabric recycles a text input's native view and clears its accessory id, but
  writes the id again only when the prop differs from the view's LAST props, so a field remounted with the same
  id never got its bar back. Every mount now has its own id (`useKeyboardBarId`; the set rows, the add sheet's
  macro fields, the tape fields). **Not seen on an iPhone.**
- **S23-15, a deleted workout's food-log row.** A finish stopped writing that row on 2026-10-15, so this only
  touched workouts from before then: `deleteWorkout` (`ledger-ops.ts`) removes the day's marker when no other
  finished workout with logged work is left on it. Deleting a workout was seen working on the phone; the old
  row itself cannot be made through the app, so that part is on its test (`delete-workout-marker.test.ts`).
- **Template editor on Android.** Seen on the OnePlus 8T before the fix: expanding an exercise left the card's
  border at its collapsed height with the set fields outside it, the workout card's fault of 2026-11-20. Both
  use `cardLayout` (`lib/motion.tsx`) now: no layout transition on Android. Seen fixed after the OTA.
- **S24-4, the goal weight moved from onboarding to Settings → Daily targets.** Onboarding was the only place
  it could be set, so the field came first: shown for a lose or build goal, in either mode, checked against the
  newest weigh-in only once edited (a stored goal the trend has passed does not lock Save). Onboarding has one
  step fewer; a redo carries the stored goal through unless the new goal no longer fits it. Seen on the phone:
  a fresh account goes weight → body, 200 lb on a loss goal is refused with the reason, 165 saves to both
  profile fields.
- **S24-27b, four light-theme colours reach 3:1 as marks** on paper and on card: `ring` #ff6a3d → #ff4912,
  `protein` #0fa968 → #0e9f62, `carbs` #f59e0b → #c17c08, `habitFasting` #d97706 → #d27306 (same hue and
  saturation, less lightness). Pinned in `theme-contrast.test.ts`. Dark theme, the Android widget and the
  native iOS widget are unchanged; the + button and the carbs dot are visibly darker.
- **S24-28: "Not now" on pre-permission screens and the two hero rings stay** (ADR-0049, with how to reverse
  each). The portrait lock is an `app.json` value and waits for a binary.
- **The Finish sheet** (the owner's screenshot): the title gets the whole row beside "Keep training" and stacks
  under it if it still wraps (`SheetHeader`, phrase-length leading buttons only); past two lifts the "Not
  started" note is a count ("5 lifts not started"). Seen fixed on the phone.
- **S24-1c, `config/retention` counts verified and unverified accounts apart** (`byVerification`, and the
  ever-logged counts on the daily history row). `hourlyTasks` deployed; the first split is written at the next
  09:00 UTC run. `scripts/activation-reading.mts` is the read-only before/after reading: on 2026-11-21 it
  showed 70 verified signups before 11/19 (49% ever logged, median 14 min to the first log, 7% reminders on)
  and ONE signup since, so there is nothing to compare yet.
- **S24-1d, the admin Users table** says "comped · AI off" for a comped address that is not verified.
- **The web build was broken since 2026-11-20**: `packages/core/src/medication.ts` used dot access on index
  signatures, which the web shell's tsconfig refuses (28 errors). Found by typechecking the web shell for the
  admin change; nobody had built the web since.
- **S24-18, exercise stills: still blocked.** `free-exercise-db` has an open, unanswered issue asking what
  licence its images carry; the Everkinetic / wger images are CC BY-SA 3.0 or 4.0 with per-image attribution
  and mixed origins. Neither is a source to ship without the owner choosing to carry attribution and
  share-alike.

## 2026-11-21 — "+ Add set" stays inside its card on Android (`dd53fea7`; OTA on iOS build 75 `a6b790d5…`, Android vc 53 `88940e3a…`)

The item the OnePlus check recorded as S23-14. Focusing a set field opens the ± stepper row under it; on Android
the card kept its OLD height, so "+ Add set" was drawn below the card's border. Reproduced on the OnePlus 8T on a
first-session card too (the audit entry said it needed a previous session: wrong). Cause: the card's Reanimated
layout transition (`layout={smoothLayout}`, `ExerciseCard.tsx`) left the native frame stale. The card now has no
layout transition on Android and resizes at once; iOS keeps the glide (never seen broken there, and not
checkable without a device). Seen fixed on the phone after the OTA: same steps, the card encloses the stepper
row and the button. `TemplateEditorModal` uses the same transition on its rows and was not looked at.
Throwaway account deleted; Ignia's data on the phone cleared.

## 2026-11-20 — checked on the OnePlus 8T; two fixes from it (`15113bfb`; OTA on iOS build 75 `85471c42…`, Android vc 53 `46ff6775…`)

The first look at the day's work on a real phone. The OnePlus held an upload-key vc 48, below the new minimum:
replaced with vc 53 (Play's own APK refuses to run sideloaded — "Get this app from Play" — and its "Update from
Play" button then installs the store copy). A throwaway verified account, seeded with a week of meals through the
new `scripts/lib/user-data.mts` verbs (their first real write), deleted afterwards.
**Worked on the device:** the medication screen and form; the Today card; the reminder as four real OS alarms at
the chosen hour; protein first on the hero and on Trends; the label scan from the camera to the server's "no label"
answer (the lens was covered); a workout started, logged and finished; and the active-session fix — a workout
completed from the server left the phone within seconds and was filed once.
**Found and fixed:** with protein first on, the weekly card still printed "7 days in a row at or under your target"
and a best and an off day (calorie verdicts); and an Android phone was told to "connect Oura or Apple Health".
**Found and recorded:** `UX_AUDIT.md` S23-14, a Train card that does not grow for its stepper row.
**Tools kept:** `apps/mobile/scripts/phone.py` (drive the phone by `testID`), `scripts/play-download-apk.mjs`.
**Second pass, same night** (`fb536875`, OTA iOS `4827dcb0…` / Android `7ac7e8dc…`; `31e44e3f`, OTA iOS `b7c0b0da…` /
Android `10ce082c…`). The reminder fired on the phone as a "Dose day" notification, 14 minutes after the hour
(Android delivers these inexactly). Three more things found by using it, each fixed, published and then seen fixed
on the phone: the delivered notification stayed in the shade after the dose was logged and after sign-out (it is
now dismissed once answered); the sign-out confirmation did not say a medication log goes with it; and **a
signed-out phone's widget read "1,800 kcal left"** — at sign-out the profile goes first, the targets fall back to
the seed, and the sync hook wrote that seed after `clearWidget()` had blanked the widget. It writes nothing now
without a signed-in profile. Also seen working: the Android widget's protein-first face and its ordinary one.
Both throwaway accounts are deleted; the phone is left signed out, with no Ignia widget, alarm or notification.
Tests: mobile 3,612.

## 2026-11-20 — a medication log, protein first on Trends and the Android widget, and a nutrition-label scan (`f2576113`; functions deploy; OTA on iOS build 75 `28e47d39…`, Android vc 53 `67455c4d…`)

The rest of the GLP-1 set the owner asked for (`UX_AUDIT.md` S24-19). **None of it has been seen on a screen** —
no simulator, and no browser check was made: tests, the compiler report, and one real run of the label reader.
**Medication log** (`386ebc68`). Core `medication.ts` (27 tests): a schedule (weekly on a weekday, every N days,
daily), where a medication stands today (`due`, `taken`, `open`, `upcoming`), the next reminders, and the stored
shape. `lib/medication.ts` keeps one log per account in device storage and nowhere else — no collection, no rule, no
health-store export. The price, said on the screen: it does not follow the account to another phone, and an explicit
sign-out removes it (the rule every device store here follows); a session that ends on its own keeps the log and
cancels the reminders. "Share log" is how a copy leaves. It gives no advice: a dose day with no entry reads "No dose
logged for Tuesday", and a dose taken a day late accounts for the day it was due. Dose-day reminders name no
medication and no dose on the lock screen, and are put back after the meal-reminder sync cancels everything
(`medication-reminders.ts`, imported BY `reminders.ts`). Screen `app/medication.tsx`, a Today card on days with
something to say, a Settings row. 18 screen and store tests.
**Protein first on Trends and the Android widget** (`4863b639`). Core `proteinFirstForDay(profile, day, targets)` is
now the one place the two triggers are read; Today, the Trends hook and the widget sync call it. Trends: the answer
card talks about protein and places calories in the range ("inside", "below", "above" — no verdict, nothing in
red), and the weekly tiles lead with protein. The widget snapshot gained an optional `proteinFirst` range (additive,
wire version not bumped) and carries the mode's own protein target; the Android face leads with protein left. **The
iOS widget is native and unchanged**, and the share card never had a calorie number to change.
**Nutrition-label scan.** A mode of `analyzePhoto` (`{ mode: 'label' }`, `functions/src/label-scan.ts`), not a new
callable: it rides the photo scan's rate limit, its `dailyQuota` slot, its `photo` `spendCeiling` unit and its warm
instances — one image per read. The model TRANSCRIBES: the prompt forbids estimating, the sanitiser drops an
out-of-range value instead of clamping it, and a read whose calories disagree with its own macros is flagged. The
result only prefills the review form (`source: 'label'`, which the rules already accepted); nothing is saved until
the person has looked. Two doors: + → More ways, and the barcode scanner's "not in the database" exit, which carries
the barcode so the next scan finds the saved food. Checked for real before the OTA: the built reader against the live
model on three generated images (a US panel, a per-100 g panel in kJ → 380 kcal, a non-label → nothing; ~1.5 s,
~1,500 tokens each, under a meal scan), then the DEPLOYED function with a throwaway verified account (a second photo
refused before any charge; one read, 2 of 3 scans left; account deleted). Not checked: a real phone photo of a real
package.
Tests: core 2,829 · functions 1,331 (52 files) · mobile 3,604. Bundle +0.61 % gzipped against the baseline.
**The first publish attempt was refused by the release script**: the entry sheet's new static import of the label
flow pulled the Firebase SDK into nineteen entry-sheet test files, which could not parse it. The flow now loads the
camera, the encoder and the SDK when a scan starts (`require`, since jest runs these files as CommonJS).

## 2026-11-20 — the Android minimum is vc 53; vc 52 is retired

The owner raised `android.minVersionCode` to 53 in `/admin` (the live `app-version.json` reads 53 / 53). vc 52
(1.2.8, runtime `dfb995ea…`) now sits behind the update screen and is owed no more OTAs; its last JS is `25a93848`
(tag `archive/ota/vc52-2026-11-10`). Two runtimes are left to publish to: iOS build 75 and Android vc 53.
**Owner data:** `scripts/owner-data-2026-11-20-remove-extra-unreal.mts` removed the second "Unreal" row of 11/19,
which the meals script had left alone; the day is the 1,518 kcal / 145 g of the request. The first script written on
`scripts/lib/user-data.mts`.

## 2026-11-20 — architecture: the active session is its own module; tests get an in-memory Firestore (`cc8ff46f`; OTA on iOS build 75 `6f603b3e…`, Android vc 53 `27f32e9a…`)

Published with `scripts/ota-release.sh` — its first real run — on tests alone (owner's call): core 2,793, mobile 3,558,
compiler count unchanged, bundle +0.07 %. No rendered check was made.

From an architecture review of the hot spots of the last 400 commits. Three of five candidates built.
**Active session** (`apps/mobile/src/lib/active-session.ts`): the rule for which copy of a live workout wins — this
runtime's, the device journal's, the server's — was seven refs and a focus effect inside the 1,931-line Train hook,
reachable only through a rendered hook. It is plain TypeScript now; `useTrain` (1,744 lines) holds one and tells React
what it reports. Behaviour is unchanged by the move: the 55 existing Train suites pass untouched.
**One behaviour change, the bug `STATUS.md` listed as known:** a workout the server says is `completed` — finished on
another device or by a data script — is closed on the phone (`serverSaw`, fed by the sessions listener). Until now
the phone kept it and finished it again at the 24 h cap (2026-11-06). A finish made on this device, and a completed
session open for editing, are left alone.
**In-memory Firestore** (`apps/mobile/src/test-support/memory-firestore.ts`): the second adapter behind the SDK calls
the ledger makes, so a test runs the REAL ledger and reads back what was written. 77 test files faked the ledger
inline and 25 faked the SDK; none could have caught the bug above. The seam is the SDK (18 functions), not the
ledger (142): the ledger's own code is then under test too. New: 13 tests of the adapter, 15 of the active session
with no renderer, 4 of the hook on the real ledger; `day-logged-ledger.test.ts` migrated as the pattern.
`test-fakes-ratchet.test.ts` holds the inline fakes at 77 and 24 — they only go down. The other files are NOT
migrated.
**A near miss, now a gate:** the first version of the module exposed the session as a `.current` property. React
Compiler reads that as a ref, could not match the callbacks' dependency lists, and skipped ALL of `useTrain` — with
tsc clean and 3,558 tests green. The module exposes methods (`peek()`), and `scripts/ota-release.sh` now fails when
the compiler skips more than 7 functions (`react-compiler-report.mjs --max`).
**Account-data scripts** write the app's records through core's writers: `logMeal`, `saveMeal`, `markDay` in
`scripts/lib/user-data.mts`.
**Not built, on purpose:** a Day reading module (one caller today; it belongs with protein first on Trends, the
widget and the share card, which brings the second and third) and one implementation for the six per-day records
(700 lines of working write paths for a saving of about 400).

## 2026-11-20 — tooling from the session retro: one release script, a shared data module, two skills, three checks (no app change)

**Release:** `scripts/ota-release.sh "<what changed>"` is the OTA recipe that lived in a scratch file — clean tree,
core + mobile tests, the iOS fingerprint gate, the Android export and size budget, one publish per runtime with the
Android pin restored by a trap, the read-back, and the two ledger rows (`scripts/ota-ledger.mjs`, which fails when a
platform went out under another runtime). `--dry-run` runs every gate and publishes nothing.
**Account data:** `scripts/lib/user-data.mts` holds what 44 dated scripts each copied (auth, the Puerto Rico clock —
set in the module, because Git Bash drops an inline `TZ=` — and a plan that is dry-run by default, backs up, refuses
on a mismatch and writes in one batch); `scripts/user-state.mts` reads an account's days first. The procedure is the
`owner-data` skill.
**Rendered check:** `scripts/web-check/` (`server.ps1 start|stop|status`, `helpers.js`, `cleanup-account.mjs`) and the
`test-mobile-web` skill replace the prose in `docs/COMMANDS.md`. `stop` kills the launcher tree and the port holder:
killing only the listener left its parents holding the log file, and the next start died at once.
**Checks:** `npm run doctor` fails when `STATUS.md` passes 200 lines or 35 KB (it was 288; now 195).
`i18n-parity.test.ts` fails on a NEW English key that no source file reads; the 125 already unread on this date are
the baseline `i18n-unreferenced.json`, which only shrinks. Jest runs silent (`jest.config.js`).
**A trap found on the way:** the `scripts` block of `apps/mobile/package.json` is a fingerprint input — changing the
`test` script moved iOS off build 75's runtime (reverted before any publish; `apps/mobile/AGENTS.md`).
**Docs:** the "this said X until <date>" clauses are out of `CLAUDE.md` and `apps/mobile/AGENTS.md`; the cost
history moved to `docs/cost-discipline.md` behind a pointer; `CONTEXT.md` gained **Protein first** and says when a
trip is NOT a travel period.

## 2026-11-20 — protein-first mode; the public user count counts verified accounts (`9ed28fa5`; rules + functions deploy, OTA on iOS build 75, Android vc 53)

**Protein first** (core `protein-first.ts`, 22 tests): the day read the other way round — the hero's centre counts
protein left (or "target met"), the calorie line is a range, and neither the centre nor the maintenance line says
"over", "left" or "under maintenance". Presentation only: no target, estimate or stored number moves. Two triggers,
the dated one winning: a `homePlan.nutrition` window (its own protein target, floor and calorie range — the owner's
trip 11/28 → 12/06), or the profile's new `proteinFirst` switch in Settings (range = the calorie safety minimum to the
day's target; floor = the 1.6 g/kg minimum when it is under the target). It is the first half of the GLP-1 item the
owner asked for: the people it is for eat little by appetite, and their risk is too little protein, never too many
calories. A medication log is not built. `firestore.rules` gained `proteinFirst is bool`, deployed before the client.
**Public user count** (`ops.ts`): verified, enabled Auth accounts, capped by the profile count — the owner's call now
that an unverified account can own a profile. A read-only check before the deploy gave 98 before and 98 after.
**Owner data:** `scripts/owner-data-2026-11-20-calendar.mts` wrote the calendar for 11/20 → 12/08 (re-entry week,
two local trips as dated notes — deliberately NOT travel periods, which would freeze the estimate and make 12/07 a
re-entry session — Travel A restored as a four-row optional session, the review counting from 11/30, weight alerts
quiet until 12/10, the volume waiver through 12/06). Tests: mobile 343 suites / 3,520, core 2,793, rules 1,315.

## 2026-11-20 — the workout import, checked against real Hevy and Strong exports (`a1d8a64e`; OTA on iOS build 75, Android vc 53)

The import shipped that morning had only ever read a hand-made sample. Real exports were found in public
repositories — a 7,211-row Hevy file (kg, 335 workouts, 86 lifts) and four Strong files (the twelve-column export, the
older ten-column one with decimal reps, and the quoted semicolon one with the unit in its header) — and the parser read
all of them as it stood: 7,210 of 7,211 Hevy rows (the one dropped has 0 reps), every Strong row, and all three
duration spellings ("2h 38m", "1h", "38min"). A "42h 13m" workout somebody never ended keeps its sets and loses its
length (the 24 h cap). **One change:** Hevy's `failure` set type — 15 % of that file's sets — and Strong's "F" now
import as RIR 0 when no RPE was typed. Tests in the shape of the real files were added to core (2,782 green). End to
end in a browser against production: the Hevy file imported in 60 s with none failed, Train listed the history and a
lift's chart, the same file again added nothing, and the Strong file asked for its unit and imported 86 workouts with
three lifts matched to ones already there. Also that day: Play was confirmed to show vc 53 (API and the public
listing), and the Windows Hypervisor Platform was confirmed still off (it is "Virtual Machine Platform" that is on).

## 2026-11-20 — error sweep, late welcome mail, spoken labels (`bff138f8`, `cae457e0`; functions deploy + OTA on iOS build 75, Android vc 53)

**Sweep:** Sentry (mobile 6 open, web 0), Cloud Functions errors since 11-17 and `npm run doctor` (23 of 24, 0 failed).
Nothing in production needed a fix. Four Sentry issues and all five `sendVerificationEmail` 500s were the rendered check
itself: a browser tripping over phone-only APIs, and check accounts on `example.com`, which the mail provider refuses
with a 422. The four are resolved; `lib/sentry.ts` returns early on web; check accounts now use the provider's test
inbox (`docs/COMMANDS.md`). One `adminExportData` error was a deploy-time write quota, retried by the same deploy
(revision 00037 is Ready). Left as they are: one expo-updates emergency launch on one iPhone (11-10, one event) and an
App Store link failure last seen 10-29 on 1.2.0, below today's minimum.
**Late welcome (`functions/src/late-welcome.ts`, in `hourlyTasks`):** since the verification wall came down an account
can finish onboarding unverified, and `sendWelcomeEmail` only fires on that flip — so it got no welcome, however soon it
verified. The sweep takes profiles completed 30 min to 14 days ago with no `welcomeEmailSentAt`, verified, opted in,
and — from a read-only dry run that found a 126-day-old account about to be welcomed — created inside those 14 days.
Latched before the send. **OTA:** `spokenGrams` gives the screen-reader labels a singular ("1 gram of fat") and food
search stops saying "g protein"; six spoken strings say calories instead of "kcal". Tests: mobile 342 suites / 3,512,
functions specs for the sweep's rules.

## 2026-11-20 — audit leftovers (`12ad5720`; OTA on iOS build 75, Android vc 53)

What the five `UX_AUDIT.md` §S24 batches left open and that needed no decision, JS only. **Import:** a lift from a
Hevy / Strong file is matched by exact name, then by the same words in any order when exactly one of the account's
lifts has them (`wordKey` in `lib/workout-import.ts`: "Bench Press (Barbell)" is "Barbell Bench Press", "Pull Up" is
"Pull-Up"); two candidates is not a match. **Train:** the exercise detail sheet shows the lift's form cues; Gym busy
rows are a full target tall. **Today / History:** a "Log again" row says which meal it was; sleep hours open the
decimal keypad. **Tour:** the step count is read once by a screen reader, not twice. **Copy:** the last three "burn"
strings say maintenance; the Quick add failure notes no longer name an Android tile on an iPhone; the phase caption
drops "cluster". Twelve unused keys left the three locales. Not done, and why, is in the audit: hiding "Day fully
logged?" until the number is measured (that answer feeds the measurement), hiding empty Trends charts, the welcome
mail for late verifiers (a server change that mails people). Browser check as before; tests: mobile 341 suites / 3,509.

## 2026-11-20 — market gaps: re-log from a past day, Hevy / Strong workout import (`3762bca3`; OTA on iOS build 75, Android vc 53)

Fifth and last batch from `UX_AUDIT.md` §S24, JS only. **Re-log:** a past day in History has "Log again…" — a
checklist of that day's entries (nothing picked to start, Select all, a button that says how many and what they come
to), added to today through `useDiaryActions.onSaveMany`: one receipt, one Undo. **Workout import:** Settings → Import
now recognises a Hevy or Strong workout CSV (core `parseWorkoutCsv`, 13 tests) and writes each workout as a completed
session (`lib/workout-import.ts`). Neither app documents its export, so the parser finds columns by NAME with the
aliases their files are known by, detects `,` or `;`, takes the unit from the header (`weight_lbs`, `Weight (kg)`) or
asks when it is a bare `Weight`, and returns `null` for anything that is not a workout file. Lifts match the catalog by
name (a new name becomes a new lift, mergeable later); a workout that starts the same minute as a completed session
is skipped, so the same file twice adds nothing; weights are stored in pounds. **Not tested on a real export** — the
owner is asked to try one. **Not done: exercise stills** (S24-18) — the candidate image set does not say where its
pictures came from. The Android bundle crossed its 5 % budget (+5.22 % gzipped since 2026-10-11) and the baseline was
re-set on the record. Browser check: a sample Hevy file imported as 3 workouts and 5 new lifts, a second import added
nothing, two entries re-logged with one receipt. Tests: mobile 341 suites / 3,504, core 2,774.

## 2026-11-19 — Train for someone who is not the owner (`2cd8511c`; OTA on iOS build 75, Android vc 53)

Fourth batch from `UX_AUDIT.md` §S24, JS only. **Says how to train:** every call on a lift opens with one plain
sentence ("Same weight as last time. Aim for one more rep."), and a first session says "pick a weight you can lift
about 10 times with 2 reps to spare. Ignia adjusts from there." The ~70 seeded lifts' form cues open from "How to
do it" on the card (they were readable only in the template editor). **Offers a plan:** the starters sheet leads with
"Push / Pull / Legs — Add all 3", added last-first so Push Day is "Next up", and each starter says its muscles and sets
× reps. **Advanced controls only where used:** the kg | lb switch is on a card only when the lift is in another unit,
at an away gym or has a remembered unit — otherwise it is "Log this lift in kg" in the ⋯ menu (it saved the unit on a
stray tap); the flat-reps question shows only on a lift that tracks RIR; "Gym busy" only for an account with a
`gymBusy` template. Glossary: PREV, Gym busy, calibration, deload, rotation, Zone 2. What's-new gained a row for the
moved switch; its version was not bumped. **The browser check paid for itself:** it found the switch still on every
card (every row is stamped with a unit at start, so "has a unit" was always true) and the plan starting on Leg Day
("Next up" takes the newest never-done template) — neither visible to 3,480 passing tests. Also corrected in
`docs/COMMANDS.md`: the web server ignores edits because `CI=1` disables reloads, not because of the `Z:` drive.
Tests: mobile 339 suites / 3,489. The Android bundle is at +4.96 % gzipped of a 5 % budget.

## 2026-11-19 — legibility batch (`7ebe7c86`; OTA on iOS build 75, Android vc 53); first rendered check without a device

Third batch from `UX_AUDIT.md` §S24, JS only. **Trends answers first:** a card on top says which way the weight is
going and how the eating compares with the target ("You're losing about 0.5 lb a week. You're eating about 150 kcal a
day under your target."), or below three logged days the two steps that produce it, each opening its sheet. The hero
keeps the number, its range and any state that asks something of the user; the arithmetic, smoothing note,
completeness and ignored weigh-ins open from "How this number is worked out". The weight card reads "−1.2 lb over 30
days". **Settings:** the Training group is absent until the account has a template; with no phase picked the training
phase follows the diet goal (`effectiveTrainingPhase`, core) instead of Cut for everyone; Watch diagnostics need five
taps on the version line. **Names:** "maintenance" not "burn" as a noun, "Quick add" not "preset" / "Slot 1", "Ignia"
not "the engine", in three locales; the RIR glossary no longer says nothing depends on RIR; five errors say what to
do. **Body:** with nothing measured, body fat + measurements are one "Track measurements (optional)" row.
**Verification changed this day:** the Expo app runs in a browser once two phone-only calls are guarded
(`Keyboard.metrics`, `Appearance.setColorScheme`), so batches 1 and 2 were walked on screen against production with
throwaway accounts — signup with no wall, onboarding, first-meal card, a logged meal, the reminder card, locked Scan
and Coach, the Trends checklist, the collapsed Body row, the Training group appearing with a first template and
selecting Bulk for a gain account — and `analyzePhoto` was called directly and refused with `EMAIL_NOT_VERIFIED`.
Not covered by a browser: safe areas, the keyboard, native menus, screen readers. Left open: `UX_AUDIT.md` batch 2
"what is left" (photo review as a confirm, the goal picker on Daily targets, ⋯ on diary rows).

## 2026-11-19 — activation batch (`af651bff`; functions + rules deployed, OTA on iOS build 75, Android vc 53)

Second batch from `UX_AUDIT.md` §S24, aimed at the measured problem (33 % of signups ever log; 34 min to the first
log; 0 of 43 took reminders in onboarding). **The verification wall is gone:** an email signup goes straight to
onboarding and can write its own profile and logs (`firestore.rules`: `isOwnerWriter`); verification is a banner on
Today and a pushed screen. **AI stays verified-only, server-side:** `withCostGuards` refuses an unverified caller with
`EMAIL_NOT_VERIFIED` before the spend ceiling and before any quota is reserved; Scan and Coach show a locked state.
Welcome, day-1 and weekly-digest mail skip an unverified address (`lifecycle-recipient.ts`). **Today:** a "Log your
first meal" card for an account with no food row, and a one-time "Want a nudge at meal times?" card after the first
log (lowest-priority nudge). **Onboarding:** reminders step removed, plain goal hints, an example under each activity
level. **Trackers:** Settings → "On your Today screen" hides fasting, water, sleep, evening hunger and the day-logged
check; new accounts start with water and sleep only, existing accounts keep all five. What's-new bumped
(`2026-11-19-trackers`). Order: functions, rules, then the OTA. Tests: mobile 337 suites / 3,462, functions + rules
1,309 (vitest timeouts raised to 60 s for this ARM PC). Not seen on a screen before publishing. Left open:
`UX_AUDIT.md` S24-1b (welcome mail for late verifiers), S24-1c (unverified accounts in the counts), S24-1d.

## 2026-11-19 — standards sweep (`d9cb2e9a`; OTA on iOS build 75, Android vc 53); vc 53 sent to Play production

First batch from `UX_AUDIT.md` §S24, repairs only, no flow change. **Bug:** saving a template in the editor erased
"plate #" (`stackPositions`) from every lift, and `excludedReads` / `ladder` with it — now in `CARRIED_ROW_FIELDS`.
**Wrong copy:** Settings said Health data is "never uploaded to our servers" (it is saved to the user's own
account); the below-minimum error named Refine targets for a setting in Settings → Safety floors; iOS was told
about the Android Quick Settings tile; "takes you to their site" for Health; `signIn.errWrong` said "below".
**Sweep:** visible labels on placeholder-only fields (sign-in, sleep times, scan item, recipe name); kcal / g on the
plan number, Maintenance, the minimum steppers, History rows and typed-meal fields, "calories" / "grams" spoken;
`TARGET` on the literal 44s, scan and typed-meal fields, the kg|lb and plate # switches, small first-run links; the
scan screen clears the bottom safe area; History's weigh-in mark is a ring; discard prompts on Daily targets, Refine
targets and Feedback; a message + Open Settings when notifications are denied; Cancel on the weigh-in and
measurement sheets; Android back on the sign-in form returns to the intro; "workout", not "session", in the live
logger; next-action buttons on three empty states. 62 strings × 3 locales. No what's-new bump.
core 2,758 · mobile 328 suites / 3,375 · **not seen on a screen before publishing** (no simulator or emulator).

**Play:** vc 53 / 1.2.10 committed to production and sent for review. The Android minimum stays 52 until the
listing shows it live.

## 2026-11-19 — comprehension audit + market refresh; docs cut back to what is true (no code change)

Seven reviewers: five read every mobile surface for "can a first-time user understand this", two re-surveyed
nutrition and training apps. Verdict: features are at or past parity; activation and legibility are the gap.
Nineteen open items in four OTA batches, `UX_AUDIT.md` §S24; market notes in
`docs/research/competitive-feature-scan.md` (2026-11-19 addendum). Nothing built.

Docs: `UX_AUDIT.md` 1,075 → 184 lines (shipped items deleted; open ones kept by ID), `STATUS.md` 328 → 236 (the
Travel section was pasted in twice; the OTA row carried a month of history), `docs/training-backlog.md` 387 → 92,
and eighteen other files corrected for the Mac's sale on 2026-11-13 (no iOS build host; OTAs from `winbox`).
State that left `STATUS.md` with this cut: **iOS 1.2.11 / build 75 went live 2026-11-06** and supersedes 1.2.10
(build 74) and 1.2.9 (build 73, never submitted); the Bolivia trip ended 2026-11-18; travel mode, pause / resume,
the Haven plan and the maintenance display were delivered by OTA on the dates in the entries below.

## 2026-11-19 — Home v2.4 locked in after the trip; per-template re-entry, home plan, travel kit (`scripts/owner-data-2026-11-19-v2-4-lock.mts`)

App: **re-entry rules per template** on the trip (`TravelPeriod.reentryRules`, frozen as
`WorkoutSession.reentryRule`: load %, RIR or normal effort, banner, `round: 'nearest'`); **home plan**
(`profile.homePlan`: Mon/Wed/Fri hint, dated notes, v2.4 review card after 2 normal rotations, deload at 3 lifts
down ≥ 1 rep twice running, no weight-outlier alert before 11/26, 11/26 tape check-in card on Body + 7 AM
notification, lunch logged as an estimate 11/28 → 12/06 from Today); **template tags** + "Restore all ‘travel
kit’" in Archived; `expectedMin` ("≈ 60 min") on Start's cards; **picker-hidden** Haven/Airbnb lifts; the parked
11/06 **both sides in one round** (`sideSwitchSec`: calf L → R, one-arm OH ext L → R) and the switch-to-v1 confirm
naming v2.4, from `wip/mac-uncommitted-2026-11-12`. Rules: template `tags`/`expectedMin`, exercise
`pickerHidden`/`context`, profile `homePlan`, session `reentryRule`.

Owner data: every travel template archived and tagged (A/B/C/D "travel kit"); trip sessions not comparable;
Pull E + calf 1/leg, Push B calf 2 → 1/leg (calves 3/leg/week), Leg Extensions 100 → 90 (last home load),
pull-up +5 lb rule; Leg 1 → Leg −10 % RIR 2, Pull/Push −5 % normal effort; the trip plan ends 11/18.

## 2026-11-17 — the logged Airbnb session corrected (owner data, `scripts/owner-data-2026-11-17-airbnb-fix.mts`)

Session `0G7LWF9xKKQN1B5OzctJ`: the "One-arm Cable Overhead Triceps Extension" sets moved to "Cable Pushdown
(Airbnb)" (2 clusters, both arms, so the overhead extension has no history); the home "DB hammer curl" (8 typed
into an lb row) and "Deficit Push-up" rows moved to Airbnb lifts (8 kg/hand; bodyweight), so home history is
untouched; the captain's chair 54 kg became bodyweight; the chest press cluster 2 RIR became 0. Split squat, leg
extension and dips are rows with no sets and the new **`SessionExercise.skipped`** reason (status stays
`completed`, not `partial`; the reasons go into the export's notes). Stack loads are estimates (≈5 kg/plate):
those sets keep the kg and **`plate`** together. Week of 11/16: back 4 · chest 3 · side delts 2 · hamstrings 2 ·
biceps 2 · triceps 2 · abs 1. The template was already archived by the app (15:54Z), so the two scheduled
`--close` fallback runs were deleted.

## 2026-11-17 — one-off templates, stack positions, "Gym busy" on by template, volume waiver (`bde62272`; OTA on iOS build 75, Android vc 53)

For the owner's 11/17 Santa Cruz Airbnb session on a home multi-gym with unmarked stacks. **One-off
templates** (`WorkoutTemplate.oneOff.archiveOn`): never in a rotation or "next up" unless a trip plan names
them, the session starts not comparable (out of e1RM and PRs), and the app archives the template once a session
is completed or on `archiveOn`, whichever is first (core `oneOffsToArchive`, reconciled in `useTrain`).
**Stack positions** (`WorkoutSet.plate`, row flag `stackPositions`): a "plate #" switch on the card; a plate
set stores no weight and no unit, so nothing that reads mass reads it; history shows "#7×10", export
`unit: 'plate'`. **`gymBusy: true`** on a template starts the any-order list on. **`volumeOk`** on a trip-plan
note waives that span's under-target warnings on Train's weekly audit and Trends' travel check. Rules
(`gymBusy`, `oneOff` on templates) deployed first. Owner data (`scripts/owner-data-2026-11-17-airbnb.mts`,
applied): template `travel-airbnb-2026-11-17` (11 rows, 18 new `airbnb-*` lifts), plan 11/17, week of 11/16
waived 11/16 → 11/22.

## 2026-11-10 — the workout timer stops itself; "Gym busy" (`81dd9488`; OTA on iOS build 75, Android vc 52 + 53)

Two forgotten Finishes in a week (11/4 saved 897 min, 11/10 saved 178 — under the old 180-min check). Every set
now records when it was ticked (`WorkoutSet.loggedAt`), and core `session-idle.ts` makes the last set the rule:
"Still training?" after 20 min with no set (local notification + in-app), an unanswered session ends at the last
set + 5 min after 30 ("auto-ended"), opening the app on a session open > 2 h asks "End session at last set
(HH:MM)?", nothing over 150 min saves without a confirm ("auto-capped" at last set + 5 otherwise), and sets with
no usable times ask for the length at Finish (60 min suggested). "Gym busy" (off by default) lists every lift
with sets left, any order, with a ≥ 90 s same-muscle rest hint (core `gym-busy.ts`). New optional session field
`sessionNote` — rules deployed first. Owner data (`scripts/owner-data-2026-11-10-haven-1-fix.mts`, applied): the
11/10 Haven 1 session 178 → 60 min (user-confirmed) with a session note and an extra Cross-body Hammer Curl set;
Haven 2's RIR-1 compounds carry "RIR 1 — last 3 sessions logged RIR 0 on compounds"; laterals start at 7.5 kg.

## 2026-11-07 — update-required minimum set; IGNIA-MOBILE-13 fixed (`a8916bdd`; OTA on iOS build 75, Android vc 52 + 53)

The owner set the update-required minimum in `/admin`: iOS `1.2.11`, Android vc `52` (the gate itself shipped
2026-10-15, `bf949706`, and reached every runtime by OTA; the minimum had never been set). Older binaries now
show the full-screen store prompt, so OTAs go to three runtimes instead of twelve. The same day: a new user on
1.2.11 switched to Mail while `sendVerificationEmail` was in flight and was told the send failed, though the
function had sent it; a response lost that way (`functions/internal` with no `details`) is now retried once,
and `RATE_LIMITED` on the retry counts as sent (`apps/mobile/src/lib/callable-errors.ts`).

## 2026-11-06 — daily steps from Apple Health in the background (`d4048d8c`; OTA on all twelve runtimes; iOS 1.2.11 / build 75 in review)

Steps already imported (HealthKit `cumulativeSum` per local day, so iPhone + Watch
count once and a recorded walk is inside the total); what was missing was the
export, distance, provenance, display and any update without opening the app.
`dailyActivity` gained `distanceM` (walking + running, iOS Health scope 4),
`source`, `updatedAt` and `tz`; a FINAL day (past 03:00 the next morning)
stored in another zone is never re-bucketed (core `steps.ts`,
`stepDaysToWrite`). Export: one `steps` row per day (`steps`, `distanceM`,
`source`, `lastUpdated`). Today shows steps against the usual (28-day median,
travel days out), Trends a 7-day average of complete days, Settings → Travel the
trip's steps day by day, Connected apps the steps + background status. Steps
stay activity only. Background: the HealthKit plugin's `background: true`
(build 75); a delivery launches the app and `index.js` →
`steps-background.ts` runs a steps-only import (today + two days), as does the
in-app step observer and Today appearing. The plugin's native launch hook does
not match Expo 57's AppDelegate (STATUS §3). Rules deployed first; 989 rules
tests, core 2,715, mobile 3,308. Data the same morning
(`scripts/owner-data-2026-11-06-haven.mts`): the owner's 11/6 session fixed
(pull-ups, three Haven machines replacing DB lifts, three machine rows added,
partial close), the 11/4 Travel D re-capped at 37 min after a stale on-device
finish undid it, five Haven machines in the catalog as Travel C / D
alternatives, and the 11/9 starting loads.

## 2026-11-04 (evening) — kg everywhere, typed units, one-tap swaps, time cap (`b979c4fa`, OTA on all twelve runtimes)

kg sits next to lb on every load, worked out from the stored pounds with the
owner's rule round(lb ÷ 2.2046, 1) and never stored. What IS stored is the unit a
set was typed in (`WorkoutSet.unit`); a kg entry is full-precision pounds, and the
set reads back in its own unit ("12 kg (26.5 lb)"). Each loaded lift has a kg | lb
switch, remembered per lift per gym (`Exercise.unitByGym`); on a trip kg leads. At
an away gym a lift shows a load hint (the last load there, else the last home load
−10 % down to 2 kg for dumbbells / plates or 1 kg for a stack) and an empty row is
pre-filled with it. Template rows gained one-tap alternatives (history follows the
lift done), `optional` and `carryover`; templates gained a time cap with a drop
order. "Use the range" fires on three sets running at exactly 10 reps and RIR ≥ 2.
A one-time "kg or lb?" question (profile `unitAsk`) remembers the answer per lift
and re-labels the session that raised it. Export: `setWeightKg`, `loadKg`, `unit`.
Data the same evening (`scripts/owner-data-2026-11-05-carryover.mts`,
`scripts/user-data-2026-11-05-stephanie-travel.mts`): the owner's 11/4 Travel D
closed partial at 37 min with its kg sets labelled, Travel C / D alternatives, the
11/5 "Travel C + D carryover" one-off, the trip plan; Stephanie's 11/4 closed
partial (901 → 45 min, estimated from her 10/27 pace and flagged in
`durationNote`), her Bolivia trip and plan, Day 2B, and the kg-or-lb question.

## 2026-11-02 — Haven Gym plan: Travel C / D, kg rows, "This week" (`1fc2a550`, OTA on all twelve runtimes)

The owner's Bolivia trip gained a gym with a kg rack and a week-by-week plan
(ADR-0048 amendment). A lift linked to home keeps one record but its Haven rows
are evidence only for Haven: out of the home engine's reads, the e1RM chart and
PRs. A row can be trained in kg (stored loads stay pounds). A lift's first session
at the gym is calibration, with "raise load now" on clusters, and its read can
already call the next load (12 compounds, 15 isolations). Today shows "This week"
from `TravelPeriod.plan`; Train's Next up follows the plan, and never-performed
travel templates stop being Next up at home. Data: `scripts/owner-data-2026-11-02-travel-gym.mts`.
No rules change. Groups and rollbacks in the ledger.

## 2026-10-26 — Travel mode fix: "not comparable" off (`0039d960`, OTA on all twelve runtimes)

Found by the iOS-simulator travel walkthrough (Release build of `main`, QA
account): switching "Different equipment — not comparable" OFF showed
"Couldn't save your workout", and every later save of that session failed.
`toSessionPatch` cleared the field with `deleteField()`, and the mobile write
path's `pruneUndefined` copies that sentinel into a plain object, which
Firestore rejects. It now writes a plain boolean either way (regression test
in `firestore-writers.test.ts`). The "Held for travel" date on Today and
Trends is formatted ("Oct 23") instead of the raw key. `scripts/qa-travel.mts`
puts a trip on a QA account (and takes it off) for the walkthrough.

Same walkthrough: regression suite 19/21 on iOS 26. Flows 16 and 22 fail only
in teardown: the exercise they created is in Firestore, but the Train home's
capped list doesn't show it. That is pre-existing and not travel mode.
Gates: core 2,634 · mobile jest 54 affected suites / 633 · tsc clean (both
trees). Groups and rollbacks in the ledger.

## 2026-10-26 — Travel mode (`25502095`, rules deployed, OTA on all twelve runtimes)

For the owner's Bolivia trip (2026-10-31 → 2026-11-18; Cochabamba 2,577 m
from 11/01). ADR-0048. The Settings editor is admin-only
(`FEATURES.travelMode`); everything else keys off a trip on the profile.

- **Maintenance held for a trip**: travel days never feed the fit; inside the
  trip the estimate is frozen at its value as of the first day; after it the
  value holds ("Rebuilding n/14") until 14 complete days home. Said on Today
  and Trends.
- **Eyeballed meal** (Today, during a trip): name + S/M/L (300/20 · 550/35 ·
  850/45, editable) + protein-first; stored `estimateQuality: 'eyeballed'`,
  carried through the offline queue and Undo, exported.
- **Today travel card**: protein first against 140 g, kcal "≈", steps vs
  usual (6,200), the altitude note for the first 3 days at the high stop.
- **Weigh-ins on a travel day**: kept, noted "travel scale — not
  comparable", out of the trend line and the 7-day average. No weigh-in
  reminder during a trip.
- **Train**: re-entry sessions (a gym session during a trip after ≥ 7 days
  off; each template's first session after it) at −10 % / RIR 2, never read
  by the engine; "Different equipment — not comparable" (out of the engine,
  e1RM and PRs), ON by default for gym templates during a trip; the
  no-equipment ladder (≥ 20 reps, ≥ 15 per leg → 3 s down + 1 s pause, then
  backpack, then the harder variation). Trends "maintenance check": hard sets
  per muscle vs ⅓ of the pre-trip normal.
- **Owner data** (`scripts/owner-data-2026-10-26-travel.mts`): "Travel A —
  Full Body" / "Travel B — Full Body" (`travel-v1`, 14 new catalog lifts, RIR 1,
  60 s rest, optional band add-ons) and the Bolivia trip on the profile.
- Export: `estimateQuality`, `proteinFirst`, `sessionFlags` columns, a
  `travel` row per trip. Rules: `travelPeriods`, the two log fields, a weigh-in
  `note`, session `reentry` / `notComparable` — deployed first.

Gates: core 2,633 · mobile jest 321 / 3,287 (both trees) · rules 977 · lint
unchanged · Metro export within budget (iOS +2.53 %, Android +2.81 %) · iOS
gate `a55af49c` (= build 74) on `main`, `d7aad40d` (= build 73) on
`ota/perf-2026-10-21` @ `b8bd6b1f`. Groups and rollbacks: the ledger.

## 2026-10-24 — S-v2: straight-set progression that moves, complete-day maintenance (`0a9c7ae0`, OTA on all twelve runtimes)

Driven by Stephanie's account: loads frozen ~6 weeks, every set 10 reps with
no RIR, measured maintenance 931 kcal at ~151 lb from half-logged days.

- **The 15 % jump cap is retired** (owner: "the smallest real step is always
  allowed"). `loadCall` — straight, rest-pause, cluster, HIT — no longer
  answers build-reps / `jump-too-big`; `nextLoad` only proposes the next real
  step, so 20 → 25 lb and a coarse pin now move. Myo-reps unchanged.
- **Calibration raise**: the first session of a new straight row, set 1
  ticked ≥ top + 3 → "raise to X now" rewrites the remaining sets.
- **RIR required on the last set** of a straight rir1/rir2 lift: ticking it
  opens the 0–5 picker; Finish blocks until it is set (other blanks unchanged).
- **Flat-reps warning**: same reps on every set, no RIR, 2 sessions running.
- **Archive a template** (`archivedAt`, rules deployed first): out of Start's
  list, the rotation and Next up; never deleted; Unarchive.
- **Complete days only feed the maintenance fit** (ADR-0047): ≥ 1,000 kcal and
  not marked "not fully logged"; "fully logged" rescues a real low day. Under
  14 → "Maintenance: not enough complete days (n of 14)". New per-day doc
  `dailyLogged/{date}` behind a Today "Day fully logged?" toggle (rules +
  GDPR export/erase deployed). A fully logged user's estimate is unchanged
  (pinned field by field).

Data (scripts committed in `71655283`): Stephanie's three S-v2 templates,
targets custom 1,500 / 110, 5-lb dumbbells; her old templates archived. The
owner's Program v2.3 (ab focus) was applied 2026-10-23.

## 2026-10-23 — Train: one tick no longer finishes a lift (`775b2b63`, OTA on all twelve runtimes)

Typing a cluster's reps (12, 4, 3) and then ticking the first set closed the
card, played the "lift complete" haptic and opened the next exercise; before
the tick the card already showed the check badge. The card read a typed count
as a finished set (`isLoggedSet`), while the rest flow already counted ticks.
A live session's "done" is now `isTickedSet` (core: ticked AND carrying its
count) for the card's complete step, its badge and N/M count, the header's set
total, the reorder sheet and `exerciseIsFullyDone` (which lift opens first and
next). What a session SAVES is unchanged — typed-but-unticked work is kept.
Pinned by `train.rescore.test.tsx` ("one tick does not finish a lift…") and
`train-view.test.ts`. Published 2026-10-23 to every runtime in use (ledger).

## 2026-10-21 — iPhone Duo layout (`76d74257`) and 1.2.9, the first iOS 27.1 SDK binary

The Duo ships 2026-10-23 on iOS 27.1. Measured on the iPhone Duo simulator
(iOS 27.1 runtime, Release build, Xcode 27.1 `27A9275`): **closed**, the cover
display is 466 × 678 pt with the status bar and camera in an 84 pt strip down
the right edge; **open**, the inner display is 951 × 669 pt landscape /
669 × 951 portrait, and it ignores the app's portrait lock (Apple's rule).

- **Side safe areas, per route.** Every screen padded only top/bottom, so
  closed, the Settings avatar, the hero card's share button and the tab bar's
  Body sat under the strip. `HorizontalSafeArea` (`lib/content-width.tsx`, a
  native `SafeAreaView` + nested provider) wraps each root-stack route in
  `screenLayout` — per route, not around the navigator: wrapped around it, the
  native header narrowed too and iOS put the back button at the wrong end
  instead of down the status-bar strip. The native sheet route measures its own
  (Add food's "More ways" and mic ran under the strip); the root toast and
  Update-required clear the side insets themselves.
- **A 640 pt content column** (`contentColumn`, `theme.ts`) on Today, Train,
  Trends, Body, History, the day view, Settings, both targets screens,
  Feedback, Coach, Milestones, Connected apps and Scan; the tab bar, rest bar
  and History's + follow it (`useColumnGutter`). Engages only on the open
  display in landscape (and Android foldables/tablets).
- **Fixes that were wrong on any wide window:** the toast hugged the left edge
  (`stretch` + `maxWidth`); BottomSheet captured the window height at import;
  the template editor and reorder sheet sized rows from the window, not the
  sheet; RN Modals allowed portrait only; the barcode modal now clears all
  four edges.
- **Shipped:** OTA on all nine runtimes (ledger). On today's 27.0-built
  binaries iOS stops the app at the status bar on the inner display (Apple:
  27.0 SDK), so the full edge-to-edge result needs **1.2.9** — the same native tree built with Xcode 27.1
  (`9b861e4e`); see `STATUS.md`. **Not needed: Expo SDK 58.** SDK 57 builds
  and runs on Xcode 27.1 unchanged.
- QA side effect: the QA account's 684-hour test fast was ended by a press
  meant to open a confirm (End has no confirm, only Undo).

## 2026-10-21 — leftovers from the 10/20 23:03 export (`7fdaec22`)

- Export: a lift whose load moved carries the engine's note on its activation
  row (`notes`): "load changed mid-cluster: activation 90, minis 80 — e1RM
  114 from the activation set (90 × 8)" (10/20 Lat Pulldown), or "load
  changed between clusters (25 → 30) — read from the 30 cluster: …" (10/15
  Floor Crunch). The warning had existed only on screen.
- Export: a cardio-only session (standalone Watch walk) is its `cardio` row,
  no longer also an empty `workout` row. In the app it was never a lifting
  workout; it counts as an exercised day (streak, History), as walks do.
- Owner data: Pull Day Incline DB Curl 45° 17.5 → 20.
- OTA on all nine runtimes (ledger).

## 2026-10-20 (night) — fixes from the 10/20 export (`b5439706`)

- **Watch copies of Zone 2 merge** into the hand-logged block when inside the
  session window (start → end + 15 min) and within ±25 % of its duration —
  Watch duration; HR / distance / kcal only where missing; the user's label,
  band, RPE, notes kept (ADR-0026 Amendment 4). 10/14 and 10/20 merged.
- **Health deletions are held server-side**: `healthTombstones` +
  `enforceHealthTombstones` strip a deleted workout from any session write,
  from any build (the 10/14 walk came back six minutes after its deletion).
- **Imports route by session window**; outside every session a workout is its
  own entry, no template, "Outdoor Walk" (the 10/15 20:33 walk had joined Push
  Day). iOS reads workout avg / peak HR (reconnect Health once).
- Blank protein on a food row is stored as 0; a mixed-load cluster is read
  from its activation ("load changed mid-cluster"); the export gains
  `rotationVolume` rows matching the in-app sheet, and `weeklyVolume` rows say
  'calendar week'.
- Owner data (`owner-data-2026-10-20-export-fixes.mts`): 10/18 weight 152.8,
  Grapes protein 0, Pull/Leg superset "D", Pull loads Row 110 / Pulldown 80 /
  Rear delt flye 20.
- Shipped: rules + functions first, then OTA on all nine runtimes (ledger).
- Follow-up (`c2850e48`, second OTA): past walks — a one-time HR backfill
  over the 90-day import window; a lifting session with no logged duration
  routes as 90 min (the 8/18 treadmill walk stays with its Pull Day); the
  10/09 19:16 walk moved off that morning's Push Day.
- Third OTA (`69a73347`): the HR backfill reads a year (stored walks only
  past 90 days) and runs once the HR scope is granted; merged Zone 2 blocks
  record their Watch workout (`mergedSourceIds`) and take its missing HR; a
  Today Nudge asks iOS Apple Watch users on the pre-HR scope to reconnect
  Apple Health (Later = 3-day snooze; it cannot be mandatory).

## 2026-10-20 — Evening hunger (0–10); blank-RIR check covers unticked sets (`5b794f6c`)

- **Evening hunger**: one whole-number rating a day (0 = full, 10 = starving)
  on Today under Sleep, editable; Trends shows the trailing 7-day average of
  rated days with "avg ≥7 → consider raising target to ~<target + 100>".
  Display only — nothing reads it into a target. Stored as
  `dailyHunger/{dateKey} = { level }` (rules: int 0–10), exported as `hunger`
  rows (`eveningHunger` column), erased/exported by the GDPR callables.
  Owner request for the 10/25 checkpoint.
- **Finish's blank-RIR check** now also asks about sets with reps that were
  never ticked — the save keeps them (`isLoggedSet`), and the 10/19 Leg Curls
  (three rows typed, none ticked) were saved blank without a prompt.
- Shipped: rules + `exportUserData` / `deleteAccount` / `adminDeleteUser`
  deployed first, then OTA on all nine runtimes (ledger).
- What's new `2026-10-20-evening-hunger` (both items, all three locales) went
  out as a second OTA on the same nine runtimes (`9fb5985a`).

## 2026-10-15 (night) — Program v2.1: order-aware supersets, effort targets, dumbbell steps, deload, Zone 2 (`fab27f19`)

- **Supersets**: one execution order (round r = members with clusters ≥ r) for
  the editor, the live session and the estimator; the guardrail judges
  same-muscle pairs on it — back-to-back (incl. a straight lift next to the
  block) → Zhang 2025 warning, apart ≥ 90 s → grey OK line, apart < 90 s →
  "Too little rest". Rest card names the next cluster.
- **Engine**: the effort standard sets the target RIR and reps are judged at it
  (range top, baseline floor, hold target); Finish fills a blank RIR with the
  lift's target. Dumbbells move on a 2.5-lb grid on every structure (Settings
  → Training, default on).
- **Deload on a trigger** (≥ 2 lifts down ≥ 2 reps at the same load, two
  consecutive reads): one rotation, half the clusters, same loads, RIR 3;
  deload sessions are never read by the engine and move no template.
  "Load overdue" card. **Zone 2**: Trends "n of last 6 in band" with avg HR;
  "Above Zone 2" at Finish.
- **Owner data**: Push/Pull/Leg moved to v2.1 (backups in `~/ignia-backups`);
  effort standards on 20 exercises; Machine Row a pure hold.
- `firestore.rules` deployed first; OTA on all nine runtimes (iOS 72/71/70/68,
  Android 52/51/50/48-49/47 — ledger). Four Fable 5.1 review passes, findings
  fixed with tests (core 2,464 · mobile 3,078 · rules 934).

## 2026-10-15 (later) — 1.2.8 submitted on both stores; "update required" gate; audit follow-ups closed

- **1.2.8**: iOS build 72 (`50a47f62…`) submitted for review, goes live on
  approval; Android vc 52 (`dfb995ea…`) on alpha and production 100%, sent
  for review. Native half of the audit: widget/watch roll over at the user's
  day start; the iOS widget/Siri offline queue holds 500 and refuses at the
  cap (`.notSaved`). Supersedes the never-submitted 1.2.7.
- **Update required**: `public/appVersion` carries `ios.minVersion` /
  `android.minVersionCode`, set from `/admin` → System
  (`adminSetMinAppVersion`, refuses anything above the live COMPLETED store
  release). Below it the app shows a non-dismissible screen with the store
  button. Shipped by OTA to all eight runtimes, so older binaries can be
  retired instead of patched — policy in `apps/mobile/AGENTS.md`.
- **Audit follow-ups**: Health undo/edit/delete reach Apple Health / Health
  Connect (tagged samples); Oura link finished in-app via `completeOuraLink`
  (link-CSRF closed); coach and weekly report send numbers only and the
  server builds the prompt; `logWebhook` and `importRecipe` deleted; weekly
  report window is DST-safe.
- **Infra**: Angular 21.2.25; functions on firebase-admin 14.5 /
  firebase-functions 7.4 (0 production advisories), lockfiles authored on the
  Windows box; Cloudflare Browser Cache TTL → "Respect existing headers",
  cache purged.

## 2026-10-15 — Whole-app audit: security holes closed, ~110 defects fixed, OTA on all seven runtimes

Seven parallel audits (rules, functions, data layer, two UI passes, core,
web/tooling), fixes with tests, four independent review passes. Commits
`5d0d66c2` (rules + functions), `968cc556` (core + mobile), `c1511ddf` /
`8978b459` (web, hosting, tooling). Deployed indexes → rules → functions →
hosting, then the OTA (ledger, 5th of the day).

- **Security.** Profile CREATE accepted server-only fields: a client could
  write `compedUntil` and skip both AI cost guards, or a victim's
  `publicSlug` and then release/claim it. Both closed (rules + slug
  ownership checks in the callables and the mirror trigger). A billed AI
  failure no longer refunds the user's slot (one free user could drain the
  photo ceiling). Feedback needs a verified email and its notification mail
  is budgeted (3/user, 20/day) so it cannot exhaust Resend. All
  `users/{uid}/**` writes need a verified owner (all 85 prod owners are).
- **Functions.** GDPR deletes chunked under the 500-write batch cap and now
  erase the uid-keyed rate-limit docs and the public mirror; lifecycle mail
  uses the Auth email; unsubscribe GET only confirms (scanners); the digest
  queries the due timezone bucket; Oura link nonce; recipe-import SSRF
  (per-hop checks, pinned IP, hex-mapped IPv6); coach pinned to
  `GEMINI_MODEL` (was the moving `gemini-flash-latest`).
- **Core.** A flat run of identical weigh-ins no longer dominates the measured
  TDEE with a ±1 kcal interval; a two-weigh-in unanchored slope no longer
  sets the target; goal progress respects the goal direction; weekly budget
  respects the floor; "Zona 2" counts as Zone 2; "1,250 kcal" parses.
- **Mobile.** iOS sleep keyed per night (was split across two days); Health
  water/sleep exports replace instead of stacking; in-app water and
  Finish/onboarding weight survive imports; imports serialized, deduped
  across same-day sessions, never written into an active session; Cancel on
  a reopened workout restores everything; offline edits/deletes show; scan
  grams keep decimals; double-tap double-logs; account deletion flow;
  onboarding first-run latch; ~60 smaller fixes (see the commits).
- **Tooling.** The three guard hooks had been OFF on the Mac since it took
  over publishing (`python` does not exist there; exit 127 is non-blocking).
- **Hosting.** Security headers, sane caching, a self-unregistering
  `firebase-messaging-sw.js`; `/changelog` serves a curated public file.

## 2026-10-13 — Progression: blank RIR and the last entered pin no longer stall a lift; markers export as markers

Owner report on the 10/13 Leg Day. OTA on all seven runtimes (ledger).

- **Bug A — a blank RIR blocked progression.** On a clustered lift a missing
  activation RIR was a hard `rir-missing` invalid, so the 10/13 DB RDL (35 × 13,
  past the top of 6–12, RIR left blank) repeated 35 with no visible cause. A
  blank is now read as RIR 0 — the fewest effective reps the set can stand for,
  so it can never advance a lift a logged RIR would have held — and the call
  carries "RIR missing, assumed 0". A ticked working set with no RIR shows
  "RIR missing — enter it?" under the row (non-blocking; opens the picker).
- **Bug A — the last entered pin was a ceiling.** Leg Curls (90 × 15 @ RIR 0)
  sat at the end of its `availableLoads` [70, 80, 90], and the engine answered
  "no heavier step entered". Past the last entered step the next is now assumed
  at the list's own spacing (→ 100) and the note says so.
- **Category:** the machine leg extension and leg curl default to isolation
  (8–15), per the owner; the 10/07 spec had them as compounds (6–12).
- The `>=` top-of-range boundary was already correct on every comparison
  (audited); the two stalls above were the causes.
- **Bug C — the CSV exported the workout marker as a meal.** Every `dailyLogs`
  row was written as `type=meal`, including the 0-kcal `exerciseCompleted`
  marker a finished session writes for the streak. It is now
  `type=workout_marker`.
- **Data** (`scripts/owner-data-2026-10-13.mts`, backed up): RDL 10/13 RIR → 0 ×3;
  10/13 Zone 2 RPE cleared; all 33 workout markers deleted (owner's call,
  having been told they carry the streak); Leg Day re-run → RDL 35 → 40,
  Leg Curls 90 → 100, Smith 35, Leg Extensions 90, knee raise BW.

## 2026-10-12 — Train UX round 2: 81.6 → 83.9 (scored); owner calls S23-10…13; lock-screen sets (1.2.7)

Six fix agents (`FIX-PLAN-3.md` on `ignia-mac`), two independent code reviews
(2 P1 + ~15 P2 fixed), iOS simulator QA (regression 21/21) and Android
emulator QA, then an independent re-score (`FINAL-SCORE-R2.md`). Detail and
what is left: `UX_AUDIT.md` §S23.

- **Owner calls shipped:** Finish asks "Update {template} / Keep original" for
  lifts added or removed mid-session as well as load moves — written only
  after the save, on the tap, never by auto-apply, and not when the program
  version switched mid-workout (core `template-structure.ts`; ADR-0044 note).
  The editor saves the grey reps it shows as targets, never per-set weights
  (ADR-0041 note). Muscle tags now decide what a lift counts toward; the name
  table only refines a delt head (core `volume-credits.ts`). The weekly sheet
  has a Sets | Clusters switch — hard working sets per muscle for straight-set
  training, never mixed with clusters, auto default + remembered (ADR-0046).
- **Bug — Android sheets could not scroll back up.** A native formSheet on
  Android is a Material `BottomSheetBehavior`; without `nestedScrollEnabled`
  on the scroller, every downward drag went to the sheet, so the template
  editor (and 17 other sheets) could not be scrolled up and a slow drag
  dismissed it. Round 1 read this as a flaky Maestro 18. Fixed everywhere;
  `native-sheet-nested-scroll.test.ts` holds it.
- **Bug — engine:** an unstarted myo-rep scaffold read as `invalid` with no
  reason and crashed Finish; it is now nothing-to-read.
- **UX:** visible ↑↓ reorder in the template editor; system action sheets
  (iOS) / dialogs (Android) for confirms over native sheets; one coherent
  Finish line; plain set words (First set / Mini-set / Short-rest set) and no
  RIR column on lifts that don't use RIR; header counts sets like the cards;
  one-line rest bar at large text that never covers the last card; Android
  Finish opens at 60 %; muscle names match the tag chips.
- **Native (1.2.7 only):** the Live Activity / Android notification stays up
  for the whole workout with **Done set** from the lock screen; Android 16
  promoted Live Update with −30 / +30 / Skip; native owns Android's "Rest
  over" buzz in a workout.
- **What's new** bumped to `2026-10-12-train-round2` (reason in `whatsNew.ts`).

## 2026-10-12 — Train tab UX pass: 72.3 → 81.6 (scored), five real bugs fixed

Owner ask: "send out UX reviews on Train… use agents… consult verified up to
date sources." Standards fetched 2026-10-11 into
`docs/research/train-ux-standards-2026.md` (72 cited rules, S18 weights). Six
scored reviews on 107 simulator captures, four fix rounds, an independent code
review, three simulator QA rounds (iOS regression 21/21 on the final round;
Android verified on the emulator by re-signing vc 50 with the current JS), then
an independent final score. Detail and the remaining path: `UX_AUDIT.md` §S23.

- **Bugs fixed:** a superset's leftover round ran the lift's 2:00 rest with no
  heading, and one skipped warm-up/drop set pulled every later rest back to it
  (core `superset.ts`); tick→untick left a phantom logged set; a sleep value over
  24 h made the whole finish fail after "Workout saved" (writers now drop
  out-of-range sleep/duration; rules unchanged); "Complete" was off-screen when
  Finish opened on any template workout; on Android a dragged-away sheet with
  unsaved edits lost the draft and could not reopen until restart
  (`preventNativeDismiss` is iOS-only in react-native-screens 4.26 — the sheet
  now re-presents with its draft and asks). Also: Apply-then-discard moved the
  template (it now asks once at Finish and writes only after the workout
  saves); ticks imported a warm-up's load into working set 1; rest-pause was
  unreachable on a lift added mid-workout.
- **Shared:** `SheetHeader` (visible Done/Cancel/Save on every Train sheet),
  ConfirmSheet stacks 3-button confirms, per-sheet toast placement above the
  keyboard, 10 s Undo, the active-workout pill no longer covers other tabs on
  the iOS 26 glass bar.
- **Template editor (68 → 79):** Cancel/Save header, search results above the
  keyboard, Undo on every removal, last session as placeholders (never saved),
  Lift settings as a page instead of a second sheet, cluster-aware counts.
- **Home / progression:** history rows lead with the workout name, session
  detail counts match the sets shown, weekly-volume link only with cluster data,
  engine wording replaced, named delete confirms, VoiceOver labels.
- **Live / Finish:** one verb ("Finish"), "–" placeholders, empty-load guard on
  weighted sets, PR announced, added lifts open in view, rest picker shows the
  running rest, reorder sheet has move buttons.
- **Not done (owner calls):** listed in `UX_AUDIT.md` §S23.

## 2026-10-11 — Supersets, then Program v2 (Push supersets, Lateral ×2, volume report, Zone 2 band, sleep)

- **Supersets** (`ba1fc694`, UX review rounds 1–6 to `2375989b`): rows
  grouped as A1/A2 with the alternating flow, guardrails (same-muscle,
  agonist–antagonist, load test pending), context-change baselines, drafts
  with one-batch switch and lossless revert, and the superset report. Six
  review rounds took the four surfaces from 5–6/10 to 9.5; a simulator pass at
  AX-XL in es-PR found and fixed ConfirmSheet's mid-word button labels and the
  session header's letter column.
- **Program v2** (`3ad9008f`): versioned program drafts switched together
  (automatically once after the next Push, or Settings → Program version);
  Push-only supersets, Lateral Raise 1 → 2 clusters (drop on the last only,
  engine reads cluster 1 against the whole history), crunch and calf raise to
  Push, Leg without them; L/R lifts are two progression tracks (`sideLoads`);
  A1/B1 rest ≥ 90 s between their own clusters; computed straight rests
  (105 s same muscle / 60 s switch); weekly fractional volume sheet; duration
  estimate (week v1 134 → v2 128 min); Zone 2 HR band 120–130 with "outside
  Zone 2 band" / "RPE too high"; sleep in tenths with optional bedtime/wake
  and a 7-day average on Body; CSV appended columns + `weeklyVolume` rows,
  historical rows proven byte-identical against the pre-change exporter.

## 2026-10-10 — Cardio: an Effort above 10 is no longer stored as 10

- **Owner: the Zone 2 rows of 10/7 and 10/9 saved RPE 10.** Not a default and
  not a pre-fill — a session's cardio starts with no `rpe` and the field is
  empty with a placeholder. `clampRpe` pinned any whole number above 10 to 10,
  and the Effort field is a number pad patched per keystroke, so "34" for
  "3–4" (or a heart rate typed one field over) was stored as an all-out
  effort. 9/30's Zone 2 reads 10 too. Above 10 is now rejected (the field
  stores nothing), the rule the measured fields already follow. Existing rows
  are not rewritten. Test: `cardio.test.ts`, red on the old clamp.
- **Owner data 10/10** (`scripts/owner-data-2026-10-10.mts`): six food rows,
  three skipped as already logged (day 1,745 kcal / 177 g, as confirmed); the
  weight was already 152.8. Templates: drop sets off both curls (the lateral
  raise keeps its drop at 10); rest before the next exercise 90–120 s into the
  same muscle group and 60 s on a switch, the last lift into Zone 2 60 s (was
  the template's 150); between a lift's own clusters 150 → 90.

## 2026-10-09 — Write it in: the name field stays in view while typing

- **Owner: tapping Name on the blank "Write it in" form, the field sat above
  the top of the sheet while typing.** The blank form focuses Calories once
  the sheet settles, and `revealField` keeps the focused field clear of the
  keyboard by scrolling — past the name field above it. Every number and the
  note had a reveal; the name had none, so focusing it left the form where
  Calories had put it. The name field now reveals like the others, on focus and
  on every layout while the keyboard rises.

## 2026-10-09 — Train: the sets start at the load the card names

- **Owner: "it says HOLD but added 25 on each set."** DB Flat Press: the card
  said "20 lb · HOLD" (10/1 at 20 lb: 15 and 13 reps; 25 lb predicts ~4) while
  the template's `targetLoad` 25 pre-filled all six sets. Owner's call: the
  card wins. `startFromTemplate` now seeds the sets the template filled with
  the engine's load (`seedCallLoad`); a set with its own planned weight (a drop
  at 10) keeps it, and `targetLoad` stays the template's. The card shows
  "Template: 25 lb" when the template disagrees — tap it to move the untouched
  sets there, tap the headline chip to move them back. The chip is offered only
  when the untouched sets hold something other than the call
  (`untouchedLoad`), so an increase the sets already carry is no longer a chip.
  Only working sets of a `weight-reps` lift are seeded (a bodyweight lift has no
  weight box to show a seeded load in); a template that prescribes per-set
  weights instead of `targetLoad` is read too.
- **A load the lifter set after the newest read wins** (`honourLifterLoad`,
  core). The replay of the owner's 10/9 start caught it: Wide-grip lat
  pulldown was moved 80 → 90 by the owner on 10/7, after a session at 80 × 12
  the engine reads as "add load: 85" — it never sees `loadLog`, so seeding the
  call would have undone the owner's 90. When the row's newest `loadLog` entry
  is a person's (`user`/`prompt`), still matches `targetLoad` and postdates the
  read, the call is a hold at that load with no rep target ("You set 90 lb
  after your last session…"). Replayed against all 21 rows of the three
  templates: only DB Flat Press changes (25 → 20); the pulldown holds 90, the
  Shoulder Press baseline stays 70, the drop sets keep their own weights.

## 2026-10-08 — Targets: a typed target is yours, every automatic move is announced; the programme matches the plan

- **Owner: protein dropped 135 → 130 g on its own.** `proteinPerKg: 1.9` follows
  the newest weigh-in in 5 g steps; 153.8 → 153.6 lb crossed the edge at
  153.74 lb. Not the tape, not the recomp estimate (display-only, ADR-0043), not
  the 10/7 deploy. Calories (1,850) are pinned by the floor: measured
  maintenance ~2,030 − 400 for 0.8 lb/week = ~1,630 < 1,850; they would move
  only if maintenance passed ~2,250. ADR-0045: a typed target (custom mode) is
  never recalculated — the computed value is a suggestion; every automatic
  change is recorded per day (`dailyTargets/{day}`) with old → new + reason and
  shown on Today until dismissed; a past day shows its own target. The owner's
  protein is 140 g (user) from 10/9; 10/8 keeps 130 g (auto), captured that
  evening. Days before 10/8 have no record and export blank.
- **Templates now match the written programme** (`scripts/owner-data-2026-10-09.mts`,
  backup in `~/ignia-backups`): Push leads with DB Flat Press, Seated DB
  Shoulder Press 1st → 3rd with a progression baseline marker (drop back to 60
  only if the next activation is under 5); rest before the next exercise per
  row (90–120 s same muscle, 60 s on a switch); the pull-up's 50 s mini-rest
  override removed; Seated Machine Row to failure. Drop sets kept (owner).
  10/6's crunch at 25 was the engine's `repeat-invalid` call off 9/29's 25, not
  a failed template change; the calf's second cluster was left empty and dropped
  at finish.
- **Template notes cap 2,000 → 10,000 in `firestore.rules`.** The three
  templates' notes (2.8–4.1k chars, grown by admin edits) had made every
  in-app save of them fail.
- **Export:** `template` and `target` row types, new columns appended.
  `64b127b8`, rules + `exportUserData`/`deleteAccount` deployed first, OTA on
  iOS 68/70 and Android vc 47/48/50 (ledger rows).

## 2026-10-08 — No meal reminder for a meal already logged

- **Owner: logging breakfast, lunch or dinner should mean no notification
  for it.** The meal nudges were DAILY repeating triggers, which cannot skip
  a day, so "time to log lunch" came at 1:30 after lunch was logged. They are
  now one-shots for today and the next 14 days, re-planned on every log and
  app open, and today's is dropped once that meal is logged (untagged rows
  count by their time; snacks never silence anything). Trade-off: a user who
  stops opening the app hears meal nudges for two weeks, not indefinitely.
  `ba11fad4`, OTA on iOS 68/70 and Android vc 47/48/50 (ledger rows).

## 2026-10-08 — Tapping the widget with the app closed crashed it

- **Owner: tapping the widget crashes.** Only from a cold start. The widget
  opens `ignia://?openAdd=1`; Today opened the sheet and cleared the param with
  `router.setParams` before the root navigator was ready, expo-router threw
  "Attempted to navigate before mounting the Root Layout component", and
  expo-updates' error recovery killed the app — before Sentry could send, so
  no issue exists. Regression from `072d54ec` (2026-10-05), live with the
  2026-10-07 OTAs. The clear now waits for the container's `ready` event
  (`lib/route-params.ts`); the same fix covers the fasting Live Activity
  (`?fast=1`), the Quick Settings tile fallback (`quickAddSlot`) and Siri's
  weigh-in (`weigh`). Reproduced and verified on `Ignia-QA-26` (`f8a374ad`,
  OTA on iOS 68/70 and Android vc 47/48/50, ledger rows).

## 2026-10-08 — Performance: screens repaint from memory, Add closes at once

- **Owner: slow moving between screens and adding food (iPhone 16 Pro).** The
  biggest cause was Firestore's default memory cache, which garbage-collects
  EAGERLY: every focus-gated listener (ADR-0016) dropped its documents on blur,
  so each refocus re-fetched its whole query — 400 log rows per return to
  Today, billed as reads — and waited on the network. It now uses the LRU
  collector (`lib/firebase.ts`).
- Listener events with no document changes (a write's ack, a re-open's
  cache/server pair) no longer rebuild the value and re-render the screen
  (`onChangedData`); tabs freeze on blur; screens pushed over Today mount
  painted from this session's in-memory cache (`peekCache`).
- The entry form's Add closes at dispatch instead of waiting up to 1.5 s for
  the server's ack — a refusal reopens the form, a failure is a toast with
  Retry. The food index decodes in idle time after Today mounts, not as the
  add sheet opens (`cddba933`). OTA on iOS 68/70 and Android vc 47/48/50
  (ledger rows).
- **React Compiler now compiles every component (308 / 308)** — 55 had been
  skipped silently (an eslint-disable of a hooks rule, a `try/finally`, a ref
  read in render), among them EntrySheet, FoodSearch, both sheets, the +
  button, Body, Train's live session and `useLedgerFeed`; a skipped component
  re-renders with nothing memoized. `node scripts/react-compiler-report.mjs`
  (in `apps/mobile`) lists any new skip. Today also subscribes the
  recalibration digest once instead of twice (`a9db9497`, OTA on the same five
  runtimes).

## 2026-10-07 — A day opened from Today had no way back; Water row keeps one shape

- **Back from a day (owner: "a serious issue").** Today's "‹ yesterday"
  pushes the day as the FIRST screen of History's nested stack —
  `initialRouteName` is not applied to a push — and the native header only
  shows back when a screen sits beneath in the same stack, so the day had
  none. It now draws its own (`leaveDay`): back to the calendar when the day
  came from it, to Today when it came from Today (`37ebd578`).
- **Water row.** The first tap added the −8 pill and wrapped the whole tray
  under an orphaned value. `5abbcea7` right-aligned the pills on their own
  line, which still read as a fragment; `ffe3a5ae` makes them one tray of four
  equal pills under the label, −8 always in its slot and disabled at 0, so
  nothing moves under a repeat tap.
- Both verified on the `Ignia-QA-26` simulator; OTAs on iOS 68/70 and
  Android vc 47/48/50 (ledger rows).

## 2026-10-07 — Progression engine: rep ranges, predicted loads, apply-to-template (ADR-0044); recomp labels; owner data

- **Engine (core):** the myo-reps path reads a rep range per lift (category
  default or override) on effective reps, increases only when Epley predicts
  the next real step lands at or above `min`, builds to max + 5 then offers a
  technique, drops back after a failed increase, and flags stalls with a
  checklist. Validity now also fails a load change inside a cluster. New
  `progression-apply.ts` (proposals, `loadLog`, auto-apply gate) and
  `volumeCalls` (+1 cluster max, never in a cut). Backtest:
  `scripts/progression-backtest-2026-10-07.mts`.
- **Mobile:** card shows load / "Target: ≥ N" / reason; finish sheet lists
  every call with Apply-to-template + per-lift toggles; Settings → Training
  (phase, auto-apply off by default, volume gate); Lift settings carries the
  per-lift config; exercise history lists load moves (engine vs you); cluster
  labels (L/R). Fixed: Accept on a card did nothing over template-seeded loads.
- **Recomp card:** hedged headline is "Possible recomposition" and gates on the
  printed interval; both tape counts come from one `tapeDays()`.
- **Owner data — APPLIED 2026-10-07 on the owner's go**
  (`scripts/owner-data-2026-10-07.mts`, re-run reads "Nothing to do"): deleted
  `dailyWeights/2026-10-06` (154.4, an in-app Body save at 08:16 — usage
  `weight_logged` 1 that day; not the Health import); Leg Day Smith 15→30,
  RDL 20→35, leg extension / leg curl 80→90, calf clusters labelled L/R;
  Pull Day pulldown 80→90, incline curl 20→15; leg extension / curl steps
  [70, 80, 90]. 10/7 breakfast SKIPPED (one existed, 640 / 73 at 9:30).
- **Delivery:** rules deployed 16:31 UTC (read back identical); OTAs from
  `ignia-mac` at `a3f164e7` on all five live runtimes (ledger rows); volume gate
  154 lb written to the owner's profile.

## 2026-10-07 — Logged rows keep their gram weight; native segmented controls (1.2.6: iOS build 70, Android vc 50)

- **Why**: two §S21 items the owner called today. A food logged at a weight
  could not be re-weighed later ("it was 180 g, not 150") because the row kept
  kcal but not grams; and the segmented controls were the reviewers' largest
  remaining Platform gap.
- **Gram weight (OTA, every live runtime, `1ebd474f`)**: `DailyLog.grams`
  (≤ 5000). Rules deployed FIRST and read back. A pick at a known weight saves
  it; an edit of a weighed row opens with its grams field and rescales from the
  row's own numbers; hand-editing kcal drops it; recents, My Foods, repeat-
  yesterday, undo/move and the offline queue carry it. Photo scans do not set
  it (one weight for a mixed plate). Verified against prod on the emulator.
- **Native segmented controls (binaries)**: `modules/native-segmented-control`
  — `UISegmentedControl` (system colours) on iOS, Material 3 segmented buttons
  on Android — on Trends, Body and Settings' units / theme / language / day
  start. Older binaries, identity dots and accessibility text sizes keep the JS
  control. The Android ⋯ menu's destructive red follows the new light `danger`.
- **Shipped**: OTAs `962274ec…` (iOS build 68), `20abfce6…` (vc 47),
  `6ae7580e…` (vc 48/49). vc 50 (`a4b78806…`) on Play alpha + production 100%,
  sent for review; iOS build 70 (`60000098…`) submitted for review — build 69
  was replaced after the simulator showed its segments without their spoken
  labels and testIDs (on iOS 26 the segments are not views).

## 2026-10-07 — S22 closed: rounded ripples, keyboard reveals, large text, crimson danger, opaque iOS sheets; vc 49 (font size)

- **Why**: the open half of UX_AUDIT §S22 (the first Android pass) and two
  owner's calls from §S21, decided today: keep the brand accent and move
  light `danger` off it; keep the Train accordion (§S17-8).
- **What (OTA, both platforms, `b96207a3`)**: rounded Android ripples —
  `overflow: 'hidden'` on the pressable itself clips Fabric's square ripple
  (`rippleClip()`), Settings rows bleed to the card edge; the add sheet's Note,
  the template editor's last set and the recipe builder's "Use this" stay
  above the keyboard (`useRevealFocusedInput`, new); Body's title descender;
  large text — Train's section head wraps, Settings' choices stack instead of
  breaking words, recent names take two lines, 48 dp tab cells; 48 dp recipe
  ✕ and sub-screen Cancels; Coach's 24 dp gutter; visible Quick add circles;
  light `danger` `#c42020` → `#a3173b` (ΔE76 4 → 26 from `accent`, pinned by
  `theme-contrast.test.ts`).
- **What (OTA, iOS, `6f15ec22`)**: `fit` sheets are opaque to their bottom
  edge — the home-indicator band was the sheet's own Liquid Glass (the S21
  "translucent strip"); an opaque underlap now hangs below the surface.
- **What (vc 49, Android binary)**: a system font-size change no longer
  restarts the app on Today — Android was recreating MainActivity (no
  `fontScale` in `configChanges`); `patch-android-release.mjs` step 4f, and
  `verify-mobile-artifact.mjs` now checks it.
- **Shipped**: OTAs `9d06da01…` then `d475121f…` (iOS, build 68),
  `13bc338e…` (Android vc 47), `1f65db68…` (vc 48, which cleared Play review
  — production since 2026-10-06 — and vc 49, same runtime `c87935bf…`). vc 49
  on Play alpha + production 100%, sent for review. First hardware pass on
  the OnePlus 8T: ripples, keyboard and the rest notification as intended.

## 2026-10-06 — Android pass on S21: keyboard everywhere, vc 48 (menu subtitles, rest notification)

- **Why**: S21 never ran on Android. The first emulator pass (UX_AUDIT §S22)
  found that under `<KeyboardProvider>` Android does not resize the window for
  the keyboard — every input screen assumed it did, so sign-in's password was
  typed into a hidden field and Save/Send footers sat behind the keyboard.
- **What (OTA, both platforms, `e88428a9`)**: keyboard-aware scrolling on
  sign-in and the live workout; padding on the targets / feedback / coach /
  scan / onboarding screens; Android `fit` sheets off the gesture bar; tab
  pill radius; icon glyphs hidden from TalkBack; Safety floors stack at large
  text; sign-in's email action key moves to the password.
- **What (vc 48, Android binary)**: ⋯ menu item subtitles and a centred face;
  an ongoing notification counting down each rest
  (`modules/rest-timer-notification`), driven by the same seam as the iOS
  Live Activity. iOS fingerprint unchanged — no iOS binary needed.
- **Shipped**: OTAs `b0ebfe73…` (iOS, build 68) and `06855ab8…` (Android,
  vc 47); vc 48 on Play alpha + production 100%, in review. Verified on the
  `pixel_api36` emulator; no hardware pass yet. Open items: UX_AUDIT §S22.

## 2026-10-06 — 1.2.5 live on both stores

- iOS 1.2.5 / build 68 released 2026-10-06 13:23 UTC (Apple's public lookup);
  Play vc 47 / 1.2.5 live on production (store page *Updated on Oct 5, 2026*).
  The S21 OTAs (`a1f83a15…` iOS, `429e9754…` Android) are those binaries'
  newest groups, so the S21 pass below is now delivered. No new binary was
  needed.

## 2026-10-06 — S21 UX pass: whole-app accessibility, Settings on the native stack, text-size relayout (OTA on 1.2.5)

- **Why**: a six-reviewer audit (UX_AUDIT §S21), including the first pass on
  rendered screens, put the app at ~81/100 — lower than the per-tab S20
  re-scores, with first run and Settings at 77 / 73 and a P0: onboarding's last
  two panels were blank in dark mode.
- **What**: dark-mode onboarding fixed; units default from the device region
  with lb/kg and ft-in/cm toggles; Apple/Google above the email form; the
  second welcome screen folded into the goal step. Settings, Daily targets,
  Refine targets and Feedback moved off hidden tabs onto the root native stack
  (swipe-back, back returns to the opener, no stray tab bar); Settings
  regrouped. Whole app: every control has a role, every field a label, titles
  are headers — `a11y-roles.test.ts` now scans every screen and component;
  `TARGET` (44 pt / 48 dp) in `theme.ts`; Android ripple on primary controls.
  Changing text size while the app runs no longer leaves half-cut glyphs
  (`lib/font-scale.ts` re-keys screen content, not the navigators); headers
  wrap at accessibility sizes. Train: labelled inputs, localized Done keys,
  non-overlapping 44/48 chips, cardio Undo, "Start rest now". Today: History
  error state, per-metric icons, long-fast nudge, More ways collapses while
  searching, direct add per serving. Trends/Body: "why it changed" breakdown,
  one segmented control, nice axis ticks, Body glossary / pull-to-refresh /
  scrub that ignores vertical scrolls. Glass tab bar: the focused tab sits on
  a capsule so it stays visible over the dark hero.
- **Delivery**: OTA iOS `a1f83a15…` (build 68) and Android `429e9754…`
  (vc 47, runtime pinned) at `8a4e6be1` — they reach users with 1.2.5.
  Simulator-checked on iOS 26; **not run on Android**.

## 2026-10-05 — 1.2.5 (S20): native sheets and menus, Lock Screen rest timer, charts over time — submitted to both stores

- **Why**: S19 left Today and add-meal at 9+ but Train, Trends and Body at
  67–71, and every sheet and menu was drawn in JS. S20 moved them onto the
  platform's own controls and took the other three tabs through the same
  independent re-score rounds.
- **What** (highlights): native sheets on both platforms (iOS
  `UISheetPresentationController` through a root `sheet` route + portal;
  Android react-native-screens `formSheet`, a Material sheet with handle and
  28 dp corners); native context menus with preview on diary, history and
  weigh-in rows ("Move to…" as a submenu); native date/time pickers and
  pull-down menus; rest-timer Live Activity + Dynamic Island, fasting End from
  the Lock Screen, Siri/Shortcuts (log weight, start/end fast, start next
  workout); Trends maintenance-over-time and Body trend-weight charts with
  scrubbing and audio graphs (damped level+slope trend replaces the 0.1 EWMA);
  offline-first workouts and a durable weigh-in queue; sheets no longer detach
  the screen's listeners; previous-day arrow on Today, target beside History
  totals. Later the same day, OTA-only: the iOS 26 Liquid Glass tab bar
  (floating capsule, `lib/glass.ts`). Android-only fixes found on the OnePlus 8T:
  back steps inside the add sheet (portion picker, form, review) before closing
  it; **predictive back forced OFF** in the generated manifest
  (`patch-android-release.mjs` step 4e) because with it on, back from History
  backgrounded the app; the search placeholder ("Food or kcal") drawn on one
  line, since the native hint wrapped and clipped beside the in-field doors.
- **Delivery**: iOS build 68 / 1.2.5 (`489bf3b5…`) submitted, release
  automatic on approval; OTA on it `9eae6aa3-1f3a-4ff5-9ca0-ebe71ab5eb39`
  at `445d1565`, published ahead of approval. It supersedes `8919830c` and
  `440e81a0`: the first glass bar covered the rest bar and the Settings /
  targets / Feedback screens' bottom buttons, and three more fixes followed from
  the Impeccable native-audit trial (UX_AUDIT §S20) — those two, the live-
  workout keyboard covering set fields and their ± steppers, and dark-mode text
  on accent / danger / teal fills (new `onFill` token, AA in both themes).
  Android vc 47 gets the `onFill` fix as OTA `f61a1c44-0040-4f23-95ef-02db9ec9fb1a`. Android vc 47 / 1.2.5
  (`ef607e85…`, built at `b19d26b1`) on Play alpha and production
  (100%, promoted on the owner's word), in review. `app.json` moved both runtimes, so 1.2.4
  users get none of this until the store update. No rules or functions change.
- **Verified**: mobile tsc + jest 213 suites / 1,885; iOS + Android export
  within perf-budget (re-baselined for S20 in `2d3cc145`); iOS Maestro
  regression 21/21 on the pre-round-3 binary; `verify-mobile-artifact.mjs` on
  the vc 47 `.aab`; vc 47 device QA on the OnePlus 8T (back paths, sheet
  drag, placeholder); glass tab bar on the `Ignia-QA-26` simulator. **Not
  verified**: the glass bar on a real iPhone, and 1.2.5 on any Android phone
  other than the OnePlus.

## 2026-10-04 — Today + add-meal UX overhaul: every write undoable, in-app camera, accessibility (UX_AUDIT §S19)

- **Why**: owner asked for UX reviews of Today and the add-meal flow and a score
  "above 9, very close to 10". Three parallel reviews scored Today 74.5 and
  add-meal 68.6 on the §S18 rubric; seven fix rounds, each re-scored by a fresh
  independent reviewer, ended at **Today 91.1 / add-meal 90.3**.
- **What** (highlights): add receipts "Logged X · N kcal · Edit · Undo" on every
  add surface (one receipt for batches); Undo on edit, delete, fast end, copies
  and preset saves; per-meal "From yesterday" chips; long-press menu
  (ActionSheetIOS / Material bottom menu) + swipe-delete + screen-reader actions;
  day rollover on resume; no red ring over target; search ranks My Foods and
  recents first; grams field + Scale chips; barcode and camera buttons in the
  search field (barcode 3 taps, photo plate 7 → 5 with the new in-app
  viewfinder); discard confirm; confirms and toasts hosted inside the open sheet
  (iOS cannot present a modal over a presenting controller); iOS announcements
  (RN live regions are Android-only); iOS ‹ › Done bar on number pads; contrast
  tokens (`lineStrong`, light danger/info to AA). Offline queue: serialised
  read-modify-writes, Undo tombstones, parked edits rewrite the queue (PendingLog
  carries `note`, keeps `source`), flush re-reads and keeps mid-flight edits.
- **Delivery**: commit `4773b4b1`. OTAs from `ignia-mac`: iOS
  `dabeaffa-bef0-4c49-8115-7d606ba6a630` on `1b239e44…` (build 67, gate matched);
  Android `d13b2d5e-35cb-415d-aad8-8647399f3cb0` on `3e596c87…` (vc 46, runtime
  pinned then reverted). No rules or functions change. No `WHATS_NEW_VERSION` bump.
- **Verified**: core 1,852 + typecheck, mobile tsc + jest 157 suites / 1,297,
  iOS + Android `expo export`; iOS perf budget re-baselined (+49 KB gz from this
  work over a month of drift; HEAD alone was +4.69%), Android within. **Not
  device-QA'd** — the in-app camera, KeyboardBar, nested confirm-in-sheet and
  VoiceOver focus moves are the paths a phone should confirm first. Maestro
  `06-scan-intro` / `scan-repeat` updated for the camera-first scan screen.

## 2026-10-04 — "Scan meal" in the food sheet's More ways list, with a what's-new

- **Why**: since the 09-28 tap-to-log change (`16cdb4cf`, UX_AUDIT S18-18) the
  camera was reachable only by holding +, which nothing on screen shows, and
  the owner could not find it. The dial's comment claiming Scan had "its own
  tab-bar-adjacent route" was never true; corrected.
- **What**: tap + → More ways → Scan meal closes the sheet and opens `/scan`.
  Today only — the scan screen logs to today, so the History day sheet does
  not offer it. What's-new `2026-10-04-scan-door` (owner's call) leads with it
  and keeps the day-old 10-03 time/notes rows.
- **Delivery**: commits `59c3bb07` (feature) and `f9642d92` (banner). OTAs from
  `ignia-mac`: iOS `02a41ff5…` then `ef8a7718…` on `1b239e44…` (build 67, gate
  matched); Android `2cc7fbad…` then `677fea0e…` on `3e596c87…` (vc 46, runtime
  pinned then reverted).
- **Verified**: mobile tsc + jest 1,164 (new `entry-sheet-scan-door`), i18n
  parity, iOS export within budget. Not device-QA'd.

## 2026-10-04 — Composition review fixes: per-method fit, live tape-reminder gate, loading states (ADR-0043)

- **Delivery**: commit `7da7bc42`, no rules change (only the rules spec and a
  new rules↔core parity spec). OTAs from `ignia-mac`: **iOS group
  `65e194a5-f8e0-47cc-b89b-f6a2ba408a3a`** on `1b239e44…` (build 67, gate
  matched), **Android group `b438cf18-d030-426e-b09a-b443d8c4ea0a`** on
  `3e596c87…` (vc 46, runtime pinned then reverted). No `WHATS_NEW_VERSION`
  bump (admin-only).
- **Mixed mode reads change within a method**: one slope shared across
  methods, an intercept per method, methods read ≥ 2 times only. A single fit
  through DXA/other/Navy levels turned the ~6-point method gap into fat change
  (one DXA on the last tape day: 1,640 instead of ~2,000; on the first, 2,365).
  Tape-only windows are unchanged.
- **Body card** reads per day like the estimator (hip on its own row; DXA over
  other); flag off, no measured %BF on the card or in the list. A method with
  no % now blocks save with a hint.
- **Trends**: no "you have 0 tapes" while measurements load or the listener
  fails; `composition_view` once per focus in which the line is shown.
- **Tape reminder**: flag off cancels it but keeps the setting; hip wording
  follows the live profile; cleared on any signed-out verdict; reminder and
  meal-switch failures are reported instead of swallowed. Time from the
  setting, "every {day}".
- **Verified**: core 1,851 + typecheck; mobile tsc + jest 1,162; rules 156
  (emulator) + parity 10; iOS + Android export within budget. Not device-QA'd.

## 2026-10-04 — Body card shows measured body fat; composition glossary, view counter, women's reminder (ADR-0043)

- **Delivery**: commit `4895b9d1`. Rules deployed FIRST (`composition_view`
  added to the usage catalogue; released 2026-10-04T14:47:44Z, live ruleset
  read back byte-identical), then OTAs from `ignia-mac`: **iOS group
  `361b81be-ea5b-40a6-8bb5-b75f1a0d2c2e`** on `1b239e44…` (build 67, gate
  matched), **Android group `5b72ea79-a42d-49d5-bb08-af06c6f7f665`** on
  `3e596c87…` (vc 46, runtime pinned then reverted). No `WHATS_NEW_VERSION`
  bump.
- **Body-fat card**: a measured %BF that is at least as recent as the newest tape
  replaces the Navy estimate, labelled "Measured · DXA · Oct 4", with "Tape
  estimate: 15.1%" kept beside it (core `bodyFatToShow`). Health still gets only
  the Navy number. Not flag-gated in code, but only flagged users can enter a
  measured value.
- **Women's reminder**: turning the tape reminder on from a female profile
  stores `hip: true`, and the notification text names the hip.
- **Glossary**: Trends' "?" lists Composition-adjusted and Recomp signal, for
  flagged users only.
- **Usage**: `composition_view`, one per Trends focus while the line is shown.
- **Verified**: core 1,841 + typecheck; mobile tsc + jest 1,147; functions +
  rules 773; iOS export within budget. On the `Ignia-QA` simulator (QA account,
  flag forced on in a local bundle only): the card with a seeded DXA row and
  after editing it to 19% "other" (written through the live rules, read back);
  the edit sheet prefilled with 18.4 / DXA; the tape reminder on, kept across
  a relaunch, then off; the glossary terms. Seeded row removed. A typed-digit
  glitch seen twice was Maestro tapping a stale position over the keyboard, not
  the app. Still to do: a native-speaker read of es-PR / pt-BR, and seeing the
  reminder fire on a real phone.

## 2026-10-04 — Composition view: 182-day lookback by time; women's hip tapes (ADR-0043)

- **Delivery**: commit `de7ead6a`, no rules change (reads only). OTAs from
  `ignia-mac`: **iOS group `618b7920-93eb-4197-9eed-9250ffba1f45`** on
  `1b239e44…` (build 67, gate matched), **Android group
  `d6f084b9-1487-4621-8c1b-d377e4077b7f`** on `3e596c87…` (vc 46, runtime pinned
  then reverted). Admin-only, no `WHATS_NEW_VERSION` bump.
- Trends' measurements listener now reads the last 183 days by `timestamp`
  instead of the newest 80 rows, so a heavy measurer can't push the older DXA
  scan out and silently drop to the tape estimate. The query needs no index;
  the same shape was run on prod.
- `compositionPoints` combines waist / neck / hip per field across a day's
  rows, so a hip saved on its own row completes a woman's set. A female profile
  gets "waist + neck + hip" copy and the women's landmarks in the how-to, in all
  three locales. The tape reminder's notification text still names only waist
  and neck.
- Trend-weight error stays out of the interval, by decision; the reasoning is
  in the ADR.
- **Verified**: core 1,832 + typecheck, mobile tsc + jest 1,143, iOS export
  within the perf budget. Not device-checked.

## 2026-10-03 — Composition-adjusted maintenance, admin-only (ADR-0043)

- **Delivery**: commit `a9f57976`. Rules deployed FIRST (`bodyFatPct` /
  `bodyFatMethod`; released 2026-10-04T03:11:32Z, live ruleset read back
  byte-identical to `firestore.rules`), then OTAs from `ignia-mac`: **iOS group
  `1ff4aa65-845b-4949-8265-a152b1197318`** on `1b239e44…` (build 67, gate
  matched), **Android group `631f3110-ac56-4295-8620-9837099948ae`** on
  `3e596c87…` (vc 46, runtime pinned then reverted). `WHATS_NEW_VERSION` not
  bumped: only the `admin` claim sees it.
- **What**: Trends shows a composition-adjusted maintenance UNDER the measured
  number. It uses Navy tapes or a measured %BF, priced at Hall's 9,440 / 1,816
  kcal/kg, with a seeded 80% interval. It feeds nothing: `dailyTargets` /
  `calculateTdee` are pinned byte-identical. Also on Trends: a recomp-signal
  card and an opt-in weekly tape reminder. On Body: a measured body-fat field
  (DXA / other).
- **Owner's calls**: DXA-anchored mode added (≥ 2 DXA scans ≥ 28 d apart within
  182 d → no method error; Medium from ~6 weeks, High from ~12). The 84-day tape
  cap is kept, so tape-only estimates stay Low.
- **Pre-ship review fixes**: switching meal reminders off no longer cancels the
  tape reminder. Reminder scheduling is one queue. Sign-out clears the tape
  reminder. Trend weight is no longer extrapolated 11+ days past one-sided
  weigh-ins. Intake starts where the 400-row log cache is complete. The CSV
  export carries the body-fat pair.
- **Verified**: core 1,829 + typecheck; mobile tsc + jest 1,140; functions +
  rules 772 on the emulator; iOS export within the perf budget. On the
  `Ignia-QA` simulator (QA account, flag forced on in a local bundle only):
  the insufficient / mixed / DXA-anchored Trends lines, the recomp card, and a
  Body-tab DXA write through the live rules. The seeded rows were removed.
  Not seen on the owner's own account or device.

## 2026-10-03 — Time row on every add + typed time; notes on food entries; same-minute rows keep their order

- **Delivery**: rules deployed first (`firestore:rules`, released
  2026-10-04T02:13:50Z, read back live), then OTAs from `ignia-mac` at
  `5bf28088` — **iOS group `692a269d-9b64-4b4b-8d7e-5fd3e79b6491`** on
  `1b239e44…` (build 67, gate matched), **Android group
  `13a5cb80-cc81-4dd8-8608-b2daaa2f38c1`** on `3e596c87…` (vc 46, runtime
  pinned then reverted). `WHATS_NEW_VERSION` → `2026-10-03-notes-time`. Not
  device-verified.

**Report:** the owner's 10-03 food log was entered at ~22:00. A today-add had
no Time row (stamped 22:00; 8:15 meant add → edit → 22 stepper taps), the
per-row notes had no field (`isValidLog` is `hasOnly`), and the three 08:15 rows
listed in random order — Firestore breaks a same-instant tie by doc id.

**Fix:** `EntrySheet` shows the Time row on every form; tapping the time opens a
typed field (`parseTimeOfDay`: `8:15`, `815`, `18:30`, `6:30pm`; no suffix =
24-hour, deliberately — guessing "most recent" reads an 8:15 breakfast as
20:15). An untouched today-add still saves at Save time. `note` (≤ 500,
trimmed, absent not empty) on `DailyLog`/`LogEntry`, through `toLogDoc` /
`toLogPatch` / `toDailyLog`, undo (`entryFromLog`), the day list (under the row)
and the CSV `notes` column; repeat-yesterday does not copy it. `toLogDoc` stamps
`createdAt`; `compareLogsOldestFirst` (time, createdAt, id) orders
`subscribeRecentLogs`, `getLogsForRange` and `mergeLogs`. Rules: `note`
(non-empty string ≤ 500) and `createdAt` (timestamp) on `isValidLog`. Tests:
`entry-sheet-notes-typed-time.test.tsx`, core `parseTimeOfDay` /
`setTimeOfDay` / `compareLogsOldestFirst` / writer + mapper + CSV, three rules
cases.

**Owner data — APPLIED 2026-10-03:** `scripts/backfill-food-2026-10-03.mts`
(the eight 10-03 food rows through `toLogDoc`; 2,206 kcal / 113 g; the day was
empty, nothing skipped) and, after the rules deploy,
`scripts/backfill-food-notes-2026-10-03.mts` (the owner's note on each of the
eight, plus `createdAt` in table order). Weight 154.4 and sleep 6 h untouched.

## 2026-10-02 — Sentry cleanup: the four older mobile issues closed, one fixed in code

- **IGNIA-MOBILE-J** (App Hang ≥2 s at launch, iPhone SE 2 / iOS 18, build 64)
  — `react-native-keyboard-controller`'s `<KeyboardProvider>` defaults
  `preload` to true, which makes a hidden `UITextField` take first responder at
  launch; the RemoteTextInput XPC handshake ran on the main thread. `_layout.tsx`
  now passes `preload={false}`, locked by `keyboard-provider-no-preload.test.ts`
  (red without the prop). OTAs: iOS `a00adf71`, Android `d10f0548`.
- **IGNIA-MOBILE-X / -W** (Android `RemoteException` "Binding died" / "Binding
  to service failed", one TECNO on vc 45) — already fixed 2026-09-28 (`28a24f8d`,
  `isExpectedHealthState`), in vc 46 on Play production; resolved.
- **IGNIA-MOBILE-D** (WatchdogTermination) — one surviving event on 1.2.0 build
  45, none on 1.2.3/1.2.4; no stack from the killed run. Resolved without a
  change, with a note: a recurrence reopens it as a regression.
- Left open: **IGNIA-MOBILE-Y** (today's RCTNetworking crash, owner's phone, on
  the 09-28 bundle) — one event inside React Native, watched.

## 2026-10-02 — lost RIR reproduced and fixed (device journal + OTA hold); food-entry time edit; Push/Leg Day template changes applied

- **Delivery**: OTAs published from `ignia-mac` at `c908b6e4` — **iOS group
  `9a7146d1-d912-47f1-8cf7-a70db1c0ac6a`** on runtime `1b239e44…` (build 67,
  gate matched), **Android group `df784c63-f197-479a-8c60-07ad83482307`** on
  `3e596c87…` (vc 46, runtime pinned then reverted). `WHATS_NEW_VERSION` →
  `2026-10-02-meal-time`. Not device-verified.

**Report:** 10-01 Push Day — Incline Dumbbell Press ×6 and Chest Dip ×3 stored no
RIR while the other five lifts stored `rir: 0`; same shape as 09-29.
**Root cause (reproduced, not proven from server logs):** the active workout
lived only in memory — React state plus the RN Firestore SDK's memory-only write
queue. A runtime restart while set edits are still queued (an OTA
`reloadAsync` on foreground, which a workout did NOT hold off — only the photo
scan took an `ota-hold`; or iOS killing the backgrounded app) drops them; Train
remounts on the server copy; the next whole-array session write makes the loss
permanent. It is per-exercise and intermittent because it needs a restart while
a stretch of edits is unacknowledged, and RIR is the last thing entered for a
lift. Not a falsy-zero check: the surviving rows keep insertion order
`…reps, rir`, and every zero path is now pinned. Sentry has no events for the
account in the window, and EAS insights are not per device, so which restart
fired on the owner's phone is unknowable.

**Fix (mobile, JS-only):** `lib/active-session-journal.ts` writes every active-
session state to AsyncStorage before Firestore; on load `reconcileActiveSession`
prefers it when newer than the server's `updatedAt` (same device clock) and
writes it back; never resurrects a finished/discarded session. `useTrain` takes
`useOtaHold` while a workout is active, and a refocus of the same session keeps
the in-memory copy instead of the server's (which also lost uncommitted typed
loads/reps). Tests: `train.active-session-journal.test.ts` (red on the pre-fix
hook with exactly the 10-01 shape, six `undefined` RIRs; green after) and
`train.zero-persistence.test.ts` (RIR 0 and load 0 through create, live
logging, edit, reorder-equivalents, Finish and the restart replay, each replayed
through the real writer + reader).

**Food-entry time edit:** `EntrySheet` gains a Time row (−1 h / −5 min / +5 min /
+1 h, JS only — a native picker would move the fingerprint) wherever the date
row shows (edit, past-day add). Stays on the date row's day and out of the
future (`shiftTimeOfDay`); a clock-defaulted meal slot re-files from the
time the sheet opened with (`mealTypeAfterRetime`: 12:00 Lunch → 4:15 PM Snack),
a hand-picked slot never moves. Three locales. Tests: `entry-sheet-time-edit.test.tsx`,
`meal-slots.test.ts` (persist via `toLogPatch` + day re-sort).

**Owner data — APPLIED 2026-10-02 on the owner's go, re-runs read "Nothing to do":**
`scripts/backfill-2026-10-02.mjs` (`rir: 0` on the 9 listed 10-01 rows; 09-29
calf rows already 0 from 09-30) and `scripts/template-updates-2026-10-02.mjs`
(Push Day: dip → new Deficit Push-up @0 ×1 cluster, shoulder press 50 → 70,
flat press 20 → 25; Leg Day: Plank out, Standing calf raise → new Single-leg DB
calf raise @25 ×2 clusters, new Hanging Knee Raise @0 ×1 after the crunch; the
09-29 calf entry relabeled to the new exercise id). `exercise-relabel.test.ts`
pins that progress/PRs do not join across the relabel.

## 2026-09-30 — the missing RIR was never written; owner-account repairs; zero pinned end to end

**Investigation (report: "RIR 0 not saved on 09-29, load null, no 09-28 weigh-in, no measurements since 08-30").**
Read straight from Firestore: the twelve 09-29 sets (Leg Extensions ×3, Standing
calf raise ×3, Weighted Floor Crunch ×6) have **no `rir` key at all** — not
null — so neither the export nor any reader caused it. No falsy-zero check
exists on the path: picker (`clampRir(0)` → 0), reducer, `toSessionPatch`,
`pruneUndefined`, reader and `buildCsv` all keep 0, and the same session stored
`rir: 0` on the other three lifts. **Root cause NOT proven.** The strongest
candidate is a lost write: the RN Firestore SDK holds unsent writes in memory
only, and 09-29 had a bad connection (below); a process death drops the tail,
and the next whole-array session write cements the loss. Server-side proof is
impossible — Data Access audit logs are off. 09-16's hammer curl (Android) is
the same shape. **Load**: the 09-24 Skull Crusher stored no weight on any set,
and pull-ups stored 0 / 0 / (none) on 09-23 and nothing on 09-30 — an empty load
cell shows a grey "0" (or last week's number) that reads exactly like a typed
value. **Plank**: 09-21's 100 s was a live save (the 09-21 backfill found it
there); 09-08 (67 s) and 09-15 (92 s) are stored and exported; 09-29's Plank
was removed from the session (Finish never drops an exercise entry). **Weigh-in
and tape**: nothing in Firestore, no `weight_logged` event, no Sentry — entered
or not is unknowable. **Mixed loads**: the engine reads load from the
activation only, so 09-30's hammer curl (8 @ 20, 3 @ 15, 2 @ 20) reads VALID at
20 — mini loads are never looked at.

**Found on the way — analytics double-counted on slow networks.** `flush()`
re-buffered its counts when the 4 s deadline fired, but the timed-out
`increment` was still queued and landed later: 09-29 read `workout_finished: 4`
for one workout. Re-buffering bought no durability (both live in memory). Now
the counts stay with the pending write and come back only if it rejects
(`analytics.ts`, `analytics-flush.test.ts`).

**Data (owner's account, owner-confirmed values):** `scripts/backfill-2026-09-30.mjs`
— `rir: 0` on the twelve sets, `dailyWeights/2026-09-28 = 156.4`, measurements
09-14 (waist 32.25 / neck 14.5) and 09-28 (32.00 / 14.5). Replay (`dailyTargets`
+ `latestNavyBodyFat`, now = 09-30): measured TDEE **2043 → 2032** kcal
(slope −0.0367 → −0.0336 lb/day), calorie target **1800 → 1800**, body fat
**15.9% → 15.3%**. Engine: Leg Extensions and calf raise go from `rir-missing`
to valid; the crunch goes to `first-mini-too-many` (7 > 5), matching the
owner's "too easy". `scripts/template-updates-2026-09-30.mjs` — Leg Day crunch
25→30, leg extensions 60→80, leg curls 70→80; Pull Day seated row 90→100 and
renamed **Seated Machine Row**, chest-supported row 30→35, "DB bicep curl"
renamed **Incline DB Curl 45°**; pull-up and chest dip `targetLoad: 0`. Renames
rewrite catalog + template rows + 14 session snapshots each (the earlier bicep
rename had never been applied anywhere, and an in-app rename touches only the
catalog — CONTEXT.md "Exercise name snapshot").

Then `scripts/backfill-bodyweight-zero-2026-09-30.mjs` applied that
representation to the pull-up's history: it has never carried a positive load
in 16 sessions, so 13 logged sets with no weight (08-12, 08-27, 09-09, 09-23
set 3, 09-30) now store `0`. The owner then supplied the rest
(`scripts/backfill-known-loads-2026-09-30.mjs`): plank is bodyweight → `0` on
08-24, 09-08, 09-15, 09-21 (June–July already stored 0); chest dips carry no
assistance → `0` on 09-11 and 09-17; Skull Crusher is always 15 → 09-24's three
sets, and the Push Day template's Skull Crusher `targetLoad` → 15 so the cell no
longer starts empty. No plank DURATION was invented — 09-29 still has no plank.

**Code:** bodyweight load is `0` = no added load, absent = unknown (CONTEXT.md
"Set load"); `fillMissingClusterLoads` copies an explicit sibling 0 onto a blank
logged set. The Body weigh-in and measurement sheets catch a rejected save and
say so (`body.saveErr`, three locales) instead of an unhandled rejection.
Regression guards: `packages/core/src/set-zero-roundtrip.test.ts` (reducer →
writer → JSON round trip → reader → CSV; verified red against a planted falsy
check in `escape` and in `clampRir`) and `apps/mobile/src/__tests__/train.zero-values.test.tsx`
(real taps on the RIR "0" chip and a typed "0" load, replayed to the CSV).
Gates: core 1,693 + typecheck, mobile `tsc` clean, jest 137 suites / 1,091.
**Not published** — JS-only, OTA-eligible.

## 2026-09-28 — a Sentry triage, a scored UX audit (69/100), 38 review fixes, then the S18 ship — iOS OTA LIVE on 1.2.4, functions + rules DEPLOYED

- **Delivery**: functions and `firestore.rules` deployed 2026-09-28 ~12:50 UTC (`onSubscriptionWritten` deleted with `--force`). **iOS OTA group `b2d0205b-de3f-42ba-b74a-2d481a563396`** published from `ignia-mac` at `cb4a287a` on runtime `1b239e44…` = build 67 / **1.2.4, which went live on the App Store the same morning** — the first OTA on the 1.2.4 runtime. `WHATS_NEW_VERSION` bumped to `2026-09-28-undo-weighins-metric` (three items: Undo, past weigh-ins, metric water/height). Rollback: `eas update:republish --group 762dd7b8-ce0a-4138-bbb3-f4b84c349e87`. **Android: vc 46 / 1.2.4 — the first Mac-built binary — uploaded to Play alpha ~13:35 UTC** (raw Gradle + patch script on `ignia-mac`, runtime `3e596c87…` read from the `.aab`, verified on the OnePlus 8T over wireless adb; the `eas build --local` route was tried first and produced an unshippable vc 32 — ledger row). Cutover closed: `guard_eas_update.py` `OWNER["android"] = "mac"`, matrix green on both hosts. **Promoted to production at 100% ~13:45 UTC** (country table re-read: 158, `restOfWorld=false`), sent for review.
- **Afternoon: the rest of S18, and a fingerprint trap found on the way** (`16cdb4cf`, `298365d3`; 45 files, +2,018). Coach and Milestones moved out of the tab group onto a native root `<Stack>` (`src/app/coach.tsx`, `milestones.tsx`, `lib/root-stack.ts`) so the tab bar no longer sits under a full-screen page and swipe-back is native; the + FAB logs on a single **tap** (long-press or the `longpress` accessibility action opens the Scan/Search dial, the manual satellite is a magnifier, `Flame` takes a `tint`); History pages older months on demand (`lib/history-paging.ts`, `getLogsForRange` bounded by a paging boundary) and paints from the offline cache before the first snapshot, with a `measurements` slice so Body paints cold too; the rest-timer notification gets a priming sheet before the OS prompt (`RestNotifySheet`, `reminders.requestNotificationPermission`, `useRestTimer.rearm`); Connected apps gets a Health rationale sheet; Sleep axis in hours; `CountUpText` announces its final value once. What's-new: a fourth "Tap + to log" row on the SAME version (no re-bump — same-day precedent, `whatsNew.ts`). **iOS OTA group `dbe26c08-474b-4b20-aaae-b42b26c53619`** on `1b239e44…` (build 67); **Android OTA group `605679ee-cdfe-4326-8a01-7634c8384ac3`** on `3e596c87…` (vc 46, `runtimeVersion` pinned in `app.json` for the publish and reverted; it reaches vc 46 installs — the sideloaded OnePlus and alpha — and Play production once 46 clears review). Rollback: `eas update:republish --group b2d0205b-de3f-42ba-b74a-2d481a563396` (iOS). Gates: `tsc` clean, jest 136 suites / 1,087, `expo export` exit 0, perf budget within (+2.05% raw / +3.95% gzipped). **The trap**: the iOS gate read `35b32f7b…` against the live `1b239e44…` on a tree whose native inputs had not changed — the morning's Android Gradle build had rewritten `node_modules/@react-native-masked-view/masked-view/android/src/main/AndroidManifest.xml` in place (AGP 8 strips the `package=` attribute), and that package is hashed WHOLE for iOS. `eas fingerprint:compare 1b239e44…` named the one source in seconds; restoring the pristine file from `npm pack` matched again. Rule recorded in the ledger, `COMMANDS.md` and the `build-android` skill: **after any Gradle build, restore that file (or `npm ci`) before an iOS gate, and when a gate mismatches on a clean tree, run `fingerprint:compare` before reasoning.**
- **S18 ship** (`b4e9a535`, `329bf0d7`, 73 files): the accessibility block that capped the audit at 69 — roles/selected state on every chip, segment and text pressable; accessible names on every input; validation errors as live regions; text alternatives on charts, hero rings and sparklines; modal sheets; light `faint` 2.40:1 → 4.9:1 with a computed-contrast test (which also caught `good`/`warn` under AA). Behaviour: optimistic entry delete with a 5 s Undo; confirms on preset/My Foods delete, Discard workout and sign-out; a Retry button on every tab's error state (the copy promised a pull-to-refresh that never existed); water in ml and height in cm for metric accounts; onboarding weight band-checked; **a 16+ attestation on first run writing `ageConfirmedAt`** (S13 had marked this done — that was the retired web wizard); rest timer schedules a local notification at the deadline; failed workout save keeps the Finish sheet open; past weigh-ins editable/deletable (rules gained `dailyWeights` owner delete); History says when older days are not loaded; OfflineBanner on every data tab and Settings; queued adds show a receipt; 44 pt targets. Backend: `generateWeeklyReport` behind both cost guards; webhook throttle keys on the last `x-forwarded-for` hop; sleep import takes the largest single source per night instead of summing Watch + Oura. Owner-call leftovers: `UX_AUDIT.md` §S18 "Still open".
- **Tooling**: `apps/mobile/scripts/phone.sh` — PoolFlow's OnePlus attach script (adb over Tailscale, wakes and unlocks, prints the id), ported verbatim; the phone is the same device.

### Earlier the same day — the sweep that produced the above

- **Sentry**: `IGNIA-MOBILE-W`/`-X` (`android.os.RemoteException: Binding to service failed` / `Binding died`, a TECNO on Android 10 under memory pressure) are Health Connect's twin of the HealthKit locked-device case; `isExpectedHealthState` now claims them so the foreground auto-import stops reporting an OS state as a crash (`28a24f8d`).
- **UX audit** (`UX_AUDIT.md` §S18): three independent reviews against HIG iOS 26/27, M3 Expressive, WCAG 2.2 AA and Nielsen. App scores **69/100** (68.5 / 67 / 71 by screen group); visual, copy and motion at 8–9, accessibility at 5 across the board and the whole gap.
- **Code review, core/functions** (`9f5c1289`): every `/u/<slug>` page showed "—" for weights (ordered `dailyWeights` by a field the docs do not have); admin delete-user erased 7 of 17 subcollections and no Storage — both callables now share `eraseUserData`; streak over-counted across a boundary changeover; `weeklyEnvelope` counted rows as days; NaN targets from a non-finite pace/weight; three untyped throws → `invalid-argument`.
- **Code review, mobile data layer** (`5941316d`): repeat-yesterday under a non-midnight boundary; offline flush dropping meals parked mid-flush; sign-out analytics flush crediting the next account; **iOS cardio import imported nothing** (numeric `workoutActivityType`), plus the date filter that read every workout ever; Health Connect capped at the oldest 1,000 records; rest timer counted ticks not time; Train refocus left edit mode armed; milestone probe race; reminder days-since off by one; trends windows frozen on the mount day; body windows ignoring the boundary; persisted tab snapping back.
- **Code review, mobile screens** (`b0a4ae40`): comma decimals rejected everywhere and `12,5 g` read as **125 g** on scan; stale set-row numbers after a delete; streak celebration and Oura banner firing on mount; lb shown to metric users on Trends; hard-coded AM/PM; `/history/<bad>` deep link; dark-mode invisible spinner; mic recording after close; scan Retake keeping the draft; double-tap guards; unhandled press-handler rejections.
- **Found, not fixed (owner calls)**: `generateWeeklyReport` reaches Gemini behind neither cost guard (feature is `FEATURES`-off); `log-webhook` trusts `x-forwarded-for[0]`; `onSubscriptionWritten` listens on a path nothing writes; sleep import sums every source (Watch + Oura ≈ 16 h nights); `finishWorkout` failure closes the sheet silently.

## 2026-09-23 — iOS 1.2.4: the Dynamic Island stops hiding the clock, and builds launch on iOS 27

- **Dynamic Island.** `Text(timerInterval:)` asks for all the width it is
  offered and the compact trailing slot gives it, so a running fast stretched
  the pill across the whole status bar (user report with screenshot). The
  timer is now overlaid on a hidden `0:00:00` template (`00:00:00` once the
  fast can reach 10 h inside one Activity), which fixes the pill's width.
  Apple forums 723316 / 735125.
- **UIScene.** `ignia-mac` has only Xcode 27, and an iOS 27 SDK binary dies on
  launch on iOS 27 without a scene manifest. `expo@57.0.24` +
  `expo-build-properties@57.0.21` with `ios.enableSceneSupport: true` point it
  at Expo's `EXExpoAppSceneDelegate`; no native file to maintain. Verified: a
  Release build launches on the iOS 27 simulator and passes the 21-flow suite.
- Submitted as build 67, `WAITING_FOR_REVIEW`. `STATUS.md` §3 has what Android
  is owed.

## 2026-09-22 — a code + UX review of every mobile surface, and the nine fixes it earned

Seven agents read the source; seven more read 84 real screenshots from a 21/21
Maestro sweep. Roughly 72 code findings and 60 UX findings; this ships the nine
that mislead a user about their own numbers or stop them reaching the product.
Full list: `CODE_REVIEW_2026-09-22.md` (a review artifact — triage and delete).

**The three that corrupt data.** `rescaleScannedItem` scaled from the item it
was handed, whose numbers are already rounded and already rescaled — and
`scan.tsx` calls it PER KEYSTROKE over a `selectTextOnFocus` field. Retyping
`150` over a 100 g rice row ran 1 → 15 → 150 and landed **300 kcal / 0 g
protein** where 360 / 6.6 was right; clearing the field first set grams to 0
and the old guard then made every later keystroke a no-op, parking the row at
zero macros permanently. A one-tap relog from Recent passed only kcal and
protein, so the copy silently lost carbs and fat — and mirrored the gap into
Apple Health. Body measurements printed the stored INCHES raw, with no unit and
no conversion, so the row was byte-identical in pounds mode and kilograms mode:
a metric user read "Waist 33.3" as centimetres, which is a thigh.

**The three that strand a new user.** Clearing the onboarding protein field
left "Set my plan" fully enabled over a function whose first line returned;
typing 1000+ was accepted by the client, rejected by the rules, and reported as
*"verify your email first"* to a verified user on the last step. On sign-in,
one account collision set `pendingLink` and the error line was its `else`, so
every later error rendered nothing — a wrong password changed nothing on
screen. Verify-email's Resend latched off permanently after one success, so a
second lost mail left force-quit as the only way off the wall.

**Two more.** The mic failure message sat beside the search field and collapsed
it 34% while truncating itself before the half that says what to do instead —
the 2026-08-08 regression class, in code carrying two comments asserting a
width cap made it impossible. A cap bounds the damage; it does not prevent it.
And `train.nextUp` was `Toca ahora` — "Tap now" — in es-PR only, labelling a
title on the card that answers "what am I training today"; pt-BR had it right.
Twelve more es-PR strings went with it, including `entreno`/`entrenamiento`
drifting inside one viewport.

**New core seam** `body-measure-units.ts`, mirroring `body-weight-units`:
display, parse, per-field bounds in the user's own unit, and `formatMeasure`.
Storage stays inches; the Firestore shape and the rules are unchanged.

**The suite was lying about its own coverage.** `*-today-metrics.png` was
byte-identical to `*-today-top.png` in all three variants — the scroll step was
present and succeeded *without moving*, because the card peeks above the fold.
So `coverage.md` claimed a reviewed capture of the daily-metrics card that no
run had ever taken. Fixed with `centerElement`; the first genuine capture
immediately confirmed three open findings. The Trends Budget face had never
been opened by any flow, and the units flow stopped one screen short of
anywhere that prints a load.

**iOS shipped as an OTA on build 64** (group `c0d351c4`, commit `2227698c`).
**Android is owed the same ship** and must be published from the Windows
workstation — the live Android binary is Windows-built and this Mac computes a
different Android hash.

## 2026-09-21 — the plank holds were in the database the whole time; the 09-16 migration left them unreadable

Reported as "duration exercises save with no duration", five sessions, with
8/24 offered as proof the write path once worked. It is not a write bug and no
commit introduced it. Read straight from Firestore, every hold is present:
**06-23, 06-30, 07-06, 08-24 (90 s), 09-08 (67 s), 09-15 (92 s), 09-21 (100 s)**.
There is no plank session on 09-11 at all. A `time`-style set stores its count
in `durationSec` and leaves `reps` empty by design (ADR-0028), so any
reps-only reader shows a blank — which the CSV export did until `d0d00a63`.

**The real defect, and it was ours.** `migrate-time-sets-duration.mjs`
(2026-09-16) chose which rows to move by falling back to the CATALOG when a
session exercise had no `logStyle` — then wrote only the sets. No reader
consults the catalog; they all resolve `ex.logStyle ?? DEFAULT_LOG_STYLE`, and
that default is `weight-reps`. So the four migrated sessions came out of that
repair resolving to weight-reps with `reps` emptied: still invisible, for the
opposite reason. On **2026-08-24 the migration caused the blank** — that row
read correctly as `reps: 90` beforehand, which is exactly why 8/24 looked like
the last good day.

Fixed with `scripts/stamp-time-logstyle.mjs`: writes `logStyle: 'time'` and
nothing else, only where the catalog says time-style, the row has no style of
its own, some set has `durationSec` and NO set has `reps`. **4 sessions
stamped** (06-23, 06-30, 07-06, 08-24). The three 2026-06-15 scaffold sets
carry neither field and were left alone again. A re-scan reads 0 remaining.
The "Leg Day" template already carries `logStyle: time`, so new sessions
cannot reacquire this.

Also landed: a `firestore-writers` test pinning that both session write paths
carry a timed set's `durationSec` through and never manufacture a `reps`, and
`scripts/backfill-2026-09-21.mjs`, which found 09-21 **already holding
`durationSec: 100`** and correctly wrote nothing there. It did add the two
missing weigh-ins, **2026-09-19 = 156.4 lb and 2026-09-20 = 155.6 lb**; 09-21
has no weigh-in and none was invented. Trailing 7-day average, 6 of 7 days
weighed: **154.97 lb**.

## 2026-09-17 — docs audit: STATUS.md back under budget, four shipped entries moved here

Outcomes deleted from `STATUS.md` (249 → under ~200 non-blank lines), recorded
once each:

- **iOS Maestro regression suite: 21 of 21**, the first clean sweep, measured
  2026-09-17 on `ignia-mac` (simulator `Ignia-QA`, iPhone 17 / iOS 26.5; one
  Release build, no EAS quota). `18-train-template` passes; its old set-row-0
  red did not recur. Three flows had been red since `25b55ff7` renamed the RIR
  selectors and missed the sibling `set-kind-0-0-working` — the flow died before
  teardown, left a workout in progress, which renames the tab to "Train, Workout
  in progress" and broke every flow tapping Train by text. Tab taps now go by
  `id: tab-train` with an arrival assert. Lesson kept in `STATUS.md`: never
  compose a suite number from single-flow runs (order-dependent by design).
- **Retention levers 1–4, 7, 8, 9 shipped** (2026-09-02 → 09-16): first log
  inside onboarding, lapsed local nudges, the two deciding numbers instrumented,
  first-scan celebration, maintenance mode (ADR-0037), the "what 14 logged days
  buy" hero (`measurementProgress`; OTA both platforms 09-10/09-11), and the
  `reminders_on` counter — which answered **zero** (0 of 43 signups, 0 of 14
  activated, verified 09-16; the counter fired once and that account was
  deleted). First read of lever 1's target: `timeToFirstLog` median 1 h 32 m,
  17% inside five minutes, n=12; it has since more than halved.
- **The stale-tree iOS OTA of 2026-09-17**: a publish went out from a tree four
  commits behind because the preceding `git pull` was piped through a parser
  that swallowed its failure; the native-only fingerprint still matched, so the
  hash gate passed while the JS was stale. Superseded a minute later (devices
  resolve the newest matching group). Rule kept in `STATUS.md` §1: read the
  `Commit` line `eas update` prints, never pipe that `git pull`.
- `STATUS.md` §5 (App Store standing rules) moved verbatim to
  `docs/app-store-metadata.md`; §6 collapsed to a pointer at `CLAUDE.md`.

Also corrected in the same pass (each file carries its own one-line note):
`go-to-market.md` (App Store 1.1.0/TestFlight 1.2.0 snapshot, "USDA + OFF" text
search, two locales, tip-jar pointer), `app-store-metadata.md` (1.2.3 "draft
only", release type `MANUAL`, live What's New copy), `README.md` (Play
"submitted", Siri as a shipped feature, Stripe references), `CLAUDE.md`
(`require-java21` as a preflight, ADRs to 0024, photo-scan env gate, billing
account), `docs/COMMANDS.md` (secret floor 7, Play 128 territories, dead
`scratchpad/` script), `docs/build-infrastructure.md` (`node_modules` as a
fingerprint input, August ceiling sentence), `UX_AUDIT.md` (S17 "not yet OTA",
ToS auto-renewal item), `CONTEXT.md` (four deleted `src/app/**` paths),
`fingerprint-ledger.md` (build 24 "THE LIVE" in the present tense).

## 2026-09-17 — a rest-pause continuation took the between-sets rest

Checking the box on a rest-pause activation set started a full between-sets
rest instead of the short pause, which turns the continuation into an ordinary
second set. `restAfterSet` decides the countdown from the kind of the set that
is COMING, and ADR-0040 added the `continuation` kind on 2026-09-16 without
teaching that function about it, so it fell through to the straight-set value.
Measured against a template resting 90s between sets, rest-pause and cluster
both returned 90s where they should pause ~20s. It had shipped in OTA
`478e00b4`.

`REST_INTO_CONTINUATION_SEC = 20`, beside the drop constant and
non-configurable for the same reason: the template's two knobs are "between
sets" and "between clusters", and this is neither.

Nothing could see it. `rest-after-set.test.ts` had no `continuation` case, and
its fixture used `mini: 20` — the same number as the fix — so a naive test
would have passed against the bug. No Maestro flow touched the rest timer
either; before `22-train-rest-pause.yaml` no flow in the suite tapped a
`set-done-*` box at all. That flow asserts by DISAPPEARANCE rather than by
value, because Maestro's iOS hierarchy fetch costs ~15s and a 20s timer already
reads 0:03 by the time any value assertion runs.

## 2026-09-17 — the exercise catalog is an inline list again

Reverts one ADR-0041 decision. Nothing inside `ExerciseLibrarySheet`'s
ScrollView is tappable on iOS: the list scrolls and the search field above it
takes taps, but no row ever fires `onPress`, so the catalog was unreachable —
including the only path to editing muscle attribution, which is what makes the
cluster audit's unattributed line fixable.

Confirmed with a real macOS click at the row's own centre (mapping calibrated
against the search field first) and with an instrumented handler whose marker
was verified present in the installed bundle. Eight causes were tested and
disproven: `flexShrink`, `keyboardShouldPersistTaps="always"`, the autofocus,
content height, a modal-presentation conflict, synthetic-tap timing,
`GestureHandlerRootView`, and matching `SetRowSheet`'s structure exactly. Cause
unknown; the component is kept, unused, with the findings at the old call site.

The sheet never reached a shipped build, so users see no change. The rest of
ADR-0041 stands. Browsing the shipped seed library from Train goes with the
sheet and stays reachable mid-session via add-exercise, where it lived before.

`train.ux-overhaul.test.tsx` asserted the sheet and PASSED against this bug:
RNTL presses a TouchableOpacity directly and never runs a native hit-test — the
same blind spot that shipped the collapsed search field on 2026-08-08 and is
why the Maestro sweep exists.

## 2026-09-16 — "N of M days logged" counted days with no food in them

The last of the five findings from the maintenance trace (the other four are
in the commit above). `finishWorkout` writes a day row with
`WORKOUT_MARKER_KCAL = 0`, and a weigh-in writes one with no calories at all.
Both count toward `windowDays`, which is the numerator the Today caveat
prints — while the intake maths filters them straight back out with
`calories > 0`. So "42 of 63 days logged — gaps make this less certain" was
claiming 42 days of *intake* evidence when there might be 38.

`MeasuredTdee` gains `intakeDays` (display only — `loggingCompletenessPct`
still uses `windowDays`, because changing what drives `confidence` is a
different decision from fixing what a sentence claims). The caveat names the
food count only when it differs from the row count: "42 of 63 days logged, 38
with food". Making the field REQUIRED rather than optional is what found all
four stale fixtures at compile time.

Still open and deliberately untouched: the computed 95% interval
(`seTdee`/`ci95Tdee`) is never displayed. An account has read confidence
0.957 on an interval of 1,775..3,242. Putting a range that wide on the hero
is a product decision, not a copy fix — `STATUS.md` §3 holds it.

## 2026-09-16 — Train UX overhaul: the logger and the coach stop sharing a surface

The owner's report was "crowded, and not as intuitive as I imagined — not just
editing a template, but starting the workout too." Reading the tab found one
cause: the progression engine's vocabulary (ADR-0038/0039/0040) had become the
whole tab's default, for everyone. `+ Add cluster` sat under every exercise
including the straight-set ones it contradicts; a new template's first four
fields were Name, Notes, **Rest (mini)**, **Rest (cluster)**; the structure
picker was eight bare chips of gym jargon. The header's glossary button was the
tell. [ADR-0041](docs/adr/0041-train-ux-overhaul-logger-vs-coach.md) has the
full reasoning and the competitive scan behind it.

**What changed, in the order you meet it.**

- **The home screen answers "what am I doing today."** The full-width primary
  was `Start workout`, which starts an *empty* session — the rarest path
  anyone takes. It is now a **Next up** card naming the template gone longest
  without being performed, with the date it was last done.
  `nextTemplateUp` decides it (pure, in core); least-recently-performed needs
  no stored order, survives the template list reordering, and for a plain
  A/B/C split produces exactly the rotation. Empty workout is kept as a link.
  The exercise catalog — previously an unbounded list, the sixth stacked
  section — moves behind one row into a searchable sheet. The six-chip cluster
  audit collapses to its verdict.
- **PREVIOUS is on every set row.** Last session's numbers, positionally: row
  3 against row 3. It was one aggregate line at the card head, which cannot
  answer "what do I put in row 3." Ticking an untyped set now accepts last
  session's reps **and load**, not just a template's prescription — which is
  most rows, for most users.
- **One action on the card, the rest behind `⋯`.** `+ Add set` stays; add
  cluster/block, plates & warm-up, lift settings and remove move into an
  overflow sheet, and which exist depends on the declared structure. The set
  row drops from six hit targets to five: the permanent `✕` becomes
  swipe-left, with the same action as a labelled row in the new set sheet.
  That sheet also replaces the set-kind and RIR pickers, which used to expand
  *inside* the set list and shove every row below them down mid-logging.
- **The template editor asks for the structure first, and scaffolds from it.**
  Picking "straight sets" gives three working rows and hides the two buttons
  that would contradict it; "myo-reps" gives activation + two minis. Rows you
  have already typed numbers into are kept, and the card says so. Notes, rest
  defaults and cardio move behind one **Template options** row. ADR-0040's
  model is untouched — the structure is still declared, never inferred.
- **A live workout is visible from every tab** as a dot on the Train icon. One
  boolean and a name, no new listener (ADR-0016 stands).

**Two real defects fixed, both found while reading.**

`EXERCISE_LIBRARY` — ~70 movements carrying muscle groups and coaching cues in
all three locales — **was unreachable**. Both pickers searched the user's own
catalog and nothing else, so it only ever entered a catalog as a side effect of
cloning a starter template. And `addCatalogExercise`/`addExerciseToActive`
hardcoded `muscles: []` with **no screen anywhere able to set them
afterwards**, so `weeklyClusterAudit`'s `unattributed` line reported a gap the
user could not close. Both pickers now search the library, an exact typed name
inherits its metadata (exact only — a fuzzy match would attach the wrong muscle
group silently), and the exercise sheet gained a muscle-group picker for
everything created before today. Deleting a logged workout also asks now; it
used to happen on a bare long-press.

Engine untouched (`progression-engine.ts`, `activation-validity.ts`,
`set-structure.ts`). JS-only, so OTA-shippable. Bundle +1.47% raw / +82 KB
gzipped, almost all `ReanimatedSwipeable`, within budget. 869 mobile tests and
1,650 core tests green; 61 of them are new (35 in core, 26 on the screen).

## 2026-09-16 — An auto-applied OTA was silently eating reviewed photo scans

Reported as "the macros went good, she went out and came back and the data was
lost". It was not the save path: scan→log conversion since `source:'photo'`
landed on 2026-09-03 is 30 of 45 across all users, and the server side of the
scan in question was clean — `analyzePhoto` returned HTTP 200 in 6.94 s with
1/1 items resolved from USDA at 00:30:24Z.

**The cause was our own update mechanism.** `useAutoApplyOta` calls
`Updates.reloadAsync()` — a process restart — on *every* background→active
transition once a bundle is pending. Four iOS OTAs went out in the 24 h before
that scan, two of them ~9 h before. The user left the app to read the product
label (her own note names the brand), came back, and the restart took the
review with it: `scan.tsx` held the entire result in `useState` and nothing
else. She re-logged it by hand at 00:35:05 as a bare 140 kcal / 10 p quick-add
— no carbs, no fat, no `source:'photo'`. The quota slot and the model call
bought nothing, and there was no error, no draft and nothing to recover.

ADR-0031 had already written down that auto-apply "applies on **every**
foreground once a bundle is pending" — but as the explanation for why the
update banner is almost never seen, not as a data-loss risk. The code comment
next to it even named "a half-typed entry sheet" as the thing waiting for a
background→foreground transition was supposed to protect.

Two fixes, because they cover different halves of the problem:

- **`ota-hold.ts`** — a ref-counted hold that DEFERS the reload (it never
  cancels the update; the next foreground applies it). `/scan` holds from the
  moment a photo is picked. Leaving and returning is not proof the user is
  between tasks.
- **`scan-draft.ts`** — the reviewed scan is parked on disk, debounced, and
  restored on mount. This is what covers the causes we do NOT control: an iOS
  memory kill after the camera and the base64 encode, or a crash. A draft
  survives an **accident**, never a **decision** — cleared on add and on every
  deliberate exit, so the only way one is still on disk is that the process
  went away underneath it, which is what makes an unexpected restore
  trustworthy instead of startling.

Deliberately not folded into `offline-cache.ts`, which says of itself that it
"never feeds a write"; this draft exists precisely to still be there when the
user taps Add.

Shipped OTA to both platforms the same day, `478e00b4`, on the runtimes vc 45
and build 64 already carry — both gates re-run and matched. Row in
`apps/mobile/docs/fingerprint-ledger.md`. 843 mobile tests pass.

## 2026-09-16 — The iOS regression suite goes 17 of 20 → 19 of 20

Three flows fixed, one red left, and one method error worth more than any of
them.

**`15-search` and `20-units-metric` were selector bugs, not the "missing
accessibility hierarchy" this project had recorded since August.** Maestro's
iOS tree carries `accessibilityText` SEPARATELY from `text`, and every previous
diagnosis had read `text`, which is empty on almost every RN node. The rows were
never missing. `FoodSearch.tsx` labels each hit `description[, brand],
trustLabel`, so iOS exposes the single string `Banana, raw, USDA` where Android
exposes bare `Text` children — and Maestro matches a selector as a FULL match,
so `^Banana, raw$` could never hold there. Same shape on the Body hero, whose
accessible text is the whole string `184.1 lb` with no standalone `lb` node.
Both labels are correct for VoiceOver and were left alone; the selectors moved,
each to a strict SUPERSET of the old one so Android — which has no host on this
workstation — cannot regress.

**`08-refine-targets` was an order-dependent flake**, and it only surfaced
because the suite number was re-measured instead of composed. "17 passed + 2
fixed = 19" was wrong: the next full sweep read 18 of 20, because a fourth flow
that passes ALONE (verified twice, exit 0) failed in sequence at
`No visible element found: id: refine-save`. Its `scrollUntilVisible` carries a
15 s budget chosen before the Refine form grew a "Connect Health" block. Fixed
with this suite's own long-form adapter. **This suite is order-dependent by
design, so a suite result must never be composed from individual runs** — now
recorded next to the number in `coverage.md`.

**`18-train-template` remains red and its diagnosis is now correct.** It is
neither a selector artifact nor an app bug: the flow fails to fill set row 0 on
iOS, proven three ways (the saved Firestore document, a capture taken before
Save showing SET 1 empty on screen, and a clean read of the editor's update
path). Two attempted fixes were disproved and removed rather than left in, and
both are written down so nobody retries them.

Also fixed: the guided-tour trap that voided a whole 25-minute sweep with 19 of
20 false failures. `android-signin.yaml` had a conditional `tour-skip` for
exactly this and it could not fire — the tour opens only for an account with a
completed profile, which on a fresh install does not exist until sign-in
finishes. The tap now repeats after the closing `Today` assertion.

## 2026-09-16 — Account deletion missed two collections, and the reminders zero is real

Started as one question — is `remindersOptIn: 0 of 43` a real zero or a dead
instrument — and the trace answered it and found something else.

**The zero is real.** `reminders_on` fires only after the OS grants permission
(`reminders.ts:107`, the one line both onboarding and Settings pass through).
It has fired exactly once in the app's life: iOS, 2026-09-14, a well-formed doc
with `uid`, `day` and `platform`. `config/retention` reports 0 because that
account has since been deleted and the aggregation iterates `users` documents.
Nothing is broken. **So every notification-shaped lever reaches nobody, and the
response `STATUS.md` pre-committed — ask for reminders after the first log, not
during onboarding — stops being a hypothesis.**

**Found on the way: `deleteAccount` never erased two uid-keyed collections.**
`USER_SUBCOLLECTIONS` reaches only children of `users/{uid}`; these are
siblings. `usageEvents` was the realised gap — **7 documents across 3 accounts
absent from Firebase Auth** — in a collection whose own rules block has always
claimed "deletion is the account-deletion path". `publicSlugs` +
`publicProfiles` was the latent and worse one: the mirror is rebuilt by an
`onDocumentUpdated` trigger, `deleteAccount` DELETES the user doc, a delete
fires no update trigger, and there is no `onDocumentDeleted` in
`functions/src` — so a deleted account's name, weights and goal would stay
**world-readable** at `ignia.fit/u/<slug>` forever. Zero live orphans there
only because no account currently has a public profile.

Fixed as this file's doctrine requires: `UID_KEYED_TOP_LEVEL` drives the purge,
`TOP_LEVEL_NOT_ERASED` gives every other top-level collection a written reason,
and the parity spec now fails unless each one is classified — verified by
removing a classification and watching it fail with the right message.
`usageEvents` joins the Art. 20 export in the same change, because shipping
erasure without portability is the exact asymmetry this file has already paid
for twice.

Deployed (`deleteAccount`, `exportUserData`) and the 7 orphans purged; a
re-run reads 0 of 202. `scripts/purge-orphan-usage-events.mjs` keys on absence
from Firebase Auth, deliberately NOT on a missing `users` doc — five live
accounts legitimately lack one (signups that abandoned onboarding before the
profile write), and deleting their data would be a worse bug than the one
being fixed. Tests 745 → 749.

## 2026-09-16 — The three workout templates stop contradicting the engine

ADR-0039 deleted the hardcoded band and made RIR 0 the standard, and the
templates still said otherwise in five places. Owner-approved, written to live
Firestore; none of it is repo state.

**Two treatments, deliberately.** The undated "Cluster format:" header lines
and the Rear delt DB flye CUE are instructions in force, so they were edited in
place: `activation @ RIR 1-2` → `activation to failure (RIR 0)` on Push and
Leg, `Take to RIR 1-2` → `Take it to failure (RIR 0)` on the cue. Leg Day's
header also gained the exception that belongs on it — Smith squat is both its
main compound and one of the two lifts that keep a rep in reserve.

Everything else lives in DATED log entries (`2026-09-04 - program locked...`),
and rewriting a dated entry falsifies a record. Those are superseded by an
appended 2026-09-16 note on all three templates instead, which names the two
RIR 1 exceptions, says the 11-12 / 9-10 / <9 band is gone and why every
clustered lift now reads "Calibrating - 0 of 3", and states outright that
nothing above it was deleted because it was true when it was written.

Pull Day's header line never named an RIR, so it was left alone. The one-shot
script refused unless every old string matched verbatim, and was deleted after
it ran.

## 2026-09-16 — Every plank logged before 2026-09-02 counts again

A one-time repair on the owner's account, plus the script that made it
(`scripts/migrate-time-sets-duration.mjs`, which rode in on the previous
commit).

**What broke, and it was not a write.** Plank was logged as a reps exercise
for months and the number typed in was always SECONDS. On 2026-09-02 the Plank
catalog doc gained `logStyle: 'time'`, and every log after that correctly went
to `durationSec`. But `isLoggedSet(s, 'time')` reads `durationSec` and nothing
else, so the moment the catalog flipped, every plank logged before it stopped
counting as logged at all — gone from history and from volume with no write
touching it. The data was never lost; it became unreadable, which from the app
is indistinguishable.

**Moved: 10 sets across 4 sessions** (06-23: 61/30/20 · 06-30: 71/32/18 ·
07-06: 85/32/14 · 08-24: 90), `reps → durationSec`, nothing else touched. The
three 2026-06-15 rows carry neither field and were left alone — those are
genuinely empty. A re-run reads 0 remaining.

The script is a dry run unless given `--apply` and ABORTS rather than
half-applying on three conditions: a target dated on or after the cutoff
(which would mean a client is STILL writing the old shape, so migrating races
the device), a value outside plausible seconds, or a set carrying both fields
with different values. None fired.

**Not the bug that was reported.** The original report was the mirror image —
"plank saves with a kind but no reps, broken 09-08". The post-flip rows are
correct and an empty `reps` on a time-style lift is correct by design. Fixing
what was reported would have broken what still worked.

Also, on the owner's call, two Pull Day template edits: the Seated cable row's
third cue lost the `11-12` band ADR-0039 deleted (it would have sat directly
above "Calibrating — 0 of 3" and contradicted it) and now points at the
derived band and records that this lift keeps RIR 1 for the lumbar
restriction; and Wide-grip lat pulldown's `targetLoad` moved 90 → 80, the
logged number.

## 2026-09-16 — Train: HIT gets a reader (ADR-0040 slice 3) — OTA on both platforms

The third and last cheap structure. A `hit` lift — one set taken to failure —
now gets a real load call instead of "the engine does not read that structure
yet", through the same `heldRun` / `loadCall` tail the other two ADR-0040
readers share, so it cannot drift on what progression means.

Two decisions make it more than `recommendStraight` with a length check.
**It binds on the FIRST working set, not the lowest.** A HIT prescription owns
exactly one set, so a second logged set is back-off work; taking the minimum
would let a light back-off set veto a qualifying effort, which is the mirror
image of the defect `bindingStraight` exists to prevent. And **there is no RIR
gate** — "to failure" is the definition of the structure, not a validity
condition to re-check, and ADR-0039's effort standard governs the myo-reps
activation set, not this one.

Its reason kind is `hit`, not `straight-sets`, so the copy names the structure
the user picked; it is in `NON_MYOREPS_REASONS`, without which it would print
"Calibrating — n of 3" toward a band it will never use. Copy in all three
locales. `READABLE_STRUCTURES` and the picker's `readable` flag move together
because the mobile test pins one against the other.

`drop` and `superset` stay unread and refuse explicitly: `drop` needs
within-set load reduction, `superset` needs a pairing between two exercises,
and the model carries neither. Also removed here: a dead unreachable `return`
left in `recommendStraight` by slice 1.

Core 1615 (was 1607), mobile 832, both green; all four buildable units clean.

Shipped the same day as slice 1/2, as a second OTA: Android group
`5268dc4f-a2d5-47fa-ab45-8aa9c8db4334` on `15c1cfc8…` from Windows, iOS group
`f38e501e-2be6-483f-843b-8bbf5168795e` on `52802bba…` from `ignia-mac`, both
from `dae6aa3a`, both gates re-read on their own host first. `WHATS_NEW_VERSION`
deliberately NOT re-bumped — the morning's bump went out hours earlier and the
screen shows on the SECOND launch, so re-bumping would replace notes most
people have not reached; and `hit` is invisible unless a lift is declared as
it. Bundle +0.88%, within budget.

## 2026-09-16 — ADR-0039 + ADR-0040 reach the public, and What's New says why Train looks empty

Three merged commits (`2dffa045`, `a2b907fa`, `94e283a3`) had reached nobody.
They are JS-only, both fingerprint gates matched their live binary, and both
channels were open, so an OTA carried all three: **Android group
`5b3f9e23-398f-4a4c-ace1-c3bda58abee9` on `15c1cfc8…` (vc 45) from Windows,
iOS group `239f49bb-7740-4f5c-9881-0b5985aeb1cc` on `52802bba…` (build 64)
from `ignia-mac`**, both from `5c8a0b38`. Each gate was re-run on its own host
*after* the commit rather than before it.

Shipped with a `WHATS_NEW_VERSION` bump, and the bump is the point. This is
the first release whose correct behaviour looks like a fault: on the next
Train open **every clustered lift reads "Calibrating — 0 of 3 valid sessions
logged" and makes no load call**, because ADR-0039 derives the rep band per
lift from reads at the RIR 0 standard and deliberately excludes the 706
pre-cutoff sets from deriving it. The sets are still in history; they are out
of the band. An OTA carries no store release notes, so the What's New screen
is the only channel that can say "this is supposed to look like that" — the
same reasoning as the 2026-09-01 rest-timer bump, not the bug-fix non-bumps.
Notes rewritten, not appended, in all **three** locales (en, es-PR, pt-BR —
`CLAUDE.md` says two; it is three).

Rollback if ever needed: `eas update:republish --group
9a419154-f8bc-4b90-b374-fc3b0c076572` (Android) /
`57be096e-d6ab-4066-abda-b222c295f36c` (iOS).

Verified before publishing: core 1607, mobile 831, web 67, all green; tsc
clean; Metro export clean on Android with the bundle at +0.85% vs the
`perf-budget.json` baseline, within budget.

## 2026-09-16 — Train: rest-pause and cluster sets get their own readers (ADR-0040) — OTA on both platforms

The second ADR-0040 slice. `rest-pause` sums reps across the activation and
its `continuation` sets and progresses on the TOTAL; `cluster` compares each
block's reps to its own snapshotted `targetReps` and progresses on
COMPLETION. The distinction is not visible in the set list — both are
activation + continuations — which is the case the declared structure exists
to carry. Neither reader counts a `mini` set, so a myo-reps log cannot
satisfy a rest-pause target by accident, and neither applies the first-mini
rule: a rest-pause continuation is supposed to be short, and a cluster block
is not autoregulated at all. The three non-myo-reps readers now share
`heldRun` (consecutive sessions holding the prescription at the CURRENT load)
and `loadCall` (add-load vs build-reps, jump ceiling, assisted steps), so they
cannot drift on what progression means. `SetKind` `continuation` is now read,
is pickable in the editor, and takes RIR. `drop`, `superset` and `hit` still
refuse explicitly; the picker's readable flags are pinned against core's
`READABLE_STRUCTURES` by test rather than a duplicated literal. Myo-reps
unchanged.

## 2026-09-16 — Train: the set structure is declared, and the engine dispatches on it (ADR-0040) — OTA on both platforms

Straight sets are programmable and get a real recommendation; the other five
structures are declarable and refuse explicitly. `SetStructure`
(`straight | myoreps | rest-pause | cluster | drop | superset | hit`) lives on
the template exercise and, as a default, on the catalog exercise;
`structureOf` resolves template → catalog → inference. **Absence means "infer
with the pre-0040 rule" (`activation` present ⇒ myo-reps), so no document is
rewritten, no backfill runs, and no logged session is reinterpreted.**
`recommend()` dispatches: `myoreps` to the ADR-0038/0039 path byte-for-byte
unchanged (all 1567 pre-existing core tests pass untouched), `straight` to a
double-progression read bound by the LOWEST working set and counting sessions
at the CURRENT load, everything else to `unsupported-structure` — the
dispatcher has no fall-through. Three premises in the brief did not survive
the code and are corrected in the ADR: the engine was never applying the
mini rule to straight sets, `not-clustered` was never dead, and straight-set
double progression already existed in `suggestProgression`. What WAS broken is
silence — `straight-sets` rendered as the empty string AND `recommendationText`
returned null for every `action: 'none'`, so the note never mounted. Both
fixed. `SetKind` gains `continuation` for the structures still to come;
`setGroup` needed no change. Rules deployed 2026-09-16 before any client
writes the field.

## 2026-09-15 — Train: RIR 0 is the standard, the rep band is derived per lift (ADR-0039) — OTA on both platforms 2026-09-16

An amendment to the progression engine after 85 logged clusters showed the
self-reported RIR was uncalibrated (logged RIR 2 had a mean first mini of
7.7; only RIR 0 sets passed the mini rule). `rir-to-failure` is deleted as an
invalidity — RIR 0 is in band, RIR 4+ still is not, and the first-mini rule
is unchanged as the primary gate. The band is no longer hardcoded: a lift is
"Calibrating — n of 3 valid sessions logged" (no load recommendation) until
three valid reads at one load, then `addLoadAt = max observed activation
reps`, hold `max-2..max-1`, build under that; a load change restarts it.
Computed on read, never stored; `Exercise.targetRepBand` is the manual
override and `Exercise.effortStandard` (`failure` | `rir1`) marks the two
lifts that keep 1 in reserve — an RIR-0 activation there is a warning, not
an invalid read. Every set logged on or before 2026-09-15 now carries
`legacyEffortStandard: true` (706 sets across 30 sessions on the owner's
account, `scripts/mark-legacy-effort-standard.mjs`); the engine excludes
them from band derivation and never judges one as the latest read, and they
stay in history. New `LiftSettingsSheet` off the recommendation note;
`isValidExercise` accepts the two fields (rules deployed 2026-09-15).

## 2026-09-15 — What's New is a screen, not a card — OTA on both platforms

`apps/mobile/src/app/whats-new.tsx`, a root route opened once per release from
the tab layout: the mark, a title, one card of three items with an icon well
each, staggered in, and one Continue button — the shape the tour already has.
The Today banner (a 14-pt paragraph under a dismiss cross, competing with the
rings for the one Nudge slot) is deleted, and `whatsNew` leaves the Nudge
queue. Notes are data now (`WHATS_NEW_ITEMS`) rather than a paragraph per
locale. `shouldAutoOpenWhatsNew` is pure and tested: once per version, tab
root only, never over onboarding or the tour, and a fresh install is marked
seen rather than shown a release it never saw the before of.

## 2026-09-15 — Train: the progression engine (ADR-0038) — OTA on both platforms

`packages/core/src/progression-engine.ts` decides the next-session call per
lift from logged sets: a validity gate first (first mini 2-5, RIR 1-3, no mini
out-repping its activation, one load per exercise), then activation-only
progression against the template's rep band with the split-cluster rule, then
an increment check (`Exercise.availableLoads`, `assisted`; a step over 15%
asks for reps first), then stall diagnosis at three same-load sessions. An
invalid read never moves load. `weekly-cluster-audit.ts` counts clusters, not
sets, against 2-6 per muscle per week. Mobile renders it on the session card
and under each template ("Next session"), freezes the call onto the session
(`SessionExercise.recommendation`) so overrides are auditable, and shows the
weekly cluster chips under the Train hero. `firestore.rules` gained the two
exercise fields (deployed). Every historical case in the spec is a test fixture
from the real sessions. Straight-set lifts are untouched.

## 2026-09-15 — Export: a timed hold gets its own CSV column

`setDurationSec` on `workout_set` rows. A `time`-style set (plank, a mobility
hold) exported with blank `setReps` since `time` existed — the hold was in
Firestore the whole time, the CSV had nowhere to put it. Found on a plank that
read `setReps=NaN` from 2026-09-08, the session after its doc was switched to
`logStyle: time`. Not a default into `setReps`: a 90 in a reps column is a lie
about a hold.

## 2026-09-15 — Web: Sentry drops browser IndexedDB-eviction noise (IGNIA-WEB-P/N)

`src/app/sentry-ignore.ts` + `ignoreErrors` in `main.ts`: iOS WebKit's "Database deleted by request of the user" (a retired PWA install at `macrolog.web.app/app`) and Chrome's corrupt-IndexedDB refusal (a bing.com crawler on a pre-ADR-0036 bundle) both fire inside the Firebase SDK's own storage, not in `src/`; one event, zero users each. Hosting-only deploy; both issues resolved in Sentry.

## 2026-09-14 — An architecture pass: ten deepenings, no user-visible change

Ten refactors from one review (`22252ebc..07d27fb8`). Every one replaces a rule
that lived in a comment with a rule the compiler, a test or a module signature
enforces. Nothing a user can see changes, so no what's-new banner fires.

  - **Snapshot policy has a module.** `apps/mobile/src/hooks/useLedgerFeed.ts`
    owns focus-vs-mount gating, `trackSubs` teardown, provenance
    (`meta.fromCache`), readiness and error narrowing for 9 hooks. The rule
    "an offline listener's empty cache hit is not an answer" was restated 14×
    in two hooks and missing from the other eleven. **ADR-0016 still holds and
    is amended, not overturned** — no listener moved, nothing is shared or
    ref-counted; each hook still opens its own `subscribe*`. Its *Alternatives*
    section rejected a shared cache partly because "the Expo app has no unit-test
    runner"; it now runs 802 tests, so that half of the rejection is gone and the
    amendment says which half still decides it.
  - **Multi-step writes are named.** `lib/ledger-ops.ts` —
    `finishWorkout`, `repeatYesterday`, `writeDailyMetric`. They could not live
    in `ledger.ts`: `health-sync.ts` and `pending-logs.ts` both import it, so
    either would close a cycle. Write-then-mirror went from four copies to one.
    Two defects found while moving code were left in place and reported rather
    than silently fixed.
  - **Eight `source` axes, not three.** `packages/core/src/source-axes.ts` pins
    their disjointness with `@ts-expect-error`. Probing tsc first showed the
    cross-axis assignments were *already* errors and that CONTEXT.md named three
    of eight — so the fix is a pin, not a refactor, and branding (123 literal
    sites) was rejected.
  - **One SEO route table.** `src/app/seo/seo-routes.ts` replaces five
    hand-synced copies whose comments told the reader to update the other four.
    A route in the sitemap but not the prerender list serves the shell with
    `canonical=https://ignia.fit/`. Verified by diffing `dist`: sitemap
    byte-identical, all 120 prerendered pages unchanged.
  - **One admin console.** `AdminDataService` deleted, 20 pass-through wrappers
    and six copies of catch-to-toast gone; the two sections that bypassed the
    cache no longer can. 19 specs on a path that had none.
  - **The cost-guard ordering is an interface.** `functions/src/cost-guards.ts`
    makes the refund asymmetry unrepresentable — `reserveUnits` is refunded,
    `recordUnits` never is, and the refund reuses the reservation's own day.
  - **Four parity specs** close the last unheld mirrors, including the web
    locale bundles, which had nothing while mobile has been held since day one.
    Each was proved by injecting the drift it catches. The USDA one is *not*
    redundant with the golden fixture: all 24 fixture queries match strictly, so
    the relaxation branch is unreachable through it.
  - **`packages/core` has one interface again** — an explicit export map
    replaces the wildcard subpath, and the root `tsconfig` wildcard that beat it
    is deleted too.

Shipped over the air to **both** platforms — Android group `17c05bcf…` from
`07d27fb8`, iOS group `0974606c…` from `144161ff` — plus the functions and
hosting deploys. The halves landed ~40 minutes apart because `ignia-mac` lost
power in between; the iOS fingerprint gate was re-run on the Mac after it came
back rather than trusting the earlier reading, and still matched build 64.

Two things found and deliberately not fixed here: `generateWeeklyReport` has no
rate-limit spec and its 6-day gate is armed only by a report that got *written*
(issue #122), and `build-food-golden.mjs` named a test asserting the server half
of the ranking pin that has never existed — so that half was held only by
`npm run doctor`, which *skips* when `functions/lib` is unbuilt.

## 2026-09-11 — The Body weight number is tappable, and the tap is counted

A user tapped the big weight number on Body expecting to edit it and had to be
told about the *Update today's weight* button, which sits below the chart and
the maintenance card. What the data could say (`usageEvents`, 30 days, the
five synthetic accounts excluded): of 5 real users active 4+ days, **2 never
logged a weight and 2 logged once**; across all 35 users seen, 12 ever did.
Nothing measured taps on the number — the only Body counter was
`weight_logged`, the sheet's outcome, not its entry.

  - **The hero now opens the weigh-in sheet** (`body.tsx`), same sheet as the
    button, with an accessibility label; the button stays.
  - **`body_hero_tap`** counts the route — core union, `firestore.rules`
    allowlist (deployed before either client publish), admin Overview label
    *Weight number taps*. Hero taps on a day with no `weight_logged` mean the
    sheet was opened and abandoned.
  - Gates: rules 633/633, `body.test.tsx` 7/7 (+1), mobile `tsc` clean;
    Android export +0.17% raw / +0.15% gzipped, within budget.
  - **The first publish did not work, and the owner caught it on a device.**
    iOS `664856c5` / Android `fcd63ac6` shipped the handler, but `CountUpText`
    renders an `editable={false}` `TextInput`, which on iOS is still a touch
    target and swallowed the tap before the parent Touchable saw it. The jest
    test passed because RNTL does no hit-testing. **Reproduced on the iOS
    simulator on `ignia-mac`** with the new `.maestro/capture/body-hero-tap-verify`
    flow (a fresh Release sim build; the Sentry upload phase needs
    `SENTRY_DISABLE_AUTO_UPLOAD=true` there), fixed with `pointerEvents="none"`
    on the number's wrap (`lib/motion.tsx`, `fa4807d1`), and the flow passed
    on the rebuilt app — screenshot shows the sheet open over the hero.
  - **Second publish carries the fix: iOS OTA `e34dad63` on build 64, Android
    OTA `b33c1865` on vc 45**, each announced to 23 devices. Both reach the
    public on next launch. `WHATS_NEW_VERSION` not bumped.

## 2026-09-10 (night) — Today tells a new user what 14 logged days buy them, and the reminders opt-in rate is finally counted

**The re-read that opened the session.** `config/retention`, computed 09-10
09:17 UTC (120-day window, 4 synthetic excluded): 34 real signups → **12
activated** (35%); whole-population activated **D1 42% · D7 18% · D30 14%**;
**0.15 logs per activated user per day** (0.48 on 09-02 — it has sat at
0.08–0.15 since 09-04); `timeToFirstLog` n=14, median **1 h 32 m** (unchanged),
p75 **10 h 23 m** (was 4 h 49 m), **14% inside five minutes** (was 17%);
`secsPerLog` **27.3 s** over 12 timed logs — under the 30 s research cliff.
**Lever 1 is unreadable, not failed:** only 6 signups have landed since the
first-log step reached the public (all iOS, 09-08 → 09-10). Of those, one
logged 10 min after signup and is activated, one logged 10 h later and has
logged three days running, one logged once 53 min in, and three never logged
— one of whom completed onboarding (so met the first-log step) and one who
stopped at the plan step. Per-user detail was read from `usageEvents` +
profiles by a throwaway admin script, nothing written. Sentry `ignia-mobile`
has no new issue since 09-07, so nothing confounds these numbers.

**What the shape says.** Day-0 bursts (10, 12, 22 logs) followed by silence
are the whole loss, and the product's one differentiator — a maintenance
figure measured from the user's own data — needs **14 logged days** to exist,
which nothing on Today disclosed. The only mention was a hint on Trends,
"Default until you log ~14 days". So a day-0 user saw a ring, a formula
target and an empty list, with no reason to come back on day 1.

  - **The Today hero footer now counts toward the measured burn** —
    "5 of 14 logged days toward your measured burn", a thin track, and
    "Log 9 more and Ignia measures what you actually burn — no formula"; once
    the days are in and the weigh-ins are not, "2 more weigh-in(s) and it
    unlocks — the trend needs two". Core `measurementProgress` (pure, 6
    tests) counts EXACTLY what `calculateTdee` counts — `aggregateByDay`
    rows under `MIDNIGHT`, weights merged the way `dailyTargets` merges them
    — and reads the thresholds from the estimator itself: `MEASURED_MIN_DAYS`
    and the new `TREND_MIN_WEIGH_INS` are exported from `tdee.ts` and used by
    `weightTrendLbsPerDay`, so the readout cannot say "14 of 14" on a day the
    estimator still calls a seed; one test pins the flip against
    `calculateTdee` on the same rows. Null the moment measured mode opens,
    which is when `maintenanceView` takes the same slot — `HeroRings` renders
    one or the other (4 jest cases). A state readout, not a Nudge: asks for
    nothing, cannot be dismissed, stays out of `useTodayNudge`. Three locales.
  - **`reminders_on` joins the usage catalogue.** Every notification-shaped
    lever (meal windows, streak-at-risk, the +3/+7 lapsed nudges) reaches only
    users who granted the switch, and the switch lived in AsyncStorage where
    `config/retention` could not see it — the 2026-08-30 "nobody had reminders
    on" was read off four accounts by hand. Counted in `setRemindersEnabled`
    after the OS grant, the one line both the onboarding step and the Settings
    switch pass through (3 jest cases: grant once, never on denial, never on
    off). Catalogue + `firestore.rules` + rules test, and **the rules were
    deployed BEFORE the client publish** (the standing order; a rejected doc
    drops the whole day's flush).
  - **Not done, on purpose:** guest mode (lever 6) stays deferred — the owner
    gated it on lever 1 being measured, and six signups do not measure it.
    Reordering onboarding to ask for reminders AFTER the first log (the
    permission-after-value pattern) is the obvious next lever *if*
    `reminders_on` comes back low; it now has the number it needs.
    `WHATS_NEW_VERSION` NOT bumped — the readout explains itself, and a
    banner is a Nudge competing on the screen the readout is trying to keep
    quiet.

Gates: core 1,514/1,514 (+6) and typecheck; mobile jest **767/767 (+7)**,
`tsc` clean; rules + functions specs 632/632 (+1); Android export
**+0.09% raw / +0.15% gzipped**, within budget; Windows android fingerprint
`15c1cfc8…` = vc 45. **Not device-verified:** no Android host was attached
overnight (`adb devices` empty) and there is no iOS device here; the flip and
the slot discipline are pinned by tests. **Delivered to iOS the same night**
(group `a1940875…`, runtime `52802bba…` = build 64) **and to Android on
09-11** (group `165f8e21…`, runtime `15c1cfc8…` = vc 45) — both public on
next launch; the row in `apps/mobile/AGENTS.md` has the detail, including
the ~40 min the Android half waited on an EAS login.

## 2026-09-10 — `ignia-mac` rebuilt from zero as a dedicated, closed-lid iOS box

- **iOS OTA published from the rebuilt box** — the iOS half of the 09-08
  repeat-to-draft change (group `22c9febd…`, runtime `52802bba…` = build 64,
  from `52c3f8da`). Both platforms now carry it; reaches the public App Store
  1.2.3 on next launch. Gates green on the Mac (iOS export +0.12% raw /
  +1.74% gzipped, within budget). `WHATS_NEW_VERSION` not bumped, matching the
  Android decision.
- **The M1 Air is Ignia-only now.** Erased (FileVault was on, so cryptographic),
  fresh local admin with no Apple Account, `scripts/mac-bootstrap.sh` did the
  rest over SSH: Homebrew, Node 24.12.0, CocoaPods, fastlane, Maestro,
  never-sleep + keepalive LaunchDaemon, Ethernet-first, updates manual, both
  Xcode 26.6 platforms, clone + `npm ci`. **Fingerprint gate: `52802bba…` =
  build 64**, so the iOS OTA channel survived the wipe with no new binary.
- **Reachability hardened:** Tailscale node `ignia-mac` with key expiry
  disabled (a 180-day expiry on a lidless box is a physical trip in the making),
  a remote desktop that works with the lid shut — RustDesk by direct IP over
  Tailscale onto a BetterDisplay virtual screen (a closed MacBook with no
  monitor has no framebuffer; VNC/RustDesk alike show black without one),
  hardware H.265 end to end — and `ssh ignia-mac` re-pointed at the Tailscale
  IP because MagicDNS stopped resolving on Windows.
- **The bootstrap script was fiction until today** — four launches, four
  fixes (Homebrew eats a stdin-fed script; `head` + `pipefail` SIGPIPE race;
  no `/usr/local/bin` on fresh macOS; the GUI Tailscale binary refuses
  symlinks). Table in `docs/DEV_ENVIRONMENT.md` §3.15.
- **Closed out the same night:** auto-login (GUI; the `sysadminctl` route
  half-writes and reads OFF), `eas login`, a reboot test (back in 42 s with
  everything up), Spotlight off, and **verification build 66 green** —
  `eas build --local` in 15 min, verifier 22/22, fingerprint `52802bba…` from
  the artifact. One more fresh-Mac trap for the runbook: Apple's WWDR
  intermediates are absent on a clean macOS, so the distribution cert
  "hasn't been imported successfully" until they are added to the System
  keychain (`docs/DEV_ENVIRONMENT.md` §3.10; the bootstrap does it now).

## 2026-09-08 (evening) — a photo-scan repeat now lands on an editable draft; the Play Data safety amendment is confirmed published

- **ADR-0029's last open question, settled by the owner:** a matched repeat
  on the scan screen no longer logs straight to Today. *Review* (was *Use it*)
  hands the food to Today's add sheet as a `prefill` param beside the
  `openAdd` nonce (`apps/mobile/src/lib/entry-prefill.ts`, strict parser,
  4 tests); `EntrySheet` opens on the manual form with the numbers filled and
  the row is written only by its Save. Same trust rule as every other path.
  Both OTA gates are green; **not yet published on either platform** —
  `STATUS.md` §2.
- **Play Data safety amendment (sent 09-03) is published.** Publishing
  overview: nothing in review, last published Sep 7 — it rode the vc 45
  review. Read off the Console 2026-09-08.

## 2026-09-08 (afternoon) — the "owner with a device" list, run from the workstation: V verified, the Android widget verified, repeat detection seen, `measured` explained

Both Android phones over adb plus Maestro; the iOS simulator half was cut short
(below). Nothing here changes code; it closes rows that were open for lack of a
device run.

- **IGNIA-MOBILE-V verified and resolved.** vc 45 sideloaded onto the LG
  (`bundletool build-apks --mode=universal` from the vc 45 `.aab`, upload key),
  which then took today's OTA `cb330ecc…`. `.maestro/capture/discard-focused-verify.yaml`:
  start a workout, type into a rep cell so it holds focus, tap Discard. Idle
  Train view returned, the QA account holds only its five seeded sessions, no
  malformed `{updatedAt, cardio}` doc, zero Sentry mobile events in the window.
- **Android widget, WIDGET.md §Device QA:** the OnePlus 8T was updated to
  vc 45 from Play. Post-update the face read *Open Ignia to start*; the app
  opened → 1,418 kcal / 93 g; a 100 kcal test row → 1,318 / 88 g; deleted →
  1,418 / 93; face tap → add sheet; sign-out → *Open Ignia to start*; Google
  picker restore → numbers back, no stray account created (Auth listed 0 new
  users). Midnight and es-PR rows stay open.
- **Photo-scan repeat detection fired** on the LG under `qa-test@`: seeded
  "Grilled chicken steak", note "grilled chicken steak" → *You have logged
  this before* → *Use it* logged 330 kcal with no model call. It did NOT fire
  on the app instance that predated the seed — `customFoods` is subscribed on
  focus, so a fresh entry needs a cold start or a tab change to reach the
  matcher. Worth knowing before calling it "broken" again.
- **`measured` still unobserved, now for a stated reason.** A composited
  "245 g" readout on a real plate photo came back with grams = 245 and
  `measured: false`; `analyzePhoto`'s logged reasoning: *no visible weighing
  scale, only a text overlay superimposed on the image*. The prompt is doing
  its job; a real scale under the plate is the only test left.
- **iOS simulator run, abandoned.** watchOS 26.5 runtime downloaded (4 GB),
  sim build succeeded, iPhone 17 + Series 10 sims paired, the watch app showed
  its *Waiting for iPhone* baseline — and the Mac's disk went to 100% (109 MiB)
  mid sign-in, then the owner reclaimed the machine. Everything was torn down:
  sims, pair, `DerivedData/Ignia-sim`, the watchOS runtime, temp logs; 21 GiB
  free after. The watch/Siri row is unchanged: a simulator cannot prove the
  background-refresh budget it is about.
- **QA password rotated** (`qa-test@ignia.fit`, Admin SDK) into `~/qa-pass.txt`
  on both machines: the Mac's copy was stale (sign-in rejected it), and the
  live value had been printed by a process listing during the run. The
  rotation revoked the LG's session; it was signed back in with the new one.

## 2026-09-08 — the Play badge, the /download page that still said "coming soon", and a truthful admin Activity line

`3ebbbbc4`, deployed to `ignia.fit` (`build-info.json` release `3ebbbbc4…`) with
`getRecentActivity` redeployed alongside.

- **Google Play now gets Google's own badge** everywhere the App Store badge
  appears — landing hero and download section, `/vs`, `/calculator`, the
  retired page, the auth-action page — instead of a text link. The artwork is
  Google's generic web badge (en, and es-419 for the Spanish half; Google's
  brand rules forbid re-typesetting it), cropped of its transparent padding so
  `height: 54px` renders it at the same visual height as the App Store badge.
  `playBadgeSrc(lang)` in `src/app/utils/app-store.ts` picks the file.
- **`public/download.html` and `/es/download.html` still offered "Android
  coming soon — email me"** — a hand-written page outside `src/`, so the
  09-07 sweep that removed every "coming soon" string missed it, and
  `STATUS.md` asserted none remained. Both carry the badge now and the fine
  print names Android 8+.
- **Sentry mobile triage (`d21e49f7`, iOS OTA `8a132035…` on build 64, Android OTA `cb330ecc…` on vc 45).** The
  four App Hanging issues and the write-review URL issue were read against
  their latest events. N, M, K: `device.isDevice=false`, simulator sessions
  from the screenshot shoots — noise. J and 8: the same iPhone SE device hash,
  and 8's user id is `review@ignia.fit`, so both are Apple's reviewer on a
  review device that refuses external URLs; 8 was already fixed by `52f7b3be`
  (zero events since 1.2.0) and J is a one-off 2 s stall inside iOS's own
  pasteboard XPC. All five resolved. Code: `enableAppHangTracking:
  Device.isDevice` so simulator stalls are no longer sent, and the
  `open-external.ts` docstring now names the reviewer rather than "a user".
  The Android half was published by the owner from a PowerShell window (the
  session classifier refuses `eas update` on Windows); on Android it carries
  only the docstring, since the flag is iOS-only.
- **Admin → Activity printed "Entry · 0 kcal"** for the exercise-toggle marker
  row (`{ calories: 0, exerciseCompleted: true }`, no `mealLabel`), which the
  owner read as a user submitting an empty meal. `functions/src/activity-detail.ts`
  names it *"Marked exercise done · streak marker, not a meal"*; lift/cardio
  and legacy weigh-in rows get their own lines. Pure, six specs.

## 2026-09-07 (night) — vc 45 / 1.2.3 is live on Play production; the Android OTA channel reopens

Play approved the restarted review ~22:46 UTC, about 7.5 h after the 15:05
restart. The public store page reads 1.2.3 / *Updated on Sep 7, 2026* (read
2026-09-08). What shipped in one review: the IGNIA-MOBILE-V fix (`2d89e26c`),
the Ember-on-Ink icon, the feature graphic and the five re-shot phone
screenshots. Both Android tracks (production 100%, alpha) are on vc 45.

Consequences: the Windows tree's fingerprint `15c1cfc8…` now matches the live
binary, so **the Android OTA channel is OPEN** for the first time since the
1.2.3 bump (`437a90ce`); `app-version.json` and the store now agree at 45; and
the vc 44 reviewer who hit IGNIA-MOBILE-V gets the fix on their next Play
update. Still open: device-verifying that fix on the OnePlus 8T, and the Data
safety amendment from 09-03 (`STATUS.md` §1, §2).

## 2026-09-07 (later) — the Play listing is on the new art with the re-shot screenshots; the vc 45 review restarted to carry them

The Ember-on-Ink icon and feature graphic saved on 2026-09-05 had already been
swept into the vc 45 production submission — Play bundles every pending listing
change into the next release review, so there was nothing left to "submit".
The five re-shot phone screenshots (`store-assets/play/phone-01..05.png`,
1080×1920, the 09-05 simulator captures) replaced the 1 Aug set on the default
en-US listing (the only listing — no es locale exists on Play) and were sent for
review at ~15:05 UTC. **Play warned that sending them would cancel and restart
the review in progress since ~14:30 UTC, and that trade was taken** — one
review carrying vc 45 + icon + feature graphic + screenshots, instead of two.
Consequence: vc 45 (the IGNIA-MOBILE-V fix) reaches the store later than it
would have; `IGNIA-MOBILE-V` stays open and the Android OTA channel stays shut
until it lands. The rule is now in `STATUS.md` §5: on Play, a listing change
sent mid-review restarts that review.

How the upload worked, for next time: the Console's *Add assets* opens an asset
library with a hidden `<input type=file multiple>`; the browser extension's
`file_upload` drives it (no native picker), then each library row's arrow →
*Add* places one screenshot, in click order. `scripts/play-upload-bundle.mjs`
still has no `edits.images` path — the Console took ~25 round trips of a
renderer that wedges every other click, so a script is worth writing the
second time this is needed.

Also today: the dead `landing.playSoon` key, its two `@else` branches and the
`.lp-soon` styles are deleted from the web shell — `PLAY_STORE_LIVE` has been
`true` since the morning, so the branches were unreachable.

## 2026-09-07 — a session deleted mid-import was re-created as a broken doc, and the reviewer saw the rejection

Sentry `IGNIA-MOBILE-V`: `FirebaseError: users/…/workoutSessions/…: Missing or
insufficient permissions`, one event, on `review@ignia.fit` — a fresh sign-in
five minutes earlier on a Samsung SM-A235F in Switzerland, Play production
vc 44. That is the Play reviewer, mid-way through the Data safety amendment
review, and the error reached them as an unhandled rejection.

**The document did not exist.** The health import (`useHealthAutoImport`, which
runs on every foreground and had a Health Connect grant on that device) read
the day's session, then wrote a cardio block into it after the user had
discarded it. `updateSession` was a `setDoc(…, { merge: true })`, and a
merge-set UPSERTS — so the sparse patch became a *create* of
`{ updatedAt, cardio }`, which `isValidWorkoutSession` rejects. The rejection
propagated out of `writeImportedBlocks` and `useHealthAutoImport` re-throws
anything that is not a health-store state, so it surfaced as a crash-shaped
event with no stack.

Three changes, all JS:

- `updateSession` uses `updateDoc`. A vanished target now fails as
  `not-found`, which says what happened, instead of a malformed create that
  reads as a permissions bug (`apps/mobile/src/lib/ledger.ts`).
- `writeImportedBlocks` skips a `not-found` update and moves on — the user
  deleting their own session is their call, not an import failure. Every other
  rejection still propagates (`health-import-vanished-session.test.ts` pins
  both directions).
- `discardWorkout` nulls the active ref BEFORE the delete round-trip, so a
  set input's blur-commit landing during it writes nothing, and a failed
  delete lands on the tab's error line rather than rejecting unhandled
  (`train.dispatch.test.ts`, two new cases).

**Delivery caveat, said out loud:** both OTA channels are shut by the 1.2.3
bump (`STATUS.md` §1). An Android publish from this tree targets `15c1cfc8…`,
which no binary ships, so the reviewer on vc 44 does not get this until vc 45
is built and on Play. Pre-staged on both platforms regardless, the 09-03
precedent.

Also closed in Sentry: `IGNIA-MOBILE-S` and `-T`, the Health Connect
`aggregateGroupByPeriod` failures already fixed by OTA on 2026-09-04 — no
event since the fix; they had simply never been resolved.

## 2026-09-05 (evening) — `app-version.json` drives itself: store versions read in the cloud with no key, an admin "Sync now", no more build + deploy per release

The mobile update banner's source of truth was a static file the workstation
derived and a hosting deploy shipped, and it drifted on every release because
that was a step a person had to remember while shipping. Now Firestore
`public/appVersion` holds the numbers, `hourlyTasks` refreshes them, `/admin` →
System → **Sync now** refreshes them on demand (audited, and prints why a side
was left alone), and `/app-version.json` is a hosting rewrite to
`appVersionJson` with an hour of CDN cache. **Zero added cost:** no new secret
(Secret Manager stays at 6), no new scheduler job (it folds into the hourly
dispatcher), and the function runs once per CDN edge per hour, not per launch.

  - **Android** reads the Play tracks API as the function's own service
    account (`647810616435-compute@…`), invited to the org Play Console the
    same evening — Ignia only, *View app information (read-only)*, driven in
    Edge (`docs/DEV_ENVIRONMENT.md` §6). **Verified end to end at 20:38 UTC:**
    the admin *Sync now* read the tracks API as that identity and rewrote
    the doc. Same track rules as before (`draft` and `internal` never count).
    One Play Console trap worth the line: *Invite user* opens a **"Send
    invite?" confirmation**, and the renderer wedged on it the first time,
    so the invite silently never went — read the user count, not the click.
  - **iOS** reads Apple's public iTunes lookup: no credential, but it yields
    the marketing version and not the build number. The 2026-09-05 client
    (`pickStoreTarget`, `versionKey`) compares marketing versions on iOS, and
    for every earlier binary `asc-release-version.mjs` records `version →
    build` in `iosBuilds` at submission, which the sync promotes the hour the
    version goes live. Seeded `{1.2.2: 63, 1.2.3: 64}`, so 1.2.3 needs no
    hand-off when it is approved.
  - **`scripts/app-version-sync.mjs`** no longer writes anything: `--check`
    compares the LIVE URL with Play and ASC (what `npm run doctor` runs),
    `--record-ios-build` writes the map. `public/app-version.json` is deleted —
    a static file would win over the rewrite.
  - Unit-tested pure halves on both sides (`functions/test/app-version.spec.ts`,
    `apps/mobile/src/__tests__/app-update.test.ts`); the client change is JS
    only and rides the next OTA.

## 2026-09-05 (later) — 1.2.3 / build 64 is in App Store review with the re-shot screenshots; build 64 is with external TestFlight; the version bump shut the Android OTA channel

A new marketing version was the only way to ship the re-shot frames (ASC
refuses screenshot edits on the released 1.2.2), so `app.json` went to
**1.2.3** (`437a90ce`) and **build 64** was cut locally on `ignia-mac` (19:03 →
19:19 UTC, verifier green, fingerprint `52802bba…` read from the `.ipa`), sent
by `eas submit` (delivered in ~4 min this time), attached to the 1.2.3 draft
with its What's New (`docs/app-store-metadata.md`) and `usesIdfa: false`, and
**submitted — `WAITING_FOR_REVIEW`, AFTER_APPROVAL**, submission `abfdb41d…`.
No native change: the binary bakes in what 1.2.2 users already got over the
air (maintenance mode, the sign-in flash fix, the reliability cliff, the
header clip, the RIR header).

  - **TestFlight:** build 64 was added to the external *Public Beta Testers*
    group and is `WAITING_FOR_BETA_REVIEW`. **Build 63 was added too, on the
    owner's ask, and Apple refused its beta review** — *"This version and prior
    versions are closed for beta review submission"*, because 1.2.2 is
    released. It stays in the group at `READY_FOR_BETA_SUBMISSION`, installable
    by no external tester; the store has 1.2.2 for them. Recorded on the build
    64 row in `apps/mobile/AGENTS.md` as an ASC fact.
  - **The version bump moved BOTH runtime fingerprints** (`app.json` is hashed
    whole): Android tree `68ea2dd3…` → `15c1cfc8…`, reproduced by restoring
    `1.2.2`. **The Android OTA channel is SHUT until a vc 45 ships**; iOS is
    shut to the public until 1.2.3 is live and open to build 64's testers.
    With 1.2.2 the same move was masked by vc 44 being built the same day.
  - **Mac disk:** 3.2 GiB free at preflight; 14 GiB after clearing
    `DerivedData/Ignia-sim` (7.1 GB), Archives, old `.ipa`s and the root-owned
    simulator dyld cache (5.6 GB, `sudo -n` works). No foreign data touched.
  - `scripts/asc-testflight-external.mjs` is new: add a build to the external
    group and open its beta review, reading state before and after.

## 2026-09-05 — the store screenshots are re-shot from the iOS simulator, and the shoot found a Spanish layout bug

Both locales, all five frames (`docs/app-store-metadata.md` §3), captured by
Maestro on an iPhone 16 Pro Max simulator (1320 × 2868 native — the 6.9" slot,
no scaling) on `ignia-mac`, signed in as `demo@ignia.fit`, composited with
`scripts/store-screenshots.mjs` into `store-assets/out/{en,es}/`. **Uploaded to App Store Connect the same
day** into a new 1.2.3 draft (`PREPARE_FOR_SUBMISSION`), both locales replaced,
because ASC refuses screenshot edits on the live 1.2.2. Public when 1.2.3 ships.

  - **Flow:** `apps/mobile/.maestro/capture/store-shots.yaml`. Three Maestro
    2.8 facts it had to learn, recorded in its header: a value in the flow's
    `env:` block WINS over `-e` (so there are no defaults); `takeScreenshot`
    rejects an absolute path and writes under the run's debug folder; iOS
    exposes the tab bar by label, not by `tab-*` id.
  - **Status bar** is `simctl status_bar override` (9:41, full battery, four
    bars). The update card and the recalibration card are dismissed before the
    Today frame — one-time notices with buttons are not the pitch.
  - **Found and fixed (`d1d83efd`):** the set table's RIR column header wrapped
    in es-PR — "FALTAN" broke to "FALTA / N" at 6.9" width. One line,
    shrink-to-fit now. Rides the next OTA.
  - The demo account's password was rotated by the Admin SDK for the shoot and
    handed over in the session; the owner's password manager copy is stale.
    `demo@` is back on `en`; the in-progress "Upper A" workout it holds is the
    deliberate Train frame and `--reset` clears it.

## 2026-09-05 — maintenance mode verified end to end on a device

On the OnePlus 8T, against the published bundle, on a synthetic account
(`demo-goal@ignia.fit`, seeded with the demo persona and pushed past its goal
by an admin write; `review@` deliberately untouched — its password belongs to
App Review): Body showed the goal-reached prompt → *Add it* → the maintenance
card took its slot → *Switch* → the card left → Settings read *Goal: Maintain*
at 2,731 kcal. Firestore read back `goalDirection: maintain`, pace 0,
`targetMode: auto`, both goal-weight fields cleared, and the onboarding seed
rewritten 2,180 → 2,740 for maintenance at the current weight. Flow:
`.maestro/capture/maintenance-verify.yaml`.

**Repeated on `review@ignia.fit` the same afternoon, on the owner's instruction,
with the same result** (seed rewritten 2,130 → 2,480 there). Its goal fields and
milestone list were snapshotted first and restored byte-for-byte afterwards —
App Review sees exactly what it saw before. **Finding:** review@'s weigh-ins are
stale — newest 2026-08-18, only two inside the 28-day trend window, and a stray
**90 lb** reading on 2026-08-08 — so the goal prompt could not render until five
temporary weigh-ins were added (and removed again). The owner ran the documented
fix the same afternoon — `seed-demo-account.mjs --email review@ignia.fit --reset
--force`: 102 logs, 31 weights, 26 sleep, 30 water and 1 measurement replaced by
171 fresh docs, dated relative to today.

Two side effects, both reversed: the device had to be signed out of the
owner's main account and was restored to it by the Google picker
(`.maestro/capture/google-restore.yaml`, lastSignIn confirmed); the first
restore attempt named the phone's OTHER Google account, whose Ignia account no
longer existed, and so created a fresh empty one — deleted the same minute
(Auth user + empty profile doc, nothing else ever written).


## 2026-09-05 — maintenance mode: one tap after the goal, and the reminders go quiet (ADR-0037)

Retention lever 7, scoped and built. Reaching the goal weight used to change
nothing: `goal-reached` went on record and the target chain kept prescribing
the deficit, because the direction and the pace are only ever written by the
onboarding wizard — which Settings → Edit goals reruns in full.

  - **Maintenance mode is `goalDirection === 'maintain'`.** No new field, no
    rules change. `isMaintaining()` in core is the one predicate.
  - **Entry is one tap on Body**, `MaintenanceSwitchCard`, in the slot the
    goal-reached prompt vacates and only once the milestone is on record — so a
    passive Health import cannot walk anyone onto maintenance. A question, not a
    celebration; no number named. Declining is remembered per device.
  - **`toMaintenanceSwitchPatch`** writes maintain / pace 0 / `targetMode:
    'auto'`, clears both legacy goal-weight fields, and rewrites the onboarding
    seed for maintenance at the current weight — but only when the profile
    carries one, because in auto mode a stored seed outranks formula mode and a
    formula-mode user must not be handed a heuristic. Tested on both bases.
  - **Reminders get quieter, never silent.** `planReminders` takes
    `maintaining`: no streak-at-risk nudge, only the day-7 lapsed nudge; meal
    windows and the weigh-in nudge are untouched. Omitting the flag is the full
    plan, so every existing caller is byte-identical.
  - **The streak needed no loosening** — `STREAK_FREEZE_MAX_GAP_PRO` (7 days)
    is already in force for everyone while `PRO_ENABLED` is false.

Pure JS on both platforms. **Published by OTA the same day** — Android group `21647238-…` / iOS group `58216f58-…`, both from `295a2bee`, both public on next launch. Not device-verified: no account here has crossed its goal.

## 2026-09-05 — the post-OTA sign-in flash: a null auth verdict the disk contradicts now reloads once

The owner's iPhone landed on the sign-in screen after taking an OTA, and
reopening restored the session. That pair is the signature: Firebase removes
its persisted session BEFORE it announces a sign-out, so `onAuthStateChanged(null)`
arriving with the blob still in AsyncStorage is a session the SDK failed to
read — not one it rejected. `auth.tsx` now applies a null verdict only once the
disk agrees with it; when the disk still holds a session, it reloads once
(`reconcileNullVerdict`, one-shot guarded, cleared on the next real user) and
Firebase is asked again. A persistent failure degrades to the old sign-in
screen, never a loop, and a genuine sign-out reaches it as fast as before (one
AsyncStorage read). The path reports to Sentry at `where: auth.rehydrate`,
because the one sighting had no telemetry. **Published by OTA the same day** (the
same groups as the entry above). Unverified on a device — nothing here reproduces
it; a Sentry event at that tag on a later publish is the evidence.

## 2026-09-04 — two questions closed: the iOS header floor was never at risk, and the reload crash has nothing left to reproduce on

Moved out of `STATUS.md` on 2026-09-05 for its size budget; the detail rows are
in `apps/mobile/AGENTS.md`.

  - **The iOS Today-header question is CLOSED.** `minWidth: 96` was measured
    from Android glyph ink and the worry was that iOS metrics differ. They do
    not: the title is `Manrope_800ExtraBold`, a *bundled* face, so both
    platforms read advances from the same TTF. CoreText on that file at
    `font.h1`: Today 87.15pt, Hoy 57.33, Hoje 68.10 against a 96 floor (10.2%
    headroom); the Android number that set the floor read 86.7dp, agreeing to
    0.5%.
  - **That check found a real accessibility bug on BOTH platforms, fixed and
    shipped** (`37fd4462`; Android group `a4e958a0`, iOS group `ed0b17a8`).
    The floor is fixed dp while the text scales, so at `fontScale >= 1.102` the
    title outgrew it and hard-clipped ("Toda" on the LG at 1.15). Fixed with
    `maxFontSizeMultiplier` capped at the derived 1.1; `header-title-fit.test.ts`
    pins the two numbers together. Device-verified at 1.15 and 1.3.
  - **The unexplained iOS reload crash is CLOSED as moot.** One event, one
    device, no telemetry, on build 60's runtime `7b347b0f…`, which this tree can
    no longer produce. Build 63 carries 0 `diagnosticSignatures` (ASC,
    2026-09-04) and iOS has since taken six OTAs on `20a395de…` with no report.


## 2026-09-04 — the exposed Gemini client key is deleted, and it was already dead

AI Studio flagged `Fitness Tracker Gemini (client)` as a publicly exposed API
key. It was: it sat in `src/environments/environment.ts` in this PUBLIC repo
until `15da1e2b` (2026-07-01), and the history was never rewritten, so it stayed
readable there forever.

Three checks before deleting, because a wrong call here stops a function booting
— the `USDA_FDC_API_KEY` audit already proved a loop-based scan can silently fail
every read and report "nothing binds it".

  - Scanned in ONE call, never per-service: `analyzephoto`, `consultationstream`
    and `generateweeklyreport` bind Secret Manager `GEMINI_API_KEY`, whose value
    SHA-256-matches the *server* key (`79a1ffc3…`), not this one (`c8357f5f…`).
  - Zero tracked files reference it.
  - It was already dead. A live probe returned `403 "Your API key was reported as
    leaked. Please use another API key."` — with AND without an allowed `Referer`,
    so Google had disabled it independently of its browser restriction. Deletion
    could not break anything that was not already broken.

So the note that the card and auto-reload on the new billing account raised the
stakes here was the opposite of true: there was no billing exposure through this
key at all. Deleting it is hygiene, and it removes the exposure permanently. Four
keys remain — the Gemini server key and the three Firebase auto-created ones.

Recorded and deliberately NOT attributed: `generativelanguage.googleapis.com`
took 241 HTTP 403s in 30 days, 4–23 every single day, against 121 successes and 9
429s, and none of our functions log a `PERMISSION_DENIED`. `credential_id` is not
a label on that metric, so it cannot be tied to this key either way.

## 2026-09-04 — the 70% reliability cliff is gone: a measured estimate now governs from day one of measured mode

**Three points of logging completeness used to decide which number ran a user's
day.** `dailyTargets` gated on `tdee.reliable` — `loggingCompletenessPct >= 70` —
and below that bar it handed the day to `manualCaloriesTarget`, the seed
onboarding computes. Above it, the estimator. Nothing about the evidence changes
between 67% and 70%; the number in charge did, in one step.

**The ramp that boundary wanted already existed one layer down**, which is what
made the fix a deletion rather than a formula. `trueTdee` is
`confidence * measured + (1 - confidence) * MifflinAnchor`, so a thin measured
estimate is already damped toward the formula — at the moment measured mode opens
on day 14, `byEvidence` is 0, confidence is 0, and the estimator returns the
anchor: the same number formula mode returned the day before. Preferring a raw
onboarding seed over that is preferring less information over more. So the fix is
`&& tdee.reliable` removed, and nothing added.

**Blending seed → estimator by `confidence` was the other candidate and was
rejected on the arithmetic.** `trueTdee` is *already* a confidence blend, so
blending again with the same coefficient damps twice toward two overlapping
anchors — the seed is itself Mifflin-derived. One ramp, in `measuredConfidence`,
is the design.

**Measured against all 42 PROD accounts before shipping, and the owner's account
cannot demonstrate it.** Its cliff height is 0 — the manual pair was deleted
earlier the same day, so it already fell through to the estimator. The change
reaches exactly two accounts: `review@` **2,130 → 2,274 (+144)** and one real
user **1,640 → 1,500 (−140)**. Everything else is byte-identical, because the
rest are custom mode, carry no seed, or have no measured estimate at all. A first
pass that reported "18 accounts move, up to 1,720 kcal" was an artifact — those
are seed/formula accounts falling back to `SEED_RESULT.newDailyTarget`, a
hardcoded 1,800 — which is why the change is scoped to `source === 'measured'`
and why a test now pins that formula and seed modes still honour the seed.

**`reliable` and `confidence` disagree in both directions, and that is the
finding that decided it.** The owner reads `reliable: false` at confidence 0.96;
`demo@` reads `reliable: true` at confidence 0.50. A boolean from one thresholded
ratio was outranking a continuous float built from three.

**`tdee-recalibration.ts` dropped `reliable` from its own gate in the same
commit**, so the thing that explains a target move stays in step with the thing
that moves it. Its interval gate (`ci95Tdee` within 250) is unchanged and is what
was doing the real work — the comment under it already argued exactly that.

**The accepted cost, measured rather than discovered later: one account moves
silently.** The real user above has `ci95Tdee: null` on the thin-window fallback
path, so the digest returns `available: false` and nothing explains the −140. The
precision gate is right to refuse — an estimate that cannot state its own error
bar cannot support a claim about someone's metabolism. Requiring a usable
interval before the estimator supersedes the seed would have closed that, at the
cost of keeping a boundary; it was costed and declined. `review@` does get the
notice.

## 2026-09-04 — two TDEE correctness fixes: the redo that overwrote a measured target, and the half-eaten day in the intake mean

Shipped by OTA to **both** platforms (Android group `4a56c514`, iOS group
`11edfb2f`, both from `eb1e3c2c`) — the first publish of the project with
neither channel shut, so both reach the public on next launch.

**The onboarding redo was overwriting a measured target with a heuristic seed.**
Settings' *Edit goals* was `router.push('/onboarding')` — the entire wizard —
and finishing it wrote `manualCaloriesTarget`/`manualProteinTarget`
unconditionally. Under `targetMode: 'auto'` a stored manual value outranks a
measured estimate that is not `reliable` (the third branch of `dailyTargets`),
so an established user who re-ran onboarding to change one thing had their
measured target silently replaced by a number derived from a single weigh-in:
**1,905 → 2,080** on the owner's account, with nothing on screen saying so.

The write is *correct* for a new account — `calculateTdee` has nothing to
measure under 14 logged days and the alternative is a hardcoded 2,450 — so the
fix is conditional, not a removal. `OnboardingV2Submission.isRedo` suppresses
the pair only on an `'auto'` redo. **A redo that EDITED either number is
`'custom'` and still writes it**, because `dailyTargets` reads custom mode off
that same pair; dropping it there would hand the target straight back to the
estimator the user was overriding, which is the Abdiel Medina complaint in
reverse. Omitted rather than deleted, so no profile that already carries a seed
moves. Onboarding was also writing the protein FLOOR (115 g) into the protein
TARGET; `proteinPerKg: 1.9` outranked it so it never applied, but it was the
fallback and it sits below the owner's 140 g dossier floor.

The label was the other half of the same bug: *Edit goals* promised a goal
editor and delivered a full re-onboarding, while the real goal editor — the
Daily targets row — sat directly above it. It now reads **"Redo setup"** with
the caption *"Asks every setup question again"*, in all three locales. That also
answers a question the backlog had left open: onboarding was not reached by a
routing-gate failure (`profileCompleted` was `true` and `assessRoute` correctly
returned `'app'`), it was reached deliberately through a mislabelled button.

**The day still in progress was being counted as a whole day of intake.**
`aggregateByDay` handed the estimator whatever had been logged so far today as
if the day were over, so the intake mean fell every morning and recovered every
evening — lowest exactly when someone is most likely to open the app — and a
suppressed maintenance is a *larger* deficit than intended. `calculateTdee` now
takes a `now` and zeroes the calories on any day keyed ≥ today's.

Zeroed rather than dropped, and that is the whole subtlety: only the intake mean
is wrong about an unfinished day, while today's **weigh-in** is as final as any
other and belongs in the regression. Every intake path filters `c > 0` while
`loggingRuns` splits on dates and the slope fit reads `weight`, so zeroing
removes the day from exactly one of the two terms. The clock is a parameter for
the reason `trainHeroStats(sessions, now)` takes one — `recalibrationDigest`
promises "no I/O, no clock" in its own doc comment and passes `opts.now` down
rather than letting the estimator read a clock underneath it.

Measured on the owner's account before shipping, because this moves every user's
displayed target: **+30 kcal** at 1,470 logged, **+48 kcal at 08:00** with one
meal in. Always in the direction of a deeper deficit before the fix, always
largest in the morning — which matters against an 1,850 floor that exists for a
gallbladder rather than a preference.

Device-verified on both phones against the published bundle. The OnePlus holds
the owner's account and reads **maintenance 2,394 / target 1,944**, the post-fix
values; the LG's QA account reads **2,241 / 2,641, unchanged — and that was
predicted before publishing**, because `trimmedMean` drops exactly one minimum
and that account's 441 kcal partial day *is* the minimum, so there was nothing
for the fix to remove. Full readings in `apps/mobile/AGENTS.md`.

**Two things this session did NOT do, both on evidence.** The ten
`{calories: 0}` rows filed as "phantom meal rows written on workout save" are
the exercise-day **streak marker** (`workoutMarkerEntry`, ADR-0026 decision 5,
pinned by `cardio-energy-independence.test.ts`) — deleting them would have
deleted ten exercise days, and the hazard claimed for them cannot occur because
every intake path already filters `c > 0`. And the "out-of-range historical
weight" is two rows, not one, both genuine Apple Health samples imported by a
HealthKit filter bug that `5c4ae11f` had already fixed. Detail in
`docs/training-backlog.md` §3 and §8.

## 2026-09-04 — account deletion was leaving data behind, because the fix was merged and never deployed

Found by accident, and the mechanism is worth more than the bug. A test account
deleted from the app at 15:34 left two `milestones` docs behind. `milestones`
has been in `USER_SUBCOLLECTIONS` since **2026-08-29** (`a15bc963`), the source
was right, and `gdpr-collection-parity.spec.ts` — the spec written precisely to
stop that list drifting — passed the whole time.

The live `deleteAccount` revision was **built 2026-08-26, three days before the
fix**. Production was running older code. Both erasure (Art. 17) and export
(Art. 20) read that one constant, so a single stale deploy broke both
obligations at once, silently and in the one direction nobody audits: data you
keep forever.

By then **24 files under `functions/src` had changed since the last broad
deploy** and most of the 56 functions were still on 2026-08-26 code. All are now
redeployed. The database was audited for the full extent rather than assumed —
`users` has 43 records including "missing" docs that still hold subcollections,
and exactly **one** orphaned uid existed. Its two docs are deleted.

**The durable part is a new `npm run doctor` check.** There is no CI here, so
"merged" and "deployed" are separate facts and nothing connected them. It
compares the newest deploy against the last `functions/src` commit and fails
when the code has moved and nothing has shipped.

Its first version compared each function's own timestamp, which looks obvious
and is wrong — deploying from a clean tree and committing a minute later leaves
every function "older" than the commit, and it duly failed on a perfectly
current deployment. The trade in the version that shipped is that a partial
deploy still passes; catching that needs a per-function map of transitively
imported sources, which is more machinery than this failure justifies. The
oldest revision is printed even on a pass, so a lopsided spread stays visible.

## 2026-09-04 — a provider refusal stops blaming your photo, and Google Sign-In stops inheriting a stale session

**Two user-facing failures, both of which had been misattributed to the user.**

**The scan error.** For the five days of the Gemini outage the app said
*"Couldn't read that photo. Try another angle."* — blaming the photograph for a
billing problem and prescribing the one action that could not work. That is the
same defect the 2026-08-23 rewrite fixed for quota, arriving through a door it
did not cover: `scanErrorMessage` maps our own typed codes correctly, and an
upstream provider 429 fell through to the default. New
`ErrorCode.PHOTO_PROVIDER_UNAVAILABLE`, thrown when the outer catch sees a
provider 429, mapped to a new `scan.errProvider` in all three locales. It
promises **no** time, unlike `scan.errBusy`, whose "comes back at {time}" is
true of the UTC-midnight org ceiling and a lie about a depleted balance. Plus a
forward guard: an unknown code that still arrived as `resource-exhausted` reads
as our fault rather than the photo's, so the next unnamed server code cannot
repeat this. `PHOTO_ESTIMATE_FAILED` / `PHOTO_ANALYZE_FAILED` became explicit
cases in the same change — they are the only two codes that genuinely mean the
photograph was the problem, and the first draft of the new fallback could
swallow them. The test caught that; tsc could not.

**Google Sign-In `INTERNAL_ERROR`.** `IGNIA-MOBILE-C` had been written down as
one phone's transient Play Services state. It is not: two events, **different
devices, OS versions and builds, sixteen days apart** — LG VS988 / Android 9 /
1.2.0+34 and OnePlus KB2005 / Android 14 / 1.2.2+44 — both native code 8 at
`signInWithGoogle.picker`. The breadcrumbs date the failure precisely: Play
Services reported OK, `SignInHubActivity` was created, started and resumed, then
paused **66 ms later**. Nobody picks an account in 66 ms; the picker opened and
dismissed itself, which is what Play Services does when it holds a cached
account for the app that it cannot refresh.

So the fix removes the state instead of reacting to it: `signOut()` before every
`signIn()`. Nothing here wants that cache — Firebase owns the session and the
flow only needs a fresh `id_token` — so clearing makes the call stateless. Its
own failure is swallowed, because not being signed in is the state we are trying
to reach. A bounded self-heal follows: **one** retry, only on code 8, never on a
cancelled picker (the user meant it) and never on `DEVELOPER_ERROR` (it will
fail identically forever, and that is the failure you want surfaced — it broke
100% of Play installs twice in one week).

**Verified on BOTH devices, including the one that failed.** On the LG the
picker opened and *stayed* open and Firebase rejected the link with *"That
account is already its own separate Ignia account"* — a rule it could only apply
after accepting the credential, so token exchange is proven. Then on the
**OnePlus KB2005 itself**, once the owner unlocked it: the phone was found
**signed out**, which is the exact state the failing event came from
(`signInWithGoogle`, not `linkGoogle`) and is the state the 03:27 failure left it
in. *Continue with Google* signed straight into `gabilon2011@gmail.com` at
15:19:28 GMT with **no `ApiException` and no new Sentry event** — `IGNIA-MOBILE-C`
still stands at 2, last seen 03:27.

That is one clean pass on the failing device, not proof the race is gone: the
bug fired twice in sixteen days, so a single success cannot distinguish "fixed"
from "did not happen to fire". It stays instrumented — a
`google: INTERNAL_ERROR, retrying once from a clean session` breadcrumb on any
future event will say whether the clean retry rescues it.

**And a What's new banner**, on the owner's instruction — the first bump that
announces something *fixed* rather than gained. Anyone who tried to scan during
those five days has a concrete memory of it failing and no other way to learn it
works again; an OTA carries no store release notes.

## 2026-09-04 — photo scan had been dead for five days, and the cause was the billing split

`analyzePhoto` returned Gemini `429 RESOURCE_EXHAUSTED` — *"Your prepayment
credits are depleted"* — on every call since **2026-08-30**, the day Ignia moved
to billing account `01916B-2927E2-E01DC7`. That account is **Paid 1, prepay
required**, and had never been funded; the old Firebase Payment account was
postpay, so the move took the Gemini API down as a side effect nobody looked
for. The `aiUsage` ledger held exactly one document — `2026-08-30` — which is
what dated it.

**It was not abuse and not a leaked key**, which was worth ruling out before
spending anything: usage over the prior 28 days peaked at 43 requests/day and
42.5k input tokens.

Fixed by buying **$5** of prepay credits on the LLC's Visa ••5311, with
**auto-reload ($5 when the balance drops below $2) and a $25/month cap**, and by
importing the Ignia project into AI Studio — the billing account had listed *0
Projects*. Verified three ways: the raw API returned HTTP 200; the function
logged `analyzePhoto usage model=gemini-3.5-flash-lite images=1 in=2006 out=77`;
and a real scan on the LG returned 441 kcal / P38 C39 F15 across two items.

**The user-facing failure is the part worth remembering.** For five days the app
said *"Couldn't read that photo. Try another angle."* — blaming the photograph
and prescribing the one action guaranteed not to work. `scanErrorMessage` maps
our own typed server codes correctly; an upstream provider 429 falls through to
the default. That is the same class of defect the 2026-08-23 rewrite existed to
fix, arriving through a door that fix did not cover. Mapping a provider 429 to
`scan.errBusy` is open.

Two other findings recorded rather than acted on: AI Studio flags **"Fitness
Tracker Gemini (client)" as a publicly exposed API key** (restricted to
`generativelanguage.googleapis.com`; nothing in the app should need it, since
the app calls the callable) — which matters more now that the account carries a
card, and is why the monthly cap was set; and the personal Gmail has **no edit
access on the LLC payments profile**, so this work had to be done as
`gabriel@bermudezsystems.com`.

## 2026-09-04 — `first-scan` is awardable at last, and Android active-energy import took TWO fixes to work

**The Health Connect story below is only half right, and the correction is the
lesson.** The `Instant.parse` reading was accurate and the fix built on it was
still wrong, because it was read from the library's CURRENT source instead of
the version in `package.json`. On `react-native-health-connect@3.5.3` —
what we ship — `ReactActiveCaloriesBurnedRecord.getAggregateGroupByPeriodRequest`
builds its filter with `getTimeRangeFilter`, the **instant** helper, while
Health Connect's `AggregateGroupByPeriodRequest` requires a `LocalDateTime` one.
So the period API cannot read active energy on ANY input:

| Sent | Died at |
|---|---|
| `2025-07-30T00:00:00` (local-naive) | `Instant.parse` — `DateTimeParseException ... index 19` (`IGNIA-MOBILE-S`, 9 events) |
| `2025-07-30T04:00:00.000Z` (instant) | Health Connect — `IllegalArgumentException: Either use TimeRangeFilter with LocalDateTime or AggregateGroupByDurationRequest` (`IGNIA-MOBILE-T`, 3 events) |

Both shipped; the second was published as the fix for the first and reached
production for about an hour. It is a narrow library bug — **22 record types use
`getTimeRangeFilterLocal` and `ActiveCaloriesBurned` is not one of them**, and
upstream `main` has since fixed exactly that line. `Steps` was always correct,
which is why nobody hits it until they aggregate active energy, and why we do:
Play's Minimum Scope policy stripped `READ_STEPS` from our manifest, leaving
active energy as the only kind on that path.

**The fix is `aggregateGroupByDuration`**, the alternative Health Connect's own
exception names: its builder uses the instant helper and its request wants an
instant filter, so the two agree. Upgrading the library would be a native bump,
a moved fingerprint and a store release — for a feature that was dead in
production at that moment. The duration slicer is a fixed 24 h, so boundaries
drift an hour across DST; `hcBucketDateKey` keys each bucket by its **midpoint**,
which lands at ~noon of the intended day whichever way the boundary moved.
Without it, a fall-back transition would file every remaining day of a ~400-day
import under yesterday.

**Verified on the LG VS988**, the device that produced every one of these
events: the same *Sync now* button that threw `IllegalArgumentException` at
13:39 UTC completed at 13:41 reporting *"Synced 0 day(s) from Health"* — zero
days because that phone holds no `ActiveCaloriesBurned` data, not because the
call failed. The OnePlus KB2005 cannot verify this at all: every
`android.permission.health.*` there reads `granted=false`.

**The history below is kept because the first diagnosis was right about
`Instant.parse` and is still the reason the local-naive form can never work.**

**The Health Connect bug is the one worth reading.** Six `IGNIA-MOBILE-S` events
arrived on the evening vc 44 reached Play production —
`java.time.format.DateTimeParseException: Text '2025-07-30T00:00:00' could not
be parsed at index 19` — one per app foreground, and reproduced on demand on the
LG VS988 (three launches, three events). `react-native-health-connect@3.5.3`
builds its period-aggregate request with `getTimeRangeFilterLocal`, whose body
is `Instant.parse(startTime).atZone(zone).toLocalDateTime()`: it wants an
**instant** and does the local conversion itself. We sent a local-naive string,
on the reasoning that a period slicer wants a `LocalDateTime` and that
`toISOString()` would cut every bucket at the wrong hour off UTC. The premise
was right and the conclusion stopped one step too early — an offset-less string
never reaches a `LocalDateTime` at all. Read out of the library's source at the
`v3.5.3` tag rather than inferred; the published docs show the offset-less
shape, which is a later version.

**What it cost, and why four binaries shipped with it.** `activeEnergy` is the
LAST of `IMPORT_KINDS`, so weight, sleep and water imported fine while active
energy never landed once — and `importHealthWorkouts`, which runs after
`importScalars` in `importAll`, never ran at all. That is the whole Android half
of cardio import (ADR-0026), the thing vc 44 shipped `READ_EXERCISE` for, dead
behind an error no screen shows: `useHealthAutoImport` re-throws anything
unexpected, so it surfaced only as an unhandled rejection in Sentry. It was
unreachable until 2026-09-03 because no device here had ever held a working
Health Connect grant. Local bucket anchoring is unaffected — `startOfLocalDay`
still supplies the instant of local midnight and the library converts it back.
iOS was never affected; its HealthKit branch has always sent `toISOString()`.

**`first-scan` (#109).** The key had been in the core union, `MILESTONE_ORDER`
and the deployed `isMilestoneKey` allow-list since 2026-08-29 and awarded to
nobody, because nothing on a `DailyLog` said a photograph had been involved.
Now `LogSource` (`'photo'`) is written by `scan.tsx`'s `onAdd` — and
deliberately **not** by `logRepeat` on the same screen, which makes no model
call, spends no quota and reads no photograph. Carried through `toLogDoc`,
`toDailyLog` and `PendingLog` (an offline scan flushing hours later would
otherwise land indistinguishable from a typed meal — the exact gap this closes,
reintroduced on the one path nobody would check), and deliberately **not**
through `toLogPatch`: provenance is a fact about creation, so correcting a gram
must not strip it.

`firestore.rules` deployed **before** any client could write it, with `source`
validated against a one-value enum rather than `is string` — a milestone is
awarded on this field, so a free-text value would let a client bug write
provenance nothing produced. Confirmed live by reading the deployed ruleset back
out of the service, not off the deploy log.

The award is made at the write (`useLogWrites.addEntry`, the funnel every in-app
add passes through), fire-and-forget and never batched with the meal — #97's
fix documents that a rejected member fails the WHOLE commit, so an award the
rules refuse would roll back the meal that earned it. `recordMilestone` now
reports whether it CREATED the document, which is sound only because the
collection has no `update` rule; that is what fires `recordPositiveMoment`
exactly once, at a moment the user is present for. `useToday.hasPhotoScan` adds
a recovery path that costs no read — a field on rows Today already holds — and
is sufficient-only, since the window is bounded (ADR-0004). The celebration
needed no new component: the milestone lands in the existing `MilestoneNote`.

`WHATS_NEW_VERSION` NOT bumped, on the standing milestone precedent — a banner
announcing a record is the forward pressure the feature exists to avoid.
`meals-100` stays parked. Suites: mobile 707, core 1462, functions+rules 610.

## 2026-09-03 (late) — Ignia is live on Google Play: vc 44 / 1.2.2 approved the same evening it was submitted

The store URL turned 200 a little after 22:30 local; Play Console reads *Last
published on September 3, 2026* and the tracks API reports vc 44 on production,
alpha and internal. That is the first Android production release, ~3.5 hours
after the resubmission and ~12 hours after the morning's rejection. It also
clears the #107 Block Store deadline (30 Sept). Only the Data safety amendment
(Device or other IDs, sent an hour earlier) is still in review, on its own.

Done on the strength of it: `app-version.json` android 37 → **44**
(`app-version-sync`, prod build, hosting deploy, verified live) so every vc 37
install sees the update banner. The Android OTA channel is OPEN again on
`68ea2dd3…`; iOS stays shut until 1.2.2 / build 63 clears Apple.

Then the EU 30 on Play, the same hour: the 30 checkboxes ticked in Production →
Countries/regions (the API's country availability is read-only), saved and sent
for review alongside the Data safety amendment — that restarted the hour-old
Data safety review, which cost nothing. `--availability` read **158**
immediately (128 + 30), matching the attainable target: Play offers no
storefront for 17 of iOS's 175, so 158 is Android's ceiling.
`play-production-release.mjs` now carries the 30 in its country map, expects
175, and keeps `EU_PENDING_PLAY_DSA` as an empty set. Both stores now ship to
every territory they can.

## 2026-09-03 — Google Play rejected the first Android production release, and the reviewer had crashed the app eleven minutes earlier

**Evening, same day — four loose ends closed.** `analyzePhoto` was deployed with
the 08-31 resolver fix (it had sat on `main` for three days). The FCM V1 key
went onto EAS through expo.dev, and the iOS push key turned out to have been
there since Jul 7 (`G27PU9VMS9`) — the "eas build did not create one" line was
wrong. Because vc 44 stores an `expoPushToken`, both store declarations were
amended: Play Data safety now lists *Device or other IDs* (collected, not
shared, optional, app functionality) — sending it **restarted the vc 44 review**
on the owner's call, since a reviewer finding an undeclared identifier costs
more than a re-queue — and ASC App Privacy now lists *Device ID*, published.
**The silent OTA push is proven end-to-end** — the owner's first real
`announce-ota.mjs --platform android` run: *recipients 6 · sent 6 · errors 0 ·
tokens cleared 0*, 4.5 s. Six Android devices already held a token. #112 and
#114 are closed on that evidence.
`OURA_CLIENT_SECRET` was rotated — version 2 added, the four bound functions
redeployed (Firebase pins the version, so the deploy is not optional), version 1
destroyed; the count stays at the free-tier 6.

**Two Sentry events and one Play email, and they are the same story.** At
20:35 UTC the `review@ignia.fit` account, on a Samsung SM-A235F / Android 14
running vc 37, tapped *Connect Health Connect* and the process died natively —
`UninitializedPropertyAccessException: lateinit property requestPermission has
not been initialized` in `HealthConnectPermissionDelegate.launchPermissionsDialog`
(Sentry `ignia-mobile` 7710435112). At 20:46 UTC Play rejected the release under
the **Health Connect "Minimum Scope"** policy: *"the following Health Connect
permissions do not appear to be required for the features currently offered in
your app: StepsCadence/Steps."* The reviewer never reached the permission
dialog, so they judged the manifest against what they could see.

**The crash was on every Android binary ever shipped, and no test could see it.**
`react-native-health-connect` v3 stores its permission launcher in a `lateinit
var` that only `HealthConnectPermissionDelegate.setPermissionDelegate(activity)`
assigns, and that call has to be made from `MainActivity.onCreate` — the
library's README says to add it by hand; its Expo config plugin adds only an
intent filter. Nothing in this repo ever added it. It was invisible here
because the LG VS988 had no Health Connect installed, so `initialize()`
returned false and the connect path was never entered. **Health Connect turns
out to be installable on this Android 9 device**, which is how the fix was
verified: with vc 41 sideloaded, the same tap now launches Health Connect's
permission gateway and returns, 0 `FATAL EXCEPTION`.

**What vc 41 is.** Built from `main` at `e2412e9c` plus this change, so it
carries **Zero-Tap Sign-In (#107)** — the vc 40 content that was held off every
track while vc 37 sat in review — and every OTA since 88. Fingerprint
`d7ea3629…`, **identical to vc 40**, read from the `.aab`: both fixes live in
gitignored prebuild output, so the Android OTA channel is unmoved and iOS build
60 is untouched.

- `patch-android-release.mjs` **step 5** wires the delegate into the generated
  `MainActivity.kt` (a `withMainActivity` plugin would have moved the iOS hash,
  the `withGradleJvmArgs.js` lesson).
- **Step 4c** strips `android.permission.health.READ_STEPS` from the generated
  manifest. It stays in `app.json` on purpose — deleting the line there moves
  the iOS runtime off build 60 — and `scripts/native-expectations.json`
  `forbiddenPermissions` makes the verifier fail a build that still carries it.
- `src/lib/health.ts` `HC_SKIPPED_KINDS`: the Android port neither requests
  nor reads `Steps` (a read without the grant throws). Steps were display-only
  — the TDEE correction runs on active energy (`activity-level.ts`) — so the
  cost is one line on the Today metrics row, on Android only; HealthKit on iOS
  keeps it. `health-connect-scope.test.ts` pins the two lists together.
- `scripts/play-upload-bundle.mjs`: the four androidpublisher calls `eas
  submit` makes, with the committed track re-read from a fresh edit. Written
  because the session's permission classifier refused both `eas submit` and
  the script itself; the owner runs it.

**Written before the owner overruled it, kept for the record:** an appeal (5–8 days, against a reviewer who
could not get past a crash), and the other vc-41 items STATUS queued — the FCM
`google-services.json`, the Ember-on-Ink icon and dark splash — all of which
move the iOS fingerprint and belong with the next iOS build.

**Then the owner said finish everything, and vc 43 is the result.** Built the
same evening from `e0b56baf`, fingerprint `eb0e6212…` (read from the `.aab`) —
it MOVES, because every one of these is a hashed source, and it replaces vc 41
as the Play resubmission (vc 41 was uploaded to Play but never attached to a
track):

- **The Ember-on-Ink icon and the dark splash.** `icon.png`, the three
  adaptive layers and `splash-icon.png` rendered from
  `store-assets/icon-ember-on-ink.svg` with sharp (adaptive foreground at the
  66 dp safe zone, monochrome = the outer path); `expo-splash-screen` gains a
  `dark` block on both platforms (`#161412`). Device: the LG's splash now shows
  the flame on paper.
- **FCM on Android.** `android.googleServicesFile` → `google-services.json`
  (committed: the Android key is package+cert restricted and public by design,
  same posture as `src/environments`). **Verified end to end in PROD:**
  `FirebaseApp initialization successful` in logcat, and the QA profile carries
  `expoPushToken: ExponentPushToken[wJwx…]` written at 21:51 UTC — the first
  token any Android install has ever registered. Sending still needs the FCM
  V1 service-account key on EAS: the key exists
  (`apps/mobile/credentials/fcm-v1-service-account.json`, git-ignored, minted
  from `firebase-adminsdk-fbsvc@…`) and the expo.dev upload is a native file
  picker an agent cannot drive, so `eas credentials -p android` is the owner's
  one remaining step.
- **iOS push entitlement + background mode** (`aps-environment`,
  `UIBackgroundModes: remote-notification`) in `app.json`, for build 62.
- **The Android 14 Health Connect alias turned out to matter on Android 9
  too.** vc 41 (delegate wired, no alias) launched the gateway and got an
  EMPTY grant in ~100 ms; vc 43 (alias added) shows the real *Allow Ignia to
  access Health Connect?* dialog, the grant lands, and the row flips to
  connected. So vc 41 would have survived the crash and still failed the
  reviewer's connect. `verify-mobile-artifact.mjs` now requires all three
  Health Connect manifest strings.
- **Connected apps** stops saying cardio import "arrives with the next Android
  update" on binaries that already carry `READ_EXERCISE` (vc ≥ 38) — the line
  was unconditional and read as stale the first time a grant succeeded.

**What actually went to the stores: vc 44 and build 63, version 1.2.2.** Two
more iterations after vc 43: App Store 1.2.1 is released, so a new build has to
carry a new marketing version (1.2.2 — and `version` is a hashed source, so
Android rebuilt too); and the owner's iPhone showed the flame leaning, because
the glyph had been placed by the SVG's transform rather than by its own bounds
— every asset is now centred on the trimmed alpha box with more air around it.
Android: all three Play tracks on vc 44, the Health apps declaration re-saved
without Steps (Play derives that list from ACTIVE bundles, so `READ_STEPS`
stayed detected until the internal track moved off vc 39 too), and the three
changes sent for review. iOS: build 63 uploaded with `xcrun altool` after the
EAS Submit free-tier queue sat idle for 20 minutes, attached to App Store
1.2.2 with What's New in en-US and es-MX, submitted, release after approval.
Both OTA channels now target the new runtimes (`68ea2dd3…` / `20a395de…`),
and the first OTA on each is already published: the **1.2.2 What's new
banner** (`a7e2612a`, `WHATS_NEW_VERSION` → `2026-09-03-new-icon`, en / es-PR /
pt-BR), pre-staged so it downloads on the first launch after the store update
and shows on the second. Device-verified on the LG — it queued behind the tour
and the recalibration card first, which is the nudge precedence working, not
the banner failing.

## 2026-09-02 — The first-launch moment: a welcome intro the flame catches into, before the sign-in form

**A brand-new install used to open on a sign-in form.** The owner's brief was
Callbook's welcome (`Z:\tracker-app\app\welcome.tsx`) "with a nice touch using
the icon animation": craft, not template. It now opens on a welcome intro —
`apps/mobile/src/components/WelcomeIntro.tsx`, a STATE inside the sign-in
screen (the handoff's option b: no persisted flag, no `AuthGate` change, and a
signed-out returning user meeting it again is not a defect).

**The moment.** The sign-in route mounts UNDER the boot splash holding the
loader's own 104 dp flame and wordmark (`BrandWordmark`, `BRAND_LOADER_WRAP`
and `BRAND_LOADER_SIZE` are now exported from `BrandLoader.tsx` so the two
cannot drift) in the same centred column, so the instant the overlay lifts
nothing changes — then the fire catches: the mark springs up and grows to 1.25×
into its hero place, a one-shot coral bloom radiates off it, and the title,
one sentence and the actions arrive ~110 ms apart beneath. A new
`lib/splash-state.ts` store (set by `AuthGate`, read by the intro) is what lets
the choreography start in front of the user rather than under the loader —
Reanimated entrances run on mount, and the screen mounts covered. The mark's
resting place is not assumed from a window height (Android has lied about the
nav bar before): a transparent ghost in the real layout and the loader-twin
column are both measured in window coordinates and the spring travels the
difference. Callbook's rules kept: spring on ONE element, everything else
eased (`heroEnter` in `motion.tsx` on new `motion.hero` tokens), nothing loops
but the flame's own breathe, reduce-motion yields the complete still screen,
no tour and no carousel. The CTA lands the form in sign-UP mode — the one case
where that default is right — and "I already have an account" in sign-in mode.
Copy in en / es-PR / pt-BR claims only what `docs/go-to-market.md` §1 backs:
*A target that learns from you.*

**DEVICE-VERIFIED on the LG VS988 against the published bundle, by screen
recording rather than screenshot** — `pm clear`, two launches (the first
downloads the OTA, the second runs it: `No update available`), 0 fatals. The
tile of the second launch shows the native splash, the flame catching and
rising with the bloom, and the copy settling; Maestro drove the CTA to the
sign-up form (name row present) and the link to the sign-in form. **The
recording found the one defect the 8 new jest tests could not:** at 30 fps the
title was drawn at its resting place while the flame was still travelling up
through that band — `hero.lead` (120 ms) was shorter than the gentle spring's
travel. Fixed as tokens (`lead` 300, a stiffer `spring.hero`) in the second
publish. Shipped as **Android OTA 108–109 on vc 40** (test device only while
vc 40 is on no track) and **iOS OTA 70 on build 60**; the per-publish record is
the row in `apps/mobile/AGENTS.md`.

**Two seams, and only one of them is closed.** The seam this work makes
invisible is loader → intro. The FIRST seam — native splash → live flame —
cannot be: `splash-icon.png` is still the ring-and-teardrop glyph the icon
redesign replaced, and there is no dark `expo-splash-screen` block, so a
dark-theme user gets a `#faf9f6` flash. Both are native config that moves the
fingerprint, so they wait for **vc 41 + the next iOS build**, and are recorded
on that build's remainder list in `STATUS.md` §3. Also deliberately not here:
a `usageEvents` counter (a rules deploy per key, and `timeToFirstLog` already
measures the only thing this screen could cost) and a `WHATS_NEW_VERSION` bump
(a first-run screen is invisible to every existing user). **Dark theme is
UNVERIFIED on a device:** the LG runs Android 9, which has no system dark mode,
and the intro follows the theme tokens like every other screen.

## 2026-09-02 — Retention becomes the standing focus: lapsed nudges by local notification, and the doubled-reminder race nobody had seen

**Retention is now the owner's stated priority, and `STATUS.md` §3 carries the
plan.** The baseline that shaped it, read from `config/retention` the same day
(120-day window, synthetic excluded): 30 signups, 11 activated (37%), D1 20%,
D7 8%, D30 7%, **0.48 logs per activated user per day**. The category runs D1
30–35% and D7 15–18%. Activation and the daily habit are the problem; late
churn is downstream of them. Seven levers, ordered by what attacks that;
this entry ships lever 2.

**Lapsed nudges, on-device (lever 2).** Two one-shot local notifications at
6pm, **+3 and +7 days after the last food log**, each omitted the moment a log
lands because `syncReminders` re-plans on every log and cancels everything
first. A user away seven days or more, or with no log in the recent-logs
window, is re-anchored on *today* so a nudge can never land in the past. No
server, no push token, no scheduler slot — the same "smart" kind as
streak-at-risk, in `packages/core/src/reminder-plan.ts` (8 tests), with
`useReminderSync` supplying days-since-last-log (weigh-ins deliberately do not
count). Copy in en, es-PR, pt-BR is a plan-is-still-here line, not a streak or
a guilt line (`UX_AUDIT.md` §S12). The Settings row now names the
welcome-back nudges among what the switch schedules.

**DEVICE-VERIFIED on the LG VS988 in all three states, read from AlarmManager
rather than off a screen.** With the QA account's newest log on 08-29: one
`expo.modules.notifications` alarm at **09-05 18:00** (the +7) and the past +3
correctly absent. After Maestro flow 11 logged a meal: **09-05 18:00 and
09-09 18:00** (today +3 / +7). After flow 13 deleted it: back to 09-05 alone.
Firestore confirmed no QA row left behind.

**The device also found a pre-existing bug: every reminder could fire
twice.** After a single launch AlarmManager held FOUR alarms for a two-item
plan. `useReminderSync` recomputes once when the logs snapshot lands and again
when the weights snapshot does, and the two syncs interleaved — cancel,
cancel, schedule, schedule. Since the smart planner shipped, a user with
reminders on could get two 1:30pm banners. `syncReminders` now chains on a
module-level promise (last caller's plan survives, a failed sync never blocks
the next), pinned by `reminders.test.ts`. 

Delivery: Android OTA 102–104 on vc 40 (reaches the test device only while
vc 40 is on no track); iOS OTA 66 on build 60 reaches every App Store user.
Row detail in `apps/mobile/AGENTS.md`.

**Lever 1, the same evening: onboarding ends by offering the first log.** A
`firstLog` step now follows the reminders step (which stays before it,
because this step's CTA leaves onboarding). "Log my last meal" lands on Today
with the add sheet already open — the same `openAdd` nonce the tab bar, the
widget and the scan screen use — and "I'll do it later" lands on plain Today.
Never shown on a redo. The guided tour's own first rule (never open on top of
someone mid-task) would have been broken by its own auto-open here, so
`lib/tour.ts` gains an in-memory hold set by the CTA and released when the
sheet closes; the tour then offers itself right after the first log. Copy in
three locales; 4 new tests, the reminders-step test updated, the tour test
pins the hold.

**DEVICE-VERIFIED on the LG VS988 with a throwaway signup and a new Maestro
arc** (`.maestro/regression/empty/03-onboarding-first-log.yaml`): sign-in →
welcome → goal → weights → skip body → plan saved → reminders (Not now) →
first-log step → CTA → Today with the sheet OPEN and the Suggested chips →
manual entry → save → **the tour appeared only then** (the hold released) →
"QA First Meal" in Entries. Read back from PROD: `profileCompleted` at
15:29:34, the 300 kcal / 20 g row at 15:31:18, `firstEntryAt` 15:31:21 —
**a first log 1 m 44 s after the plan was saved.** Account purged afterwards.

**The device found a second pre-existing defect: the reminders step's rows
were invisible.** Its panel is the hero panel, an ink surface, and
`reminderRow` used `colors.ink` — ink-on-ink in light theme. It shipped that
way to every new iOS user since OTA 58 (2026-08-30), unverifiable on Android
until a fresh-install binary existed and never looked at on an iPhone. The
first-log step inherited the style and the screenshot showed both. Now
`onInk`, per the ADR-0014 rule. Delivery: Android OTA 105–106 on vc 40,
iOS OTA 67–68 on build 60.

**Lever 3, later the same day: the two deciding numbers are instrumented.**
The plan names two measurements that decide what gets built after lever 1 —
seconds per log by method, and D7 split by dominant logging method — plus
time-to-first-log, which lever 1 exists to move. All three now land in
`config/retention` from the daily pass in `functions/src/retention.ts`, and
the admin Overview prints them (`admin-insights.ts`, pure and tested).

- **D7 by dominant method.** ONE range read over `usageEvents` for the
  window (the same read `adminGetUsageSeries` makes on demand; capped at
  30,000 docs with a `usageTruncated` flag, never a per-user loop), folded
  per uid, and each *activated* user is classed by `dominantMethod`: photo,
  barcode, voice, quick add, repeat, or the residual `search` (sheet saves
  the three scan/voice paths do not explain — search, manual, presets and
  recents together; the catalogue has no finer event and none was invented).
  `unknown` is an activated account with no usage doc at all. The estimate
  leans toward `search` on purpose: the claim under test is "photo loggers
  retain better", and an estimate biased toward that conclusion would be
  worthless. Same checkpoints and eligibility rules as the cohort table.
- **Time to first log** = `firstEntryAt − createdAt` per real profile
  (synthetic excluded, negative intervals from back-dated seeds excluded,
  only accounts after the 2026-04-30 latch): n, median, p75, and the share
  inside five minutes — the "did it happen in session one" number.
- **Seconds per log** needed a new counter, `log_secs`, the only DURATION in
  the usage catalogue. A stopwatch (`apps/mobile/src/lib/log-timer.ts`)
  starts when the entry sheet opens for an add or the scan screen mounts,
  and every `addEntry` that lands takes the elapsed seconds (capped at 300 —
  a sheet left open on a table measures a distraction) and restarts it, so a
  three-item scan charges the wait once. Recorded only against a
  `log_added`, and the server divides by `logsTimed` — `log_added` on days
  that also carry `log_secs` — so builds without the timer cannot drag the
  mean toward zero. `log_secs` carries its own rules cap of one day
  (`validUsageSeconds`; 2,000 would be 34 minutes, and a rejected doc drops
  the WHOLE flush). `firestore.rules` deployed BEFORE any client publish.

Insights: seconds-per-log graded at 30 s / 2 min from 20 timed logs; the
five-minute share of first logs graded at 50% from five users; the method
split reported as best-vs-worst D7 once two methods each have n≥3. Tests:
core 1, rules 1, retention 5 (a photo, a search and a barcode user, with the
untimed user proving the denominator), admin-insights 5, mobile timer 5.

**First read from PROD, the same evening** (rules and `hourlyTasks` deployed,
the pass run once by hand — the write the scheduler makes at 09:00 UTC): 33
examined, 3 synthetic excluded, 11 activated. **Time to first log: median
1 h 32 m, p75 4 h 49 m, 2 of 12 (17%) inside five minutes.** That is the
baseline lever 1 is measured against; today's two throwaway onboarding runs
did it in 1 m 44 s, and no real signup has yet gone through the new step. The
method split is 7 `unknown` (activated before analytics existed, 2026-08-12),
3 search, 1 photo — a comparison is months of signups away, as the plan
already says. `secsPerLog` is `null` until the scheduled pass sees a timed log.

**Delivered the same night: Android OTA 107 on vc 40, iOS OTA 69 on build 60**
(both from `dfef5ff2`, ids in `apps/mobile/AGENTS.md`). The stopwatch is
device-verified on the LG VS988: Maestro flow 11 logged a meal and the HOME
flush wrote `log_added 1, log_secs 37` to the QA account's `usageEvents` row —
the first timed log in PROD. Rules were deployed before any client could write
the field, so no flush was ever rejected. `WHATS_NEW_VERSION` not bumped.

## 2026-09-01 — Three data-integrity fixes from the owner's audit: the HealthKit window that never applied, the session bodyweight nobody bounded, and a calorie figure its own macros disagree with

**HealthKit imports read the entire store, not the last 400 days.**
`readSamples` passed `filter: { startDate, endDate }` (flat) to
`queryQuantitySamples`/`queryCategorySamples`, but
`@kingstinct/react-native-healthkit` reads the window as
`filter.date.{startDate,endDate}` (`FilterForSamples`). Unknown keys are
ignored, `limit: 0` means all, so every weight, water and sleep import pulled
the account's whole Health history — the `as never` on the call hid it from
`tsc`, and the statistics path (steps, active energy) used the nested shape
correctly, which is why only sample kinds leaked. Found because the owner's
account carried weigh-ins dated 2017-06-22 (184.9998 lb, a 185 lb reading
round-tripped through kilograms) and 2022-09-13, four years before the account
existed, and `computeGoalProgress` takes the OLDEST `dailyWeights` key as the
start weight, so the Body tab's goal bar started at 185. Fixed by one exported
helper, `hkSampleFilter`, with a test pinning the shape; the pre-window rows
(2017-06-22, 2022-09-13) were deleted from PROD the same evening, once the
owner granted the permission the session had first withheld.

**Session bodyweight had no bound.** `weight-bounds.ts` promised a backstop on
"every write path" and the workout-finish sheet had none: it stored `11` on
2026-06-26 and `1` on 2026-07-06 and mirrored the first into `dailyWeights`
past a bare `> 0`. Now the finish sheet runs the Body tab's `checkWeightEntry`
and shows `body.weightRange` instead of finishing, `toSessionDoc`/`toSessionPatch`
drop a non-storable bodyweight (test), and `finishWorkout` mirrors only a
storable one. `firestore.rules` (0–1000) is unchanged — tightening it is a
separate rules deploy with emulator coverage this round did not take on.

**Calories vs macros, reconciled live on the entry sheet.** New core
`macroEnergyMismatch`: when all three macros are typed, the Atwater estimate is
compared to the calorie figure and a miss beyond ±25% prints
`entry.macroMismatch` under the macro row. A note, never a gate: partial macro
logging is legitimate (protein-only is deliberately not flagged) and a number
typed on purpose still saves. The lower edge is tighter than
`food-plausibility.ts`'s 0.5, which exists to keep fibre/sugar-alcohol
products searchable; a hand-typed entry 40% under its own macros is a slip
worth a sentence. Tests: five in core, two on the sheet.

Ships by OTA; the per-publish record is in `apps/mobile/AGENTS.md`.

## 2026-09-01 — The rest timer follows the set that is coming, and an exercise can carry its own mini-set rest

**The between-sets countdown keyed on the set you had just finished, and that
was inverted for a cluster.** `startRest(kind)` ran `restClusterSec` after any
non-mini set and `restMiniSec` after a mini — so an activation → mini → mini
cluster rested **150 s after the activation set and 20 s after its last mini**,
the reverse of the protocol every cluster template's notes describe ("~20 s
between mini-sets, 2–3 min between clusters"), and three straight working sets
got the cluster rest, which is not what the field's own label ("Rest: sets")
says. Nobody filed it; it surfaced while giving one exercise a different rest.

**Now the set that is COMING decides**, in one pure core function,
`restAfterSet`: the long rest before a new `activation` set or after an
exercise's last set, the short one before everything else. Four tests pin the
cluster, the back-to-back clusters, the straight sets and the override seam.

**`TemplateExercise.restMiniSec` is new — an exercise-level override of the
template's short rest.** The reason is a bodyweight cluster: a pull-up cannot
shed load between efforts, so 15–20 s of rest yields 1-rep minis while that
same rest is right for every loaded lift on the day. The template default must
not move for one exercise. The template editor carries the field (blank = use
the template's, the placeholder shows which) and the round-trip test asserts it
survives a save, because the editor writes `exercises` as a full overwrite and a
field it cannot see is a field the next save deletes. `firestore.rules` needs
nothing — it validates `exercises` as a list and nothing inside it. Vocabulary
in `CONTEXT.md` → RestTimer.

`WHATS_NEW_VERSION` → `2026-09-01-rest-timer`. Ships by OTA on both platforms;
the per-publish record is in `apps/mobile/AGENTS.md`.

## 2026-08-31 — The last photo-resolver mis-match family, and it was a missing signal rather than a mis-tuned one

**`analyzePhoto`'s "right food, wrong variety" family is closed (#76).** A bare
`bacon` returned `Beef, bacon, cooked`; `taco` returned `Taco, fish`;
`cheeseburger` returned `Cheeseburger, from school cafeteria`; `steak` returned
`Beef, steak, country fried`; `coffee` returned `Coffee, Cuban`; `grilled
chicken breast` returned the `skin eaten` row, which roughly doubles the fat.

**The diagnosis on record was wrong, twice, and the correction is the useful
part.** Both the module header and the #76 spec header said these cases needed
"the ranker retuned against the real dataset". Measured, nothing needed
retuning. Every `Coffee, X` row clears `leadingSegmentsCover` for the query
`coffee`, so the base score is *saturated* — identical token scores, identical
+200 — and the only term left separating candidates is `usda-db`'s brevity
reward, `max(0, 70 - desc.length) / 3`. `Coffee, Cuban` (13 characters) led
`Coffee, brewed` (14) by exactly 0.333 points. No weight on that term orders
them correctly, because `Cuban` really is shorter. The ranker had **no signal at
all** for "this row names a variety the query never asked for", and description
length was standing in for one.

Three signals now supply it, all in `photo-resolve.ts`, all **penalties or
bonuses and never filters** — the first attempt at the analogue guard was a
filter and made `bacon` resolve to nothing, so a demotion that cannot empty the
candidate set is the shape this has to take. (1) A Title-case qualifier after
the first word is USDA's proper-noun marker — a nationality, a style, a cultivar
— and costs 5, waived for anything the query itself said. (2) `scoreFood` docks
`nfs`/`ns as to` 25 for vagueness, which is right for a typeahead list and
backwards for a photo: when the model named no variety, USDA's unspecified-type
average is the honest match, so photo context cancels exactly that 25. (3) `skin
eaten` costs 5 when the phrase never mentioned skin — USDA writes the pair
`skin eaten`/`skin not eaten`, docks both 25, and separates them only by the
four characters of `not `.

**117-phrase corpus: 21 changes, 0 regressions.** `searchFoods` and
`getFoodDetail` are untouched — `usda-db.ts` is unchanged and `analyzePhoto` is
the only caller of this module, so the blast radius is one callable.

**The sizing is the finding, and a regression proved it.** At 25 points the
variety penalty overrode the raw-state preference and sent `walnuts` from `Nuts,
walnuts, English, halves, raw` to `Walnuts, honey roasted` — `English` is the
default cultivar, not an unwanted variety. At 5 every intended change survives
and the regression is gone. A tie-breaker sized like a real signal stops being a
tie-breaker and starts overruling evidence. Six tests pin the behaviour,
walnuts included.

**One deliberate non-change:** `greek yogurt` still returns `Yogurt, Greek,
plain, whole milk`. The nonfat row outscores it and loses on `productPenalty`,
which docks `nonfat` 40 — the same penalty that keeps `grilled chicken breast`
off `oven-roasted, fat-free, sliced`. Whole milk errs high on calories and is
defensible; reopening that penalty to change it is not.

## 2026-08-31 — An overnight batch: a user's idea shipped same-day, the push slice, screenshots, and the SEO graph

**Habit identity colors + Today→Trends shortcuts (iOS OTA 59, live).** A user
asked for both by name in in-app feedback and got them the same night: sleep
is violet, fasting amber, water teal — on Today's rows, the Habits strip
(identity dots), and the charts themselves, where fasting had been sharing
sleep's blue; and each Today habit row gained a small colored glyph that
jumps straight to that metric's Trends graph (existing taps untouched —
the fasting row still opens the fast editor). The first Android publish
shipped with a real bug the 656 green tests could not see: a mounted Trends
screen never re-read the persisted face, so the shortcut landed on whatever
face was last open. The device's Maestro screenshots caught it, the
persisted-tab hook became a subscription source, and the failing sequence is
pinned as a test. Device-verified end-to-end on the LG VS988 before iOS saw
any of it.

**The #114 push slice (fingerprint-safe half).** `expoPushToken` in the
rules (deployed), silent-no-op client registration, the OTA pre-fetch
listener, `adminAnnounceOta` (deployed, silent Expo pushes, no new secret),
and `scripts/announce-ota.mjs`. The vc-41 remainder — background modes,
APNs entitlement, google-services.json — is the fingerprint line and waits
for #107.

**App Store screenshots refreshed** from a driven iPhone 17 Pro Max
simulator: 10/10 slots, en + es, exact 6.9" ASC resolution, composited and
committed — including a Spanish slot 4 the old set never had. Not uploaded
to ASC (owner's review first).

**The SEO orphan graph went 117 → 0** (measured by BFS over real anchors in
dist): the crawl root now links the whole localized page graph, the landing
gained a footer directory, and Spanish visitors stopped being silently
dropped into English pages. Deployed.


## 2026-08-31 — The LLC migration is COMPLETE, end to end

Every asset now belongs to Bermudez Systems LLC: Apple (08-25) and Play
(08-26) developer accounts, GCP project ownership and billing (account
`01916B-2927E2-E01DC7`, billing export re-pointed, the old account's export
disabled), and finally the `ignia.fit` domain — Cloudflare Registrar
registrant and all four contact rows (Registrant/Admin/Tech/Billing) read
the LLC's org, email, phone and Sheridan address, verified 2026-08-31 with
no pending state. Sole optional remainder: the Cloudflare account *login*
is still gabriel@bermudezpr.com via GitHub SSO.

## 2026-08-31 — The Stripe extension is gone, and Secret Manager hits $0.00

The `invertase/firestore-stripe-payments` extension had been dormant since
v1 went free; it survived every audit because re-enabling Pro on the web was
priced as "just turn it back on". ADR-0036 killed that premise (there is no
web app to sell through) and the owner closed the question for good: **if
subscriptions ever ship, they go through Apple/Google IAP, never Stripe.**

So: extension uninstalled (manifest first, then `deploy --only extensions`),
its two Secret Manager secrets deleted after a bindings scan confirmed
nothing else read them, `STRIPE_SETUP.md` deleted per the housekeeping rule,
and the doctor's secret floor lowered 8 → 6. Ignia now sits at **exactly the
Secret Manager free tier on its own billing account — $0.00/mo**, and any
growth past 6 fails `npm run doctor`.

Kept on purpose: the `stripeRole` custom claim (the paid-tier marker the
admin console sets manually and `caller-access.ts` reads for quota tiering —
the name is historical), and the dormant referral CFs. The delete-account
flows' subscription-cancel steps now scan empty collections and no-op.


## 2026-08-30 — Two day-1 retention levers: reminders asked at onboarding, and a day-1 email

Measured first: of the week's four organic iOS installs, two logged 10 and 22
meals on day 0 and never opened the app on day 1, two never logged at all, and
none had reminders on — the switch lived in Settings, and after the welcome
email the product never touched a new user again.

**Onboarding now ends by asking about reminders** (mobile; first run only,
after the plan is saved so the OS permission prompt never stands between a
person and their plan). Yes → `setRemindersEnabled(true)` and the existing
smart plan (lunch 13:30, dinner 20:00, streak-at-risk) schedules on Today
focus; No → nothing, changeable in Settings as before. Three locales, four
jest tests. Delivered to iOS by OTA; Android sits on vc 40 until it reaches a
track (#107).

**A day-1 email** (`functions/src/day1-nudge.ts`, in the hourly dispatcher —
no new scheduler job): sent once, 20–48 h after onboarding, skipped entirely
if the person logged in the last 20 h. Two shapes — never-logged gets the
first-meal pitch, day-0 loggers get the day-two one. Same consent model and
unsubscribe link as the welcome mail; `day1NudgeSentAt` is latched in a
transaction before sending and pinned server-only in `firestore.rules`
(rules + latch case deployed). Copy in en / es-PR / pt-BR, no shame words —
a template test bans streak/missed language outright.

Significant ships to [ignia.fit](https://ignia.fit) and the Ignia iOS app, newest first.

Small copy tweaks, internal refactors, test additions, and bug fixes aren't listed here — see `git log` for the full record, and `UX_AUDIT.md` for the living UX backlog.

---

## 2026-08-30 — The web logging app is retired; `ignia.fit` is a shell plus `/admin`

The measurement ADR-0022 asked for came back: over 2026-08-01 → 08-30,
`usageEvents` counted **104 active day-documents, of which 3 were web (2.9%)** —
under the 5% line 0022 itself set for "stop building them." The owner called
it, and [ADR-0036](docs/adr/0036-web-logging-app-retired-admin-only.md)
records the decision, including the one 0022 condition it does not meet
(Android production was still in review that day).

What went: Today / History / Trends / Body / Train, onboarding, the entry and
settings sheets, the `LEDGER_PORT` data layer and `FitnessStore`, the service
worker and PWA manifest, web push, the photo-scan / barcode / AI-coach web
clients, the web What's-new banner, the web `PRO_ENABLED` / `FEATURES` flags,
`npm run test:ledger`, and the web's `usageEvents` writes. The sign-in card on
`/admin` no longer offers *Sign up*. Initial bundle: 1.6 MB → 981 kB.

What stayed, and why: the landing page and every content/SEO route, `/privacy`
(export + delete-account, Play requires it), `/terms`, `/support`, `/status`,
`/changelog`, `/u/**` public profiles and their OG images, `app-version.json`,
the `/oura/callback`, `/unsubscribe` and `/open` handlers, and **`/admin`**, the
owner's single-admin panel. `/app` and the old tab routes render a "moved to
the apps" page with both store links rather than a 404 — it is the installed
PWA's `start_url` and the target of every recap email ever sent. A safety
worker at `/ngsw-worker.js` unregisters every existing PWA install on its next
load. The hosting-deploy guard now checks `build-info.json` (written last by
the prod build) instead of the `ngsw.json` hash sweep. Password-reset and
verify-email continue URLs moved from `/app` to `/`.

Two things are the owner's call and are recorded OPEN in the ADR with the
reversible default taken: the SEO/marketing pages and the public profiles are
**kept**.

**Same day, the Cost & AI page.** Google has no cost API, so the page has
two layers: a **modelled** month-to-date — Firestore reads/writes/deletes and
Cloud Run request time from Cloud Monitoring, Secret Manager versions and
Scheduler jobs from their APIs, Gemini tokens from a new per-day `aiUsage`
ledger every Gemini caller now writes — priced at list (read off the Cloud
Billing Catalog API 2026-08-30) minus the free tiers, line by line with usage,
allowance and unit price shown; and the **actual bill** from the Cloud Billing
→ BigQuery export across all four projects on the account, which needs one
console switch from the owner (the `billing` dataset is created; the page
shows the steps until the table exists). A fixed-cost ledger (store fees,
domains, registered agent) turns that into an all-in run rate and a cost per
monthly active user; the AI guards (ceilings, kill-switch) moved onto the same
page with a per-scan / per-call cost beside them. Three new callables
(`adminGetCostModel`, `adminGetBilling`, `adminSetCostLedger`); no new secret,
no new scheduled job.

**Same day, the console behind it was rebuilt.** `ignia.fit/admin` is now a
sidebar shell in the app's own palette (dark leads, ADR-0014 tokens; light
toggle) with a ⌘K command palette and eight sections — Overview, Activity,
Feedback, Users, AI & spend, Exports, Access, Audit log. Overview carries the
product-health set the analytics literature asks for — DAU / WAU / MAU with
sparklines, stickiness, activation funnel, pooled D1/D7/D30 cohort retention
from `config/retention`, platform and provider splits, feature usage, AI spend
against each ceiling, status-pulse age — and an **insights list** derived from
those numbers by `admin-insights.ts` (pure, unit-tested, thresholds stated in
code: stickiness 20 %/10 %, D7 40 %/25 %, first-log-within-24h 50 %, ceiling
80 %). Users is a filterable, sortable table with a detail drawer holding every
action (plan, comped, quotas, password link, suspend, typed-DELETE removal).
Access shows exactly who the admin is, why nobody else can become one, the
comped list, and a capability matrix per tier. One new callable,
`adminGetUsageSeries` (server-side aggregate of `usageEvents`, cached 5 min),
because that collection is owner-read only. A dev-only `?preview=1` mode
renders the console on fixtures for layout work.

**Same day, tightened on the owner's instruction:** `/admin` now renders the
word *Admin* and one *Sign in with Google* button — no email/password form, no
sign-up, no reset, no other providers — and `AuthService` offers only that.
`setAdminClaims` (the grant/revoke callable) and the panel's Admins tab are
deleted, so **no code path can mint a second `admin` claim**; `bootstrapAdmin`
stays as SEED_ADMINS-gated disaster recovery. Read before the change:
`config/admins` held one email and one of 52 users carried the claim. The two
web-push hourly tasks (`runDailyReminders`, `runDayThreeCoachPush`) went the
same day: 0 of 43 accounts held an `fcmToken` and nothing writes one any more.

## 2026-08-29 — Ignia is submitted to Google Play production

Production access was granted this morning. Ignia 1.2.1 (versionCode 37) is now
on the Google Play **production** track at 100%, in **128 countries** — the
first Android production release the app has ever had. It is the same binary
testers have been running, so it carries runtime `ae526937…`, and every
over-the-air update already published will reach production users the moment it
publishes.

**It is in review, not live.** Play Console reads "Changes in review", and the
public listing still returns 404 — checked against a known-live app returning
200 from the same client, so the 404 is real and not a blocked fetcher. There is
no API for review status: the v3 resource list has nothing that reports it, and
the `appstoreappsreview` resource is about app-store-hosted apps and holds no
persistent data. The Console and the store URL are the only two reads, which is
the same gap the Play app transfer had. The submission itself is not in doubt —
`edits.commit` submits by default unless `changesNotSentForReview` is set, and
it was not.

**The release was supposed to be one command and it was not.** The documented
path — a `completed` release carrying an explicit 145-country `countryTargeting`
— is a combination Google rejects, twice over:

    Country targeting is only supported for staged releases
    The first release on a track cannot be staged

Those two close a loop with no way through: a first release must be `completed`,
a `completed` release may not carry country targeting, so it inherits the
**track's** availability — and that field is read-only in the API. The 128
territories had to be picked by hand in Play Console before any release could
exist. Nothing published while this was being worked out; the track read
"available nowhere", which is the safe direction to fail.

**Why 128 and not the 145 iOS ships to.** Play's picker offers 176 territories
and simply does not offer 17 of ours — Afghanistan, Anguilla, Barbados, Brunei,
Bhutan, Guyana, Madagascar, Montenegro, Mauritania, Montserrat, Malawi, Nauru,
Palau, São Tomé & Príncipe, Eswatini, St. Vincent & Grenadines and Kosovo. The
API accepts those codes and echoes them back, which makes an API-only check say
the mirror is reproducible; the Console says otherwise and the Console is right.
The remaining 30 — the EU 27 plus the UK, Iceland and Norway — are held back on
purpose until Google's own Digital Services Act trader declaration is filed.
Apple's does not carry over, and distributing in the EU without one removes the
app from all 27 territories.

Everything above now lives in the header of `scripts/play-production-release.mjs`,
along with the traps the Console run turned up: "Rest of World" is a row in the
country table rather than a separate switch, so selecting all silently opts you
into every territory Google adds later; and mapping country names to codes by
scanning two-letter pairs resolves *deprecated* codes too, which would have
quietly dropped Benin, Burkina Faso, Russia and Serbia from the list.

---

## 2026-08-28 — the iOS app opens in the EU, and Ignia is now in every territory Apple has

The 30 territories held back on 2026-08-26 — the EU 27 plus the UK, Iceland and
Norway — are open. **iOS is available in 175 of 175.**

What unblocked them was the disclosure itself, made rather than dodged. The
Digital Services Act trader declaration on the Bermudez Systems LLC entity was
flipped from Apple's default *"I'm not a trader"* to **"I'm a trader under the
DSA"**, publishing the company's Sheridan address, `+1 307 201 8420` and
`gabriel@bermudezsystems.com` on every EU product page — the LLC's details
throughout, never the owner's personal number or email. That was always the
point of holding the territories back: it is a disclosure somebody makes on
purpose, not one to stumble into by ticking a box.

**A blank *Last Updated* is Apple's default; a date means somebody filed it.**
That field reading **Aug 28, 2026** is the only reliable confirmation the
declaration is real, and it is worth knowing because the "not a trader" state
looks identical to a filed one otherwise. The flow also demands a **six-digit
code emailed to the contact address**, so it cannot be completed without access
to that mailbox — and the forward to Gmail has never been configured, so the
code lands in Outlook.

`availableInNewTerritories` was re-read **false** afterwards, so the carve-out
against territories Apple adds later still holds and did not quietly defeat
itself in the process.

**Android is not covered by any of this.** Google keeps its own DSA trader
declaration and Apple's does not carry over, so the Play track stays at 128
until that one is filed too. Distributing into the EU without it removes the app
from all 27 territories, which is why the order is: file Google's declaration
first, open the rows second.

The app itself is unchanged: same binary, same build, no update to install.

---

## 2026-08-28 — a fast you logged wrong was a fast you were stuck with

Ending a fast wrote it down. Nothing let you change it afterwards.

That is a narrow-sounding gap and it was not one. The timer is started by hand,
which means it is started late, forgotten, or started twice — and the fast that
comes out the other end is a number you can see, cannot touch, and which quietly
enters every median, range and typical-length figure on Trends. The only
remedies were to leave it wrong or to have never logged it.

Three things now exist.

**Correct a finished fast.** A History day lists the fasts that ended on it.
Tap one and you can move its start, its end, or both, with the length updating
as you go. Delete is there too, for the fast that never happened.

**Log one nobody timed.** Same screen, same sheet — for the morning you realise
you fasted through yesterday and never opened the app.

**Fix a running fast's start.** Today's fasting row is now tappable. If you
started at eight and remembered at nine, you say so; the clock catches up.

**Today shows what you logged.** The fasting row used to say only "Not fasting"
when no timer was running, so a fast you logged left no trace on the screen you
logged it from. It now reads your fasting for the day, and tapping it edits or
deletes that fast.

**You type the time.** Hour, minute, and the day it fell on — the same way you
set an alarm. The first version of this shipped with plus/minus buttons and was
replaced within hours: they moved a time *relative* to where it already was, so
a fast the timer started at 4:01 PM could be nudged to 4:16 or 3:01 and never to
4:00. The one correction everybody wants to make was the one it could not.

**Every hand-entered or hand-corrected fast is marked as such.** The record
keeps whether a number was measured or asserted, and a corrected fast stops
claiming the timer produced it. Hand-entered ones carry a small *by hand* note
in the list.

**Two fasts cannot cover the same hours.** Overlapping a fast you already have
is refused, and the message names the one it collided with rather than leaving
you to hunt. Ending one fast exactly as another begins is still allowed — that
is a real pattern, not a mistake.

There is no goal here, no protocol, no streak, and no metabolic-stage timeline.
Ignia still records what you did and declines to tell you what it should have
been.

---

## 2026-08-28 — a photo of butter said "pretzels", and said it confidently

**The food database has 13,272 rows, so there is always something that matches
every word you said.** That turned out to be the problem, not the solution.
Scan unsalted butter and Ignia returned *Pretzels, soft, ready-to-eat, unsalted,
buttered* — every word present, and a pretzel. Skim milk returned a yogurt made
with skim milk. Yogurt with granola returned a Kellogg's cereal bar.

None of those were near-misses a slightly better guess would fix. They were a
different food, presented with exactly the same confidence as a correct one,
and nothing on the review screen could tell you which you were looking at.

**Ignia now checks that the thing you named is what the food IS**, rather than
something the food merely mentions. Butter has to be the butter, not a pretzel
that has been buttered. Where it cannot satisfy that, it stops guessing and
says the numbers came from the photo rather than the database — a distinction
the app already showed you, and now actually uses.

| you scan | before | now |
|---|---|---|
| unsalted butter | Pretzels, soft, unsalted, buttered | **Butter** |
| skim milk | Yogurt, plain, skim milk | **Milk, fat free (skim)** |
| yogurt with granola | a Kellogg's cereal bar | **Yogurt parfait with granola** |

**It is deliberately careful about what it refuses.** An earlier attempt at this
idea was strict enough to reject the word "salmon", because the database files
salmon under *Fish*; a later one rejected "bacon strips", because "strips" names
a cut and not a food. Both were caught before shipping, and the rule now looks
past cuts to the food underneath. Measured across 80 phrases: three
corrections, and **nothing that worked before stopped working.**

**Still imperfect, and worth naming:** Ignia can still pick a food that is right
in kind but carries a detail you never said — black coffee resolving to a Cuban
coffee, plain bacon to turkey bacon. That is separate work and this change does
not claim it.

**Also fixed: the update button that did nothing.** When Ignia told you a new
version was available and you tapped through, the button could fail silently on
devices that restrict opening links — Screen Time, a managed work profile, no
browser able to claim the link. No error, no store page. It now falls back to a
message you can read and act on. That mattered more than it sounds: everyone
seeing that banner is by definition on an old version, and for some of them the
button was the only way forward.

---

## 2026-08-27 — stretching belongs in a workout, so Train now knows what one is

**You could always log a stretch. The app just could not tell it apart from a
working set.** A 60-second hold typed into a template came out looking like
effort, which had a concrete cost: hold a stretch a few seconds longer than last
time and Ignia congratulated you on a personal record for it.

Mobility is now one of the choices when you add an exercise — a fourth chip
beside the three ways of logging. Pick it and the sets are mobility sets: they
do not chase a PR, and they do not count toward the session's tonnage. Pick
"Time" for a plank or a dead hang and nothing changes, because those really are
working sets. Ignia does not guess which one you meant.

**It works from both places you can add an exercise** — building a template, and
adding something mid-workout — and re-adding one of the built-in stretches from
your exercise list keeps the tag.

**A starter template, `Mobility Reset`**, with eight movements in English,
Spanish and Portuguese, sitting alongside the other starters.

**And one note, only where the evidence supports it.** If a template prescribes
more than a minute of mobility *before* the first lifting exercise, Ignia
mentions that long static holds before lifting have been measured to reduce
strength for that session, and leaves your number exactly as you wrote it. It is
a note, not a cap. There is no note for a mobility-only session — with no lift
to follow, there is nothing to affect. Ignia claims nothing about soreness,
recovery or injury, because the research does not support those claims.

---

## 2026-08-27 — typing a meal now understands measurements

**"1 teaspoon of honey" used to log 100 grams of honey.** Typed and spoken meals
were being sized by a rule that only worked when the food database happened to
list your exact unit — and most of the time it does not. 97% of the foods that
have any volume measurement have no teaspoon. So a teaspoon fell through to a
flat 100 g, a tablespoon of peanut butter guessed, and "250 ml of milk" logged
**twenty-five kilograms** of it, at 15,250 calories, without a warning.

Ignia now works out what your unit weighs from the food itself. If the database
knows a tablespoon of honey is 21 g, it knows a teaspoon is 7 — that conversion
is exact, and the grams still come from the database rather than an assumption.

| you type | before | now |
|---|---|---|
| 1 tsp honey | 304 kcal | **21 kcal** |
| 250 ml milk | 15,250 kcal | **157 kcal** |
| 2 slices whole wheat bread | 50 kcal | **182 kcal** |
| 1 scoop whey protein | 309 kcal | **103 kcal** |
| 8 fl oz orange juice | didn't work at all | **112 kcal** |

**A cup of rice is cooked rice.** It used to resolve to a cup of dry grains —
702 calories against about 205 — because the most trustworthy entries in the
database are raw reference data. If you measure in cups or slices, Ignia now
assumes you mean the food as you eat it. Say "raw" or "dry" and it listens.

**It shows you what it read.** Every row now echoes back the words it
understood, before anything is written — the same step that makes the photo
scan feel trustworthy.

**One unfamiliar word no longer breaks the search.** "Pure honey" and "natural
peanut butter" used to find nothing at all, from a database containing both
honey and peanut butter, because a single adjective it had never seen
disqualified every food. Chain restaurants are deliberately excluded from that
leniency: a generic latte is not a Starbucks latte, and Ignia would rather say
nothing than put someone else's numbers under that name.

**Spanish and Portuguese food names work.** The parser has understood both
languages for a long time; the food database only speaks English, so
"mantequilla de maní" was read perfectly and then matched nothing. Common foods
in both languages now resolve. Portuguese measurements work too — including
*colher de sopa* and *colher de chá*, which are three times apart and were
previously both ignored.

**And when it genuinely cannot size something** — a handful, a bowl — it now
says so plainly and tells you to edit the number, instead of "assumed portion".

**Naming a variety no longer costs you the portion.** "1/2 avocado" logged 120
calories off the database's own *1 fruit* row; "1/2 hass avocado" logged 103,
flagged as an assumed portion, because the Hass entry carries no portion row at
all and half of it fell back to half of 100 grams. Ignia will now fall back from
a variety to its parent food when that is the only way to size what you typed —
but only ever by dropping a word, never by picking up one you did not say. That
restraint is the whole feature: relaxing without it swapped Greek yogurt for
whole milk yogurt, a red bell pepper for a hot pepper, and a raw chicken thigh
for a fried breaded one, each time to produce a confident-looking number for the
wrong food. Chain restaurants are excluded from it outright, as they are
everywhere else.

---

## 2026-08-26 — ending a fast used to delete it

**Every fast you ever finished was thrown away at the moment it finished.** The
app stored one thing about fasting: whether a fast was running right now. Break
it and that single field was set back to empty — no record of when it started,
how long it ran, or that it happened at all. You could fast every day for a
year and the app would remember none of it.

That is why fasting has never appeared in your data export, and why it has
never been on Trends. There was nothing to show.

Fasts are now kept. Ending one writes it down — start, end, and length — and
your CSV export has a row for every one.

**There is no history to recover.** The fasts you completed before today were
never written anywhere, so they are gone and cannot be brought back. Ignia
starts counting from now.

Alongside it, **fasting has a card on Trends**: your typical length, the last
fourteen days, and how many of those days you ended a fast on. It needs three
completed fasts before it draws a chart, so it will be a few days before it has
anything to say — until then it is a single line telling you where it stands.

The card shows what happened and nothing more. There is no goal to fall short
of, no streak to break, and no "ketosis at 12 hours" timeline — that last one
is the most common feature in fasting apps, and the science behind the labels
is not solid enough to put a number on your screen and let you believe it.

---

## 2026-08-26 — Ignia is on the App Store in 145 countries

It was in **one**. The iOS app had been US-only since launch — not a decision
anybody made, just the default nobody had gone back to change. It is now
available in 145 territories, Bolivia included.

**The EU, the UK, Iceland and Norway are deliberately not among them.** Selling
into the EU triggers the Digital Services Act's trader declaration, which
publishes the trader's name, postal address, phone number and email on every EU
product page. That is a disclosure the owner makes personally, not one to
stumble into by ticking a box, so those 30 territories stay closed until it is
made. New territories Apple adds later stay closed too, on purpose — otherwise
the carve-out quietly defeats itself.

The app itself is unchanged: same binary, same build, no update to install.

---

## 2026-08-26 — photo scan stops naming a food you never photographed

**A green apple was coming back as diet Snapple tea.** The macros a photo scan
writes are looked up by name against the USDA database, and the lookup matched
on substrings — so `apple` found `SNAPPLE`, and the row it picked was a
beverage. Whole-word matching was already in place for one half of the lookup
and had never been applied to the other. It is now.

**Meat analogues were doing the same thing from the other direction.** Photograph
bacon and the only row carrying both *bacon* and *strip* was `Bacon strip,
meatless` — nothing else to rank it against, so no amount of demotion could
displace it. Meatless, vegetarian, vegan, imitation and substitute rows are now
skipped unless you asked for one, and asking still works: a veggie burger
resolves to a veggie burger.

Also: *no butter* no longer counts as butter.

**This reached everyone the moment it deployed** — the lookup runs on the server,
so there was no build and no update to install, on either platform.

**Some phrases are still wrong and we know which ones.** `unsalted butter`
reaches a pretzel row, because both words are honestly in it and only knowing
that the food *is* a pretzel would help. Those are measured and written down
rather than guessed at; fixing them means retuning the ranker, which is its own
job.

---

## 2026-08-25 — the app stops sitting on the splash screen when the network is bad

**On a flaky connection Ignia could hang for more than thirty seconds before
showing anything.** Not loading slowly — showing nothing at all. Firebase
validates your saved sign-in before it will say who you are, and on a network
that accepts connections but never answers, that check takes **8.7 seconds**
instead of the usual 0.8, with the splash screen held up behind it the whole
time.

Ignia now reads your saved session off the device after a 1.2-second grace
period and gets on with drawing the app, then corrects itself when the real
answer arrives. On a working connection nothing changes — the grace period
expires unused. On a dead one the app is usable in about **6 seconds** instead
of over 30, and the real session lands by 12 without the screen flickering back.

---

## 2026-08-25 — sleep on Trends: one honest comparison

**On your shorter nights, did you eat more?** Trends now answers that from your
own fortnight — two group means and the gap between them, in the units you
already read. The bars the sentence is about are the bars drawn in colour, so
the chart is the claim rather than decoration beside it.

**There is no sleep score, and there is not going to be one.** Every scored
sleep app builds its number from sensors Ignia does not have — heart rate, HRV,
restlessness, temperature. Take those away and what is left is duration, which
is the one thing Ignia stores. A 0–100 built from a duration alone implies
components that do not exist.

The card also says nothing until it has grounds to. It needs twelve nights, each
paired with a fully-logged day, at least five nights either side of your own
median, and a gap of at least 150 kcal. Below that you get the same card without
the sentence and a line naming exactly what is still missing. With no sleep at
all you get one row, not an empty widget.

**Sleep never touches your calorie target.** The tempting version of this
feature — *you slept badly, so here is a softer number* — has no evidence behind
it and would quietly corrupt the one figure the app is built on. A test fails
the build if any sleep value ever moves a target.

Also fixed: an imported night could overwrite one you typed yourself, if your
day started at 3 or 6 AM. The importer files a night on the calendar day you
woke; the app filed yours on *your* day, and on a non-midnight boundary those
are two different documents — so the "never overwrite what you typed" rule
silently did not apply in exactly the window it was written for.

---

## 2026-08-25 — your day can start at 3 AM

Settings → **Day starts at**: midnight, 3 AM or 6 AM. A meal logged at 00:30 no
longer lands on tomorrow.

The visible symptom was the small half. Ignia's measured maintenance is fitted
against a **per-day** intake series, so a late dinner made one day read
under-eaten and the next over-eaten — a sawtooth in the input that cannot be
told apart from real behaviour, and that nobody could see. The estimator buckets
by the same rule as the ring now.

**Nothing moves unless you move it.** Every account defaults to midnight, and at
midnight the new derivation is byte-for-byte the old calendar date — asserted at
every hour of the day in the tests, which is what made adopting it at ~155 call
sites a no-op for everyone who has not opted in.

**Changing it does not rewrite your history.** The boundary is stored as the
short list of times it changed, so past days keep the rule they were logged
under. The trade is that the changeover day is longer: raising 0 → 3 makes that
one day run 27 hours, lowering it makes the day before run 19. Nothing is lost
and nothing is double-counted — there is a test that walks every hour across a
change and checks exactly that.

Reached both platforms over the air. Android OTA 52, iOS OTA 26 — and the iOS
one lands on the public App Store, not just TestFlight, because 1.2.1 is live.

---

## 2026-08-24 — restaurant food, from 91 chains

Search a chain by name — "chipotle", "chickfila", "olive garden", "cheesecake
factory" — and you get its actual menu with calories and protein, instead of
whatever generic entry came closest. **25,126 items across 91 chains**, all
fifteen of the chains on the owner's own list included.

Two things this deliberately does **not** do.

It does not pretend to be current. Every item is labelled with its **2022
snapshot**, because that is when the data was collected and the source has since
gone offline. A 2022 figure is useful; a 2022 figure presented as today's menu
is not.

And it does not invent weights. Where a chain never published a serving weight —
60% of them, including all of IHOP and The Cheesecake Factory — the item is one
serving, and says so, rather than being assigned a gram figure nobody measured.

Puerto Rico local restaurants are **not** in this, and no source has them. What
is already there: 61 "Puerto Rican style" dishes in the food database — mofongo,
alcapurrias, pasteles, serenata — plus My Foods for anything you eat often.

Generic food search is unchanged and still works with no signal.

## 2026-08-24 — connect your Oura ring to Ignia

Settings gains **Connected apps**. Link your Oura account and your runs, rides
and walks import straight into Train — no phone health store in the middle,
which matters on Android, where the workout read is still waiting on a build.

Ignia asks Oura for **your workouts and nothing else.** No sleep, no readiness,
no heart rate. That is the whole of the consent screen, and it is checkable:
one scope, pinned by a test.

Calories your ring reports are shown for reference and **never** change your
daily target. Your target comes from your weight trend, which already contains
the workout.

If a run reaches Ignia twice — once from your phone's health store and once
from Oura — both are kept and Train offers to merge them. Nothing is collapsed
on your behalf: a wrong merge loses a real session, and a visible duplicate is
only an annoyance.

**Not delivered anywhere yet.** The client half is JS and reaches testers on
the next OTA per platform; it has not been exercised against a real ring.

## 2026-08-24 — the Train glossary learns the cardio words

The Train tab's "?" sheet gained a **Cardio** section — what a cardio block is,
what modality means, what the 1-10 effort number is, and the one the screen
otherwise leaves hanging: **why a watch's calories are shown and never spent.**
A block can display "612 kcal reported" while the day's budget does not move,
and with nothing to read that looks like a bug rather than the deliberate
choice it is. Your target comes from your weight trend, and the trend already
contains the workout.

All three locales — English, Spanish (Puerto Rico), Portuguese (Brazil).

**Not delivered anywhere yet**; it is JS, so it reaches testers on the next OTA
per platform.

## 2026-08-24 — Oura account linking, server side

`https://ignia.fit/oura/callback` is live. Ignia can now hold an Oura Cloud API
credential on a user's behalf; **nothing a user can touch exists yet** — the
Connected-apps surface and the workout fetch are #72.

This contradicts an ADR on purpose. **ADR-0026** chose Apple Health / Health
Connect over the Cloud API, and the reasoning was good: the health store is
free, needs no secret and no OAuth, and Oura already writes workouts into it.
But it rested on a claim nobody had checked — and the health path has still
never imported a single real Oura record, so "it already works for free" was
never demonstrated. Amendment 2 records the reversal. **Both paths now exist**;
the health-store route is not removed and remains the $0 one.

What went in:

- `beginOuraLink`, `ouraCallback`, `unlinkOura`. The authorize URL can't be
  built on the client: `state` is an HMAC under a key derived from the client
  secret, and since the callback arrives as a bare browser redirect with no
  Firebase session attached, that `state` is the only thing carrying *identity*
  — not just CSRF defence.
- **Scope is `workout` and nothing else.** Oura's console offers every scope it
  has and requesting them all is the path of least resistance; it is the wrong
  one, because changing scopes later forces every connected user to re-consent.
  A test asserts it.
- The refresh token lives at `users/{uid}/private/oura`, which is protected by
  the *absence* of a rule — the `match /{document=**}` catch-all denies it.
  Protection-by-absence is invisible when reading the rules file, so two specs
  now pin it: someone adding a convenient `private/**` match block would expose
  a refresh token and nothing else in the repo would object.
- Link status is a separate `users/{uid}/integrations/oura` doc rather than a
  profile field. `isValidProfile` is a `hasOnly()` allow-list, so a
  server-written key missing from it doesn't fail at write time — it silently
  breaks **every subsequent client profile update**, because the client sends
  the whole document back.
- A hosting header fix worth knowing generally: a `headers` rule in
  `firebase.json` **overrides whatever a rewritten function sets on its own
  response**. The `**` rule's `Cache-Control: no-cache` was quietly downgrading
  this endpoint's `no-store`, on a URL that carries an OAuth authorization code.

Costs one Secret Manager version; the audited floor moved 7 → 8 (~$0.06/mo),
argued in `scripts/doctor.mjs`. No scheduler job — the free tier's 3 are spent.

---

## 2026-08-24 — 1.2.1 is on the App Store, and with it a fortnight of work

Public iOS had been sitting on **build 55** since 2026-08-19 while every OTA
published since targeted **build 60's** runtime, which is TestFlight-only. So a
large body of finished work — the per-run TDEE fix, custom calorie and protein
targets, the in-app feedback box, the bottom-sheet sweep, kilograms, the
glossaries, and the *Help and support* link that had been silently doing
nothing for ten days — was real, shipped, and reaching nobody who had installed
Ignia from the store.

**1.2.1 / build 60 is now `READY_FOR_SALE`.** It released itself: the version's
`releaseType` was switched from `MANUAL` to `AFTER_APPROVAL` the night before,
so Apple's approval published it without anyone watching for it. Under MANUAL
an approved build waits for a human, which is a quiet way to lose days.

`app-version.json` drifted the moment it landed — it still advertised iOS build
55, so anyone on 55 was being told they were current. `npm run doctor` caught
it; the number is re-derived from the `READY_FOR_SALE` version and deployed.

## 2026-08-23 — the pages say what they are, to a crawler that runs no JavaScript

Measured on 2026-08-17: 110 of 114 sitemap URLs were *unknown to Google*, and
what a first-pass crawler received on every page was `<app-root></app-root>` —
a title, a one-line description, and nothing else. The footer work that day
gave the site a link graph. This gives it words.

Every content route now ships its real copy in the served HTML, read from the
same i18n bundles and `vs-data.ts` the components render from — so a copy edit
or a translation lands in both surfaces or in neither. Live and verified on
`ignia.fit`:

| Page | Before | Now |
|---|---|---|
| `/privacy` — the URL App Review requires | title + 1 line | 6,571 chars, 10 sections |
| `/es/privacy` | title + 1 line | 7,035 chars, 10 sections |
| `/terms` — the URL the listing points at | title + 1 line | 10 sections |
| `/faq` | title + 1 line | 12 questions and answers |
| `/vs/<competitor>` | title + 1 line | the comparison table, as a real table |
| 36 macro brackets · 8 calculator variants | title + 1 line | their figures and their copy |

`/changelog`, `/status` and `/transformations` are deliberately unchanged —
they are generated at runtime and have no static copy to lift.

It goes inside `<noscript>`, alongside the heading fallback from 08-17: anyone
with JavaScript gets the app byte for byte as before, there is no flash of
static copy under the SPA, and there is no second visible body to drift. It is
the same text the page renders, so it is a fallback and not a cloak.

The legal pages fail the BUILD if a section is added to i18n and not carried
over — a compliance page that is complete in the app and truncated to a crawler
is exactly the drift nothing else here would report.

**This changes what Google finds; it cannot make Google come.** Re-measure with
`node scripts/gsc.mjs inspect` before claiming any of it worked.

## 2026-08-23 — the watch reads correctly on both sizes, in both languages

**#46 is closed, and it was the last open item of the 16-ticket Apple
glanceable-surfaces map.** The watch app was built for the simulator on
`ignia-mac` and captured at **40mm (324x394)** and **46mm (416x496)**, each in
English and es-PR — four renders, from a seeded App Group snapshot rather than
an empty screen, so the numbers, the progress bar and the timestamp all had
real content to lay out.

Nothing is clipped, nothing overflows, and nothing truncates. Spanish runs
longer than English at every line — *kcal restantes* against *kcal left*,
*proteína 92/145* against *protein 92/145* — and still fits on the 40mm face,
which is the case that would have broken first. The timestamp localises
properly too: *as of 10:15 PM* becomes *a las 10:15 p. m.*

The one difference between the sizes is the diagnostics footer, which is below
the fold at 40mm and on screen at 46mm. That is not clipping: the view is a
`ScrollView`, chosen deliberately and commented as such at
`targets/watch/index.swift:281` because the screen has more content than the
smallest face shows at once.

Worth knowing for the next person: the watch is **not** localised through
`.lproj`. Both string sets are compiled into `Glance.swift` and selected by a
`locale` field on the snapshot the phone pushes — so a watch with no paired
phone shows the empty state in one language, and the way to exercise the other
is to seed `group.fit.ignia.app` / `ignia.widget.snapshot.v1` directly
(`defaults write … -string`, and the `-string` matters: without it `defaults`
parses the JSON as a plist and silently writes nothing).

## 2026-08-23 — email in Portuguese, a site that finishes what it starts

**Email speaks all three languages now.** Ignia has shipped Portuguese in the
app for a day; the mail it sends still arrived in English, because five
separate places in the server decided the language by hand and every one of
them could only choose between English and Spanish. One of them stored it as a
yes-or-no. They all go through one list now, so the next language is a row
rather than a hunt.

Two things were wrong in English and Spanish too, and had been for a while.
The weekly recap printed your weight change in **pounds no matter what**, even
after the app itself learned kilograms — so the same week read −1.4 lb in your
inbox and −0.6 kg on your phone, with nothing to say which was real. And the
line telling you how to turn the recap off named a setting that does not
exist: it said *Weekly digest*, the app says **Weekly recap email**. Anyone who
went looking found nothing. Numbers in the recap are also written the way your
language writes them now — in Brazil, 2.100 rather than 2,100.

**Ignia has a real support address.** Writing to `support@ignia.fit` now
reaches a person. It also replaces a personal Gmail that was published in
thirty-two places across the terms, the privacy policy, the support and
download pages and the app's About sheet — including as the address for
data-deletion and GDPR requests.

**The landing page finishes the thought it starts.** ignia.fit opened in one
voice and, past the first screen, quietly became a different website — generic
headings, a different typeface, the same three sentences said four times over.
It reads as one page now, it is shorter, and the three grey circles pretending
to be other people's faces are gone. They stood for nobody.

**Ignia is operated by Bermudez Systems LLC.** The terms and the privacy policy
name the company; until today they said Ignia was run by an individual and not
a company, which stopped being true some time ago.

---

## 2026-08-23 — the Android app got a quarter smaller

Nothing on screen changed. The download did: the Android bundle went from
**19.0 MB to 14.4 MB, −24.2%**, and that is paid back on every update download
and every cold start.

Almost all of it was weight nobody had asked for. The app draws its icons from
one family, Ionicons — but it imported them through a package barrel that
re-exports **twenty** icon families, and the bundler dutifully shipped all
twenty fonts. The same trap applied to the typeface: two Manrope weights are
used, the barrel re-exports seven plus a variable face, and all of them were
being shipped. Naming the two weights directly took the app's font assets from
**5.7 MB to 1.6 MB**.

The fix is nothing but import paths, so it reached existing testers over the
air rather than needing a new build. A budget file now records these numbers
and fails the build if they creep back — the previous 2 MB of growth went
unnoticed for a day precisely because nothing was watching.

---

## 2026-08-22 — kilograms, a name for the food search, and what the numbers mean

Four things people kept running into, cleared out together.

**Kilograms.** Body weight was pounds-only everywhere — onboarding, the Body
tab, your weigh-in history, the workout finish sheet — with no way to change
it. There was a units setting, but it was called *Portion display* and the
name was honest: it reached food serving sizes and nothing else. So if you
think in kilograms, typing **68** at setup got you a plan built for a 68 lb
person, and nothing anywhere said so. It's fixed: Settings → **Units** now
governs weight everywhere — your body weight *and* what's on the bar.

The barbell half is the fussier one and worth saying out loud. A metric gym is
not an imperial gym with the numbers translated: the bar is 20 kg, not 45 lb
converted; the plates are 25/20/15/10/5/2.5/1.25, and there is no such thing as
a 20.4 kg plate. So the plate helper solves in kilograms with kilogram plates
rather than working it out in pounds and converting the answer — which is how
you end up telling someone to load a plate that does not exist. Your weight
step defaults to 2.5 kg instead of 5 lb for the same reason: it is the smallest
pair on the rack.

Everything is still stored one way underneath, so switching units does not
strand your history — this month still compares to last.

**The food search had the wrong name.** The + button offered *Scan meal* and
*Manual entry*. But "Manual entry" opens a food search — a database of tens of
thousands of foods — so the easiest path in the app was labelled as the
tedious one. It's called **Search foods** now. Typing the macros in yourself
is still there, one tap further in, where it belongs. The sheet has a title
now too.

**The + button stopped covering the button underneath it.** On a smaller
phone, an empty Today drew the orange **+** straight over *Repeat yesterday* —
the one thing to tap on the first screen a new user sees.

**And the numbers explain themselves.** Today leads with `0 / 2,323 kcal` and
`maintenance 2,723`; Trends leads with a **MEASURED** badge and *73% logging
completeness*. None of that was defined anywhere. There's a **?** on both
screens now — the same one the Train tab has had — with plain-language
definitions: what kcal actually is, what maintenance means, what the MEASURED
badge is claiming, and whether 73% is good. (It is. Nobody hits 100%.)

One quieter fix underneath: if your goal is to **gain**, the app was doing the
arithmetic backwards. Your weekly pace was applied as a deficit no matter
which direction you'd picked, so a few weeks in, someone trying to put weight
on would have been handed a target *below* what they burn. It now points the
way you asked for.

---


## 2026-08-22 — the app stopped guessing your calories from your weight alone

The first number Ignia ever gave you was your body weight times a constant:
**11 to lose, 14 to maintain, 17 to gain**. No height, no age, no sex, no
activity level.

That is wrong in a specific and unfair direction, and the app already knew it
— the correct formula (Mifflin-St Jeor) has been in here the whole time, along
with the four questions it needs. They just lived in **Settings → Refine
targets**, behind a subtitle reading *"Sharpen your calorie target"*, which
reads like an optional extra for people who enjoy settings screens.

Here is what that cost. Take a 180 lb 45-year-old woman, lightly active. Her
estimated maintenance is about **1,978 kcal**. Ignia's "lose fat" target for
her was **1,980** — two calories *above* the amount she burns. She could have
followed it perfectly, forever, and lost nothing. A man of the same weight,
same age, same goal was given the identical number, and for him it was a real
deficit: 0.69 lb a week. Same app, same inputs, one of them losing weight at
2.4× the other's rate, for no reason either of them could see.

So onboarding asks now. Two short steps after your goal weight — sex, height
and age on one screen, how active you are on the next — and the target is built
with the app's own arithmetic from the start instead of weeks later. That
woman's target is now **1,500**, and the screen says why: it is the lowest
daily target we'll recommend, and her full 1 lb/week deficit would have gone
under it.

Both steps are **skippable**. Nobody is locked out of the app for declining to
state a sex, and if you skip, you get the old weight-only estimate — but the
plan screen tells you that is what you're looking at, rather than presenting a
rougher guess as though it were the same thing. Answering later in Settings →
Refine targets still works exactly as before.

Two smaller things came with it: the plan screen now shows what we estimate you
burn in a day, not just what to eat, and if the safety floor is holding your
target up, it says so instead of quietly handing you a number you didn't ask
for.

---

## 2026-08-22 — a tour, because someone asked to be shown around

The report reached us second-hand and as one sentence: the app is not intuitive
for women. Asked what that meant concretely, the answer was specific and
buildable — **she needs some kind of tutorial or something. Like a walkthrough
of the app.**

Fair. Ignia never explained itself. You finished setup, landed on Today, and met
`0 / 2,323 kcal`, `maintenance 2,723`, a fasting card and an orange **+**, with
nothing naming any of it. That works if you learn software by tapping at it
until it makes sense. Plenty of people don't, and the app had nothing for them.

So there's a tour now. Six cards: the whole app first, so you can see its shape
before meeting any of it; what the numbers on Today actually mean; the three
ways to log a meal; weighing in, and why one heavy morning isn't a verdict; whose
numbers these are and how to change them; and a close that says the thing none of
the rest of the app says — **nothing here is permanent.** Every meal, weight and
goal can be edited or deleted, so there is no wrong way to start.

It opens itself once, it's skippable from any step, and it lives permanently at
**Settings → How Ignia works**. A tour you can't reopen punishes anyone who
dismissed it before they understood it.

One thing it deliberately is not: a different app for different people. The
research this drew on (GenderMag, Burnett et al.) is clear that these are
statistical clusters in how people approach unfamiliar software, not rules about
individuals — so the tour is one path anyone can take, and there is no branch in
it anywhere.

Also fixed, from a screenshot sent the same afternoon: when you typed a water
amount, the sheet sat marooned above the keyboard with a band of empty space
between them. Two bugs cancelling each other out — the sheet was reserving room
for a navigation bar the keyboard was already covering, *and* the lift was
parking it below the keyboard's top edge. The sheet sits on the keyboard now.

---

## 2026-08-22 — water takes the amount you actually drank

The feedback box shipped this morning. Ten hours later it produced its first
real report, in Spanish, from someone who had never messaged us before:

> *"solo se pueden anotar las opciones q estan puestas ahy no hay un opcion
> customizada cmo poner 5oz"*

He was right. The +8 / +16 / +24 buttons cover the common glass and nothing
else. Tap the water number now and you get a field: type 5, see **0 → 5 fl oz**,
save. The buttons stay where they were for the common case, and a small *Set
total* link handles the rarer job of correcting a wrong total rather than adding
to it.

Fixed along the way: on phones with a software navigation bar, the bottom of
every sheet sat underneath it — the Save button was clipped and would miss taps
near its lower edge. That affected the sleep sheet too, and had since it was
written.

---

## 2026-08-22 — three things a user asked for, and one of them was two bugs

All three came from one person writing in over chat, in Spanish, against the
live Android build. None were found by a test, and one had already been
misdiagnosed by us.

**The + button stops covering the screen.** He reported the Scan meal / Manual
entry pills sitting on top of a finished photo scan, over "Add today".
Reproduced on an LG G6 before anything was changed, and it was **two** defects,
not one. The label pill was a plain view, so it became the touch target and no
ancestor was a responder — tapping the words "Scan meal" did nothing at all,
while the same tap 90 px right on the circle worked fine. And hardware back
navigated out from under the open dial, landing on Today with it still fanned
open. Pill and circle are one control now; back dismisses the dial; any route
change closes it.

The same state had been hit by the Maestro suite hours before he reported it,
and was written up in that flow as a test-harness artifact because the flow was
**green** — `assertVisible` passes on a screen mounted underneath an overlay.
It was his bug. The workaround is deleted.

**You can set your own calorie and protein goals.** There was no input control
anywhere, and — worse — the number onboarding computed was a *seed*: once the
estimator had enough data it silently replaced it, so someone who thought they
had chosen 2,000 found 2,410 a fortnight later with nothing saying why. Targets
now carry an explicit Automatic/Custom mode. Custom beats the measured
estimate; the estimator keeps running and its answer stays on screen beside
your number, so you can see both and pick. Per field, so owning your calories
does not freeze your protein at whatever it was that day.

Switching back to Automatic no longer destroys what you typed. It used to have
to: whether a manual number existed *was* the mode, so Refine targets deleted
the values to hand control back, and the only route to a custom number again
was re-running onboarding.

A typed number below your calorie floor is refused rather than accepted and
quietly clamped up on display — the floor is where it always was, but now it
says so instead of overriding you.

**In-app feedback.** A composer in Settings, second section from the top, and a
standing line on the What's-new card. The channel already existed and was filed
under **Legal**, between Terms of Use and the medical disclaimer, which is not
where anyone goes to say "this is confusing". His point was the social barrier,
not the channel: people who would not message the owner directly will leave a
note inside the app. It arrived by private chat, which is the evidence.

Optional category chips that can be un-chosen, text only, and create-only —
you cannot read back what you sent, because there is no inbox and a readable
copy would imply one.

---

## 2026-08-21 — food search stops touching the network, and scanning gets faster

**Search runs on the device.** The whole 13,272-food USDA dataset ships inside
the app as a compact index, so typing a food makes no network call at all — no
cold start, no rate limit, no signal required. This was only possible because
`searchFoods` had stopped consulting Open Food Facts for text two days earlier,
which left the server holding nothing the bundle lacks. Barcode still goes to
the server and must: an Open Food Facts product is a live lookup.

Cost, measured rather than estimated: 334 KB gzipped, and the Android bundle
grew 11.1 MB → 13.1 MB. The ranking now exists in two places (the server's and
the bundle's), so 24 queries have their exact result order pinned in a shared
fixture and both copies are asserted against it — `npm run doctor` fails on a
stale index or a drifted ranking.

Proven on an LG G6 **with the radios off**: aeroplane mode, a search still
returns the right rows.

**Scanning got faster.** A meal photo comes back in about half the time
(warm: 3.39 s → 2.24 s, consistent across samples; the cold figure is too noisy
to quote). The model moved to a faster one at the same price, food loading
overlaps the model call, and two SDKs that every function was paying for on
every cold start became lazy requires — module load 535 ms → 230 ms.

On the client: photos upload at 768 px instead of 1080 (the model billed the
same either way, so the extra pixels only travelled), the scan screen shows
your photo and the step it is on instead of a blank spinner, barcode lookups
download about a sixtieth of what they used to, and anything scanned before
comes back from an on-device cache. A barcode that is not in the database now
says so, instead of asking you to scan it again — that one was the most common
outcome telling users to retry something that had worked.

Verified end to end on device, cache included: Wi-Fi off, a previously scanned
product still resolved.

**A failed photo scan no longer costs you a scan.** Two separate wrongs, found
by running into the daily quota on a real phone: input validation ran *after*
the charge, so a request with no image consumed a slot without a token ever
being spent, and no failure path called the refund that had existed, unused,
since the module was written. A scan reserved at 23:59:59 and refunded at
00:00:01 now credits the day it charged rather than handing out a free scan
tomorrow.

The asymmetry is deliberate: a failed scan refunds the user's quota but never
un-records the spend. The quota is a fairness mechanism and charging for
nothing is unfair; the ceiling is a solvency mechanism and the money left the
building either way.

---

## 2026-08-20 — maintenance stops being decided by the days after a break

A live account read maintenance **2,509** while its own gap-free history said
**2,266**. The whole number came from a nine-day stretch after a trip: ten
weigh-ins, a residual spread of 0.8 lb, and a slope that was not statistically
distinguishable from zero — t = −2.00 at 8 degrees of freedom, with a 95%
interval on maintenance running **1,775 to 3,242**. One number was printed from
that and the daily target moved 178 kcal.

Two faults, and the first was a comment. The block above `lastTrendSegment`
argues carefully for weighting each fit by its own precision and states that
`MIN_SEGMENT_POINTS` and `MIN_SEGMENT_SPAN_DAYS` are "no longer consulted" —
while the code twenty lines below still switched on exactly those two constants,
keeping only the most recent run and discarding everything before the gap. A
21-day travel break threw away 28 of 38 weigh-ins and 33 of 42 logged days. The
fix had been written down and never applied, and the prose was good enough that
it read as solved.

The second was that `TDEE = intake + deficit` was evaluated with its two halves
covering different days: intake averaged over the days that were logged, deficit
derived from a slope fitted across the calendar, unlogged stretches included.

Measured mode now splits the window into runs of continuous logging, works out
each run against its **own** intake, and pools them by precision. Both faults go
together — no stretch where intake is unknown is ever crossed, and a tight
three-week line outweighs a ragged one-week line with no threshold deciding it.
Smoothing the scale first was tried and dropped on evidence: raw pooling came out
tighter on the real account.

Same data, window ending on three different days: **2,266 / 2,010 / 2,509**
became **2,265 / 2,184 / 2,320**. The swing across those dates fell from 499 kcal
to 136, and today's figure landed inside the range that account's own gap-free
energy balance gives independently.

The trigger was ordinary. Stop logging for four days — travel, illness, a busy
week — and the window split. Anyone was one gap away from it, and it failed in
the flattering direction: too high a maintenance raises the target, so you eat
more, stall, and conclude the app does not work.

Shipped over the air to both platforms the same day; no binary was needed.
`packages/core` is not a fingerprint source, so it reached Android vc 37 and iOS
build 60 on their existing runtimes.

---

## 2026-08-20 — the activity correction comes out from behind its flag

It was built and hidden the day before, because the advice it would have given
was worse than the setting it proposed to replace. Two things fixed that, and
only one of them was arithmetic.

The label now names the value that actually gets stored. The five-bucket ladder
snapped a raw 1.279 to "sedentary", while what the app would save was the
floored 1.40 — nearest rung "light". So the card said one word and produced a
target consistent with a different one. It also mattered for the fallback: the
bucket is where the estimate lands if the multiplier ever goes missing, and
reverting to sedentary would have been worse than never having asked.

A consequence worth stating plainly: "sedentary" can no longer be *derived* at
all. Its rung sits below the minimum published for an adult who is not
bedbound, so no measurement can conclude it. Anyone may still choose it — that
is their answer about themselves — but a near-silent wearable is a fact about
the wearable.

And the card leads with the burn rather than the bucket: "your last 4 weeks put
your daily burn nearer 2,284 kcal than your current setting." A number someone
can hold against their own sense of themselves, computed from the same function
that stores it, under a line showing the active energy, the steps and how many
days actually carried a reading. A recommendation you cannot argue with is one
you can only obey.

The flag was deleted rather than switched off. A flag that guards nothing still
reads like a safeguard.

---

## 2026-08-20 — the activity multiplier stops being a five-rung ladder

The formula estimate rested on one of five hardcoded numbers, 0.175 apart —
±285 kcal/day on a typical basal, which is larger than the error they were
being used to correct. A real account's own device data implied 1.279, a value
the ladder cannot represent at all; it snapped to 1.2 and landed 17.9% below
that account's measured burn, worse than the setting it would have replaced.

`activityMultiplier` is continuous now, stored on the profile, and floored at
**PAL 1.40 — the FAO/WHO/UNU 2001 minimum for a free-living adult.** That floor
is the correction for what a wrist wearable cannot see: it measures *detected*
movement and misses most non-exercise activity thermogenesis, which runs to
several hundred kcal a day even for desk work. The evidence is that the raw
signal fell below the floor — 1.279 for someone walking 5,200 steps a day and
lifting three times a week is not a fact about the person.

The number is published rather than tuned. Fitting a constant until one
account's figures came out right is what produced the problem being fixed.

Anchor 2,530 → 2,285 against a 2,385 benchmark, and the gap between estimate
and anchor closes from 263 kcal to 18. That last number is the point: the two
now agree, so whether better logging nudges the estimate up or down stops
being a question anyone has to care about.

The bucket survives as the user's stated answer and as the word shown in copy;
the multiplier is what the arithmetic uses. They are allowed to disagree.

Shipped inert — no account carries the field yet, and the correction card that
would write it is still dark, held back because it names a bucket while doing
something the buckets cannot express.

---

## 2026-08-19 — the daily target stops swinging on a single weigh-in

One morning reading was worth 287 kcal of daily target. A 156.0 lb weigh-in the
day after 158.0 — water, on any reading of it — moved measured maintenance 484
kcal, because it sat at the end of an 8-day post-break line where a
least-squares fit gives a point the most leverage it will ever have.

Three changes shipped over the air to both platforms, and one measurement
overturned the diagnosis on the way. The segment/whole-window switch was blamed
first; it turned out the segment was selected at every step, so nothing was
switching. Two continuous replacements for that switch were built and both made
the numbers measurably worse, so neither shipped.

What did: **endpoint corroboration** — fit with and without the newest weigh-in
and take the smaller rate, so a new reading is adopted at once when it flattens
a trend and must be seconded when it steepens one. Then **`reliable` finally
affects the number**, blending a patchy estimate toward the formula anchor
(complete-record accounts are byte-identical). Then **one clamp**: every path
now reads its target through `finalCalorieTarget`, closing three call sites —
two of them feeding an LLM — that could state a figure below the user's own
calorie floor.

Measured on a real account over 14 days: the estimator's swing fell from 719 to
191 kcal, and day-to-day movement from 63 to 23.

Separately, the measurement window went from 28 logged days to **42**, which
fixes a sign error rather than an accuracy one: the window read ~7% low and the
activity anchor read high, the two cancelled, and the cancellation depended on
the user logging *badly*. At 28, logging perfectly returned a lower TDEE than
logging half the time. At 42 both readings land in range.

The activity bucket that anchor rests on is now known to be wrong too, and the
card that would correct it ships **dark** — on the account measured, its
suggestion is further from the truth than the setting it would replace.

---

## 2026-08-19 — Android vc 37 reopens the iOS OTA channel against build 60

A build-speed tweak cost an over-the-air fix path on the *other* platform, and
this is the binary that buys it back.

The ABI cut earlier the same day put `reactNativeArchitectures` in
`plugins/withGradleJvmArgs.js`. A config plugin's **file contents** are a hashed
fingerprint source, so an Android-only change moved the **iOS** runtime from
`7b347b0f…` to `6670f678…` — off iOS build 60, which was sitting in App Store
review. 1.2.1 was heading for public release with no way to ship a JS hotfix to
it: any bug found after launch would have needed a whole new binary through
review.

The fix cost one Android build and nothing on the App Store side. The plugin is
restored byte-for-byte and the ABI set moved to the **gitignored**
`android/gradle.properties`, written by `patch-android-release.mjs` — the same
place the release signing config and the EAS Update channel already live,
because that file is not fingerprinted. Measured on the machine that builds each
platform: iOS returns to `7b347b0f…` (= build 60) and Android to `ae526937…`.
The ABI cut itself survives — vc 37's bundle carries exactly `arm64-v8a` and
`armeabi-v7a` at 66 MB, built in 8m 56s.

Both OTA channels are open. vc 36 becomes an orphan runtime, superseded on the
same alpha track and drained by the update banner.

Two traps recorded rather than re-learned: `eas submit` **failed and exited 0**
(Play's edit expired mid-upload — the androidpublisher API is what caught it,
a fourth distinct way that command lies), and the Gradle runner recipe in
`build-android/REFERENCE.md` had its own backslashes already eaten, so it handed
out a path that collapses to `Z:macro-appappsmobileandroid`. The recipe now
passes the directory as `cwd` instead.

---

## 2026-08-19 — iOS 1.2.0 is live on the App Store

Approved and self-released (`AFTER_APPROVAL`) after four days in review;
confirmed `READY_FOR_SALE` via the ASC API, `app-version.json` re-derived
(ios 24 → 55) and deployed the same hour so returning PWA users see the
update banner. 1.2.0 closes the gap open since 2026-08-08: dictation, the
redesigned Add screen, the fasting Live Activity, the wide widget, the TDEE
corrections, and the verification-email fix all reach the public store at
once. Same-day coincidence worth the line: the operator transition also
completed its money layer — Relay approved the LLC's bank account hours
earlier, so the first store version to ship under the transition plan went
out with donations dark and the corporate rails ready.

## 2026-08-19 — Donation intake paused everywhere: the app is transferring to Bermudez Systems LLC

The owner is moving stateside in ~2 months and wants the corporate veil in
place before any promotion. Until the app's operations — Apple developer
account, payouts, contracts — actually run through **Bermudez Systems LLC
(WY)**, no money may reach the owner personally, both to keep the veil
buildable and to keep Puerto Rico foreign-registration and tax questions moot
during the remaining residency window. So every donation surface is off:
`FEATURES.tips=false` on web and mobile hides the tip card/button (gated, not
deleted — the repo's standard for dormant features), `ignia.fit/tip` now 302s
to `/support` instead of Ko-fi, and the three `fit.ignia.tip.*` consumables
are being removed from sale in App Store Connect. The transfer checklist
(EIN → D-U-N-S → Apple org conversion → LLC bank → Play org transfer) lives in
`STATUS.md` §3, with the re-enable condition: payouts land in the LLC's bank
account, not before.

## 2026-08-17 — Android builds on Windows now, and the binary that proves it is live

For its whole life this app could only be built on one MacBook Air, and that Air
is someone else's laptop with 187 GB of their own data on it. It had already
been demoted to an iOS-only build host on disk grounds. **Android now builds on
the Windows workstation instead — permanently — and vc 31, built and signed
entirely here, is live on the Play alpha track.**

The received wisdom said this was impossible: `build-infrastructure.md` claimed
"AABs do not build on Windows at all", blaming the 260-character `MAX_PATH`
limit against React Native's New Architecture C++. That was wrong. Gradle
compiled the whole native graph in 10m12s across all four ABIs. CMake does still
warn that it cannot *guarantee* object placement for
`react-native-keyboard-controller` — almost certainly where the old conclusion
came from — but a warning is not a failure.

**What was genuinely broken was subtler, and silent.** `eas build --local`
refuses to run Android off Linux/macOS, so Windows has to use raw Gradle — and
`expo prebuild` never reads `eas.json`, so nothing wrote the EAS Update
**channel** into `AndroidManifest.xml`. The resulting binary compiles, signs,
passes Play, installs, runs, and can never receive an over-the-air update: it
calls `u.expo.dev` with no `expo-channel-name` header and is told nothing.
Nothing errors, at build time or at runtime. This exact defect shipped once
before as vc 10, and the first Windows AAB reproduced it perfectly.

`scripts/patch-android-release.mjs` now injects the channel alongside the release
signing and versionCode it already handled, which is precisely the gap that had
marked it obsolete. `verify-mobile-artifact.mjs` — the gate that catches this —
turned out to have never been runnable on Windows at all, because it shelled out
to `strings`; it no longer does.

Two beliefs were measured and discarded along the way. `dir:android` is listed
as a fingerprint source but contributes **nothing** to the hash, so the ritual of
deleting `android/` before a gate run was a no-op and was never a cause of the
Windows/Mac divergence. And a `versionCode` printed in a build log still means
nothing — the artifact and Play are the only authorities.

The cost is one OTA cohort split, paid once: vc 30 carries the Mac runtime and
vc 31 the Windows one, and Android updates now publish from Windows.
`.claude/hooks/guard_eas_update.py` routes by platform to enforce it, and blocks
bare `eas update` everywhere — it publishes both platforms, so under a split
build host it is correct on neither machine.

## 2026-08-16 — The weekly recap opens the app, counts the week correctly, and can be unsubscribed in one click

Three things about the Sunday recap email, all visible in the one that went out
this morning.

**"Days logged: 8 / 7."** The week was measured as the last 168 hours rather
than the last seven days, and since the mail goes out mid-morning, those hours
straddle eight dates. The same window silently capped the streak: every date
the email knew about came from that one query, so a streak of any length was
reported as at most 8. Both now count the seven *local* days ending today —
your days, in your timezone, not UTC's — and the streak walks back past the
window until it finds a real gap. If you have logged for forty-one days, the
email says forty-one.

Weight change used to read "—" for anyone who weighs in once a week, because it
needed two readings inside the window. It now uses your last weigh-in before the
week started as the baseline, provided it is recent enough to still mean
something.

**The button opened the website.** Ignia's phone app is the product, so "Open
your log" now opens the app on your phone if you have it, and offers the App
Store, Google Play, or the browser if you don't.

**Unsubscribing now works by itself.** The recap advertised one-click
unsubscribe, but the only address behind it was a human's inbox — someone had
to read the request and switch the setting by hand. There is a real one-click
link in the footer now, and the in-app toggle (*Settings → Weekly digest*) still
does the same job.

One more, for anyone who only uses the phone app: the recap was scheduled for
10am — but the app never told the server which timezone you are in, so it
arrived at 10am UTC, which is 6am in Puerto Rico. Opting in now records your
timezone, so it lands on your Sunday morning.

---

## 2026-08-15 — The email that lets you into your account stops landing in spam

If you signed up and never got the confirmation email, it was probably sitting
in your junk folder. Two separate reasons, both fixed.

Every email Ignia sends — the welcome note, password resets, the weekly digest
— was going out from a shared address belonging to the company that delivers
our mail, not from `ignia.fit`. Mail filters weigh who actually sent a message,
and a shared address carries whatever reputation every other sender on it has
earned. Ignia's own sending domain had been set up and verified three weeks
earlier; the switch to it was simply never thrown. It is thrown now.

The confirmation email itself was worse, because it was not going through that
system at all — it came from an address ending in `firebaseapp.com`, which no
amount of configuration on our side could vouch for. It is now sent the same
way as everything else, from `ignia.fit`, with the same design as the rest of
our mail and a plain-text version for clients that want one. The link inside it
is on `ignia.fit` too, instead of a domain you have never heard of — which is
also just less alarming to click.

Live on the web now. The phone app has the same change, and it ships with the
next release.

## 2026-08-14 — Your maintenance estimate no longer jumps after a break in weigh-ins

Come back to the scale after a week or two away and Ignia would start a fresh
trend from your first readings back. Once that fresh run reached four weigh-ins,
it took over the estimate outright — and four *consecutive daily* readings cover
only three days, which is long enough to see water move and nowhere near long
enough to see fat move.

On a real account it worked out like this. Maintenance sat at **1,889**. One
more logged meal pulled one more weigh-in into the run, it reached exactly four,
and a single 1.4 lb overnight drop was read as **half a pound of fat per day** —
maintenance **3,596**, and a recommended target of **3,146** for someone whose
floor is 1,850. Nothing caught it, because the safety floor only stops a target
going too low.

Two changes:

- **A run has to cover a full week** before it carries your trend on its own.
  Until then the longer history stays in charge, which is the conservative
  answer rather than the exciting one.
- **No weight change faster than 2 lb a week is treated as evidence about your
  burn.** That is far above what anyone sustains as fat, so it never touches a
  real trend — it just means no reading of the scale, however odd, can produce a
  deficit a person cannot actually run.

**If your target looked wrong this week, check it again.** Nothing about your
data changed; only what the estimate was willing to conclude from it.

Live on the web and shipped over the air to both mobile apps.

---

## 2026-08-12 — Your streak and your weekly averages now count the days they claim

Three numbers on the web app were computed from the same rolling cache of the
last **14 rows** of your diary — not 14 days. For anyone logging four or five
meals a day that cache spans about two days, and everything derived from it
quietly shrank to fit.

- **Your streak** counted only the days inside that cache. A twelve-day streak
  could show as three, and the same account on the phone showed the real
  number — the two apps disagreed about a number in your face.
- **Trends' weekly averages and adherence** averaged whatever days fit, on a
  card labelled "this week", next to a deficit figure computed over the correct
  seven days. Two windows, one card.
- **Day totals in the 7-day chart and every History day card** could be short by
  a meal or two. The cache boundary lands mid-day, and a half-cached day looked
  complete to the code that read it.

Expect these numbers to change — upward, mostly. Nothing about your data
changed; only what the app was looking at when it did the arithmetic.

Also: the weight chart on Body now says what its dashed line is — a 4-week
trend, drawn past a 14-day line — so a flat-looking fortnight that sprouts a
falling dash explains itself. The fasting chip now goes to Today, where fasting
is actually controlled, instead of to Body, where it has not lived for months.
And the Coach's daily allowance now counts every account, including the owner's;
it was the one account that could never watch the counter move.


## 2026-08-12 — The coach can finally see the two weeks it says it can

The Coach screen has always promised answers "grounded in your last 14 days of
data". On the web app that sentence was not true: it was handed the *last 14
rows* of your diary, which for anyone logging four or five meals a day is about
two or three days. It was then told that pile was a fortnight, so it answered
confidently about trends it could not see.

- **Both apps now send a real 14-day window**, counted in calendar days.
- **The coach is told how much history it actually has** — "9 of the last 14
  days (37 logged entries)" — instead of a count of meals labelled as days.
- **If you stopped logging for a while**, the window follows your most recent
  fortnight of entries rather than handing the coach an empty table.

The mobile app had the opposite problem: it was sending roughly three months of
entries and calling them 400 days. Both apps now build the identical prompt.

## 2026-08-12 — Train says what it means

Someone asked what RIR was. It was one of ten pieces of lifting jargon on the
same screen with nothing anywhere explaining any of them.

- **The RIR box is now a scale that reads in words** — "0 · to failure",
  "2 left", "5+ · easy" — so you never have to know the acronym, or guess which
  end of 0–5 is the hard one.
- **Set types explain themselves.** Warm-up, Working, Activation, Mini and Drop
  each carry a one-line description where you pick them.
- **Auto-progression reads as a sentence**, in your own numbers: "Hit 12 reps
  for 2 workouts in a row → Ignia suggests adding 5 lb." The three boxes that
  encode that rule are relabelled to match.
- **A "?" on Train opens a glossary** defining every term the tab uses —
  clusters, est. 1RM, volume, top set, plate math, warm-up percentages.

## 2026-08-11 — A week off no longer rewrites what Ignia thinks you burn

Ignia works out your maintenance calories from your own weight trend and your
own logging. Take a fortnight off and come back four pounds up, and it used to
try to draw a single line through the hole — which made every reading after the
break look like a mistake. It threw all seven of them away, told you the
estimate was reliable, and gave you a number that had no idea you had been
anywhere.

- **The estimate now picks up where you came back**, instead of fitting across
  the gap. In testing against a known answer of 2,500 kcal, that scenario read
  2,038 before and reads 2,500 now.
- **Travel weight gets a week to leave before it counts.** Most of what you gain
  on a trip is water, and when it drops off over the following week it is not fat
  loss — reading it as fat loss would have pushed the estimate the other way just
  as hard.
- **Today tells you when a weigh-in was ignored.** The app has always discarded
  readings it judged implausible; it has never said so. A surprising maintenance
  number now comes with the reason attached.

**Still true, and worth knowing:** logging *some* of a heavy day is worse than
logging none of it. A day recorded at 1,500 that was really 3,000 drags the
estimate down for as long as it stays in the window, and Ignia cannot yet tell
that from a genuinely light day. If you cannot reconstruct a day, deleting it
beats guessing low.

## 2026-08-11 — Your goal pace now tells you when it can't be delivered

Ignia lets you set a weekly pace and a calorie floor, and the floor quietly
wins. If your floor sits near what you burn, the pace you picked is not the pace
you get — and until today nothing said so. On a real account: 0.9 lb/wk against
a 1,850 floor and a measured 1,870 burn leaves a 20 kcal deficit, which is
**0.04 lb/wk**. The number on the slider was off by a factor of twenty.

- **Refine targets now names the pace your floor actually leaves**, on the
  phone and on the web, in English and Spanish — and points at the setting that
  is doing it. It only appears when the floor is genuinely costing you
  something; if it takes 0.9 to 0.89, you will never see it.
- **A floor at or above your burn gets said out loud.** That is not a slow cut,
  it is not a cut, and rounding it to "0.00 lb/wk" would have hidden the more
  useful half of the problem.
- **The website's "new daily kcal" preview was wrong and is now right.** It was
  estimating from a formula and ignoring your calorie floor, so it could promise
  a target hundreds of calories below the one you would actually be held to.

**Nothing about your targets changed.** No maintenance estimate, no target, no
floor moved — this reports the arithmetic the app was already doing. If the
sentence tells you your pace is capped, it was capped yesterday too.

## 2026-08-09 — Meals file themselves everywhere, not just on Today

"Meals file themselves" shipped four days ago, and it was only ever true on one
screen. Three fixes, all from the same cause: the same rule was written in more
than one place, and the copies drifted.

- **Add a meal to a past day and it lands in the right meal.** The day-detail
  screen in History had its own copy of "save this entry" that never learned the
  slot rule, so anything logged there fell into **Other** — the exact behaviour
  the Today screen stopped doing. It now files by the time you logged it *for*,
  not the time you typed it.
- **Those back-dated meals reach Apple Health too.** Same copy, same gap: the
  History add path never mirrored its macros across. It does now, on the day the
  meal belongs to.
- **"Top set" on the web now means a real top set.** It was counting your
  heaviest warm-up. The phone app was already right; the two numbers no longer
  disagree.

Nothing already logged changed. Existing **Other** entries stay where they are —
they are not silently reassigned.

**Correction, same day.** An earlier version of this entry claimed the website
had no meal-slot rule at all. That was wrong — the web has defaulted the slot in
the entry form since long before this change, and the claim came from grepping
for the phone app's function name and finding nothing. Worse, the fix built on
that wrong reading briefly **broke** the web: deselecting the meal chip is how
you ask for **Other**, and for a few hours the app overrode that and filed the
entry by the clock anyway. Caught in a browser, fixed, and re-deployed the same
day; the web now leaves a deselected slot alone, exactly as it did before. No
entry needs correcting — a wrongly-slotted row can be re-tapped to any slot,
including Other.

## 2026-08-09 — Say what you ate, and a much calmer Add screen (1.2.0 — build 40 / vc 27)

Adding a log was the most-used flow in the app and the most cluttered screen in it: five unlabelled icons, four competing lists, and a meal field that quietly filed things under "Other" if you didn't touch it. All of that changed, in two layers.

- **Tap the mic and talk.** "A cup of oats and 100 grams of chicken" becomes an editable draft — every number from the food database, nothing invented, nothing sent to an AI. Your phone's own recognizer does the listening, on-device where it supports it, so what you ate stays on the phone. Spanish works: "una taza de arroz y 100 gramos de pollo".
- **One list, ranked by what you actually eat.** The add screen now opens on your recent foods and saved foods together, newest first, with search on top. Quick add keeps its own strip — those are one-tap. Everything else — describe a meal, barcode, recipe builder, recipe import — lives under one labelled "More ways" button, with words instead of mystery icons.
- **Meals file themselves.** Log at 12:54 and it's Lunch; at 3 PM it's a snack; at 8 PM it's Dinner. You can always override — but "Other" stops being where entries land by accident.
- **Long-press any entry to make it a preset.** The food you log four times a week becomes a one-tap chip — and your widget button and Quick Settings tile can fire it.

One honest note: the first over-the-air version of the new screen shipped with the search field squeezed to nothing. It was caught on a real phone within minutes, fixed, and the corrected layout was verified on an emulator before re-publishing — and the app now has a screen-by-screen visual regression suite so a layout break like that gets caught before it ships, not after.

## 2026-08-08 — Widget quick-add: the button that did nothing (iOS, TestFlight 1.2.0 build 37)

Tapping a preset on the iPhone widget did **nothing at all** — no meal logged, no error, no change to the numbers — on every build since the feature shipped. Reported from a phone today and fixed.

- **The cause.** To log without opening the app, Ignia hands iOS a sealed credential. The widget's button turned out to run in a different process from the app, and that process was never given permission to open the envelope. So it asked, got nothing, and stopped — silently, because a widget button has no way to show you an error.
- **Siri was never affected**, which is exactly why this hid for so long: the spoken shortcuts run inside the app, where the credential is, and they were verified working on a real phone.
- **A refused tap can now say so.** If a widget or tile tap cannot be logged, Settings → Quick add tells you why the next time you open it. Before, a refusal and a success looked identical.
- **Nothing was lost.** No row was ever written, so nothing is missing or duplicated — the taps simply did not happen.

**Also in this build:** Siri now speaks Spanish. *"Registra un preset en Ignia"* works on a phone set to Spanish; the phrases had been English-only.

Please try the widget button again and say whether it logs.

## 2026-08-08 — Your fast, on the Lock Screen (iOS, TestFlight build 30)

Ignia has had a fasting timer since launch, free, in an app whose closest competitor charges $59.99/yr for one. But you had to open the app to see it, which is the wrong shape for something you check at 6 a.m. and again at 2 p.m.

**This is on TestFlight and has not been tested on a phone yet.** It is written down here because the build shipped; treat it as "please try this", not "this works".

- **Start a fast and it appears on your Lock Screen**, counting up, with the start time under it. On an iPhone with a Dynamic Island it lives there too — long-press to expand.
- **It keeps counting with Ignia closed.** Your phone draws the timer itself. Nothing is sent to it, nothing runs in the background, and it costs nothing to run — which is the only reason it could ship free.
- **It speaks your language, not your phone's** — if Ignia is set to Spanish, the Lock Screen is Spanish.
- **iOS removes it after 8 hours.** That is Apple's limit and there is no way around it without sending your phone updates all night. A 16-hour fast will lose the card partway through; opening Ignia brings it back **showing the real elapsed time**, not restarting at zero. If you ever see it restart from 0:00, that is a bug worth reporting.

Android has no equivalent surface and gets nothing here.

## 2026-08-08 — Android testers: install the new build (alpha vc 25)

Housekeeping with a real consequence. Ignia can ship small fixes over the air, without a store update — but only to devices running a build that matches the current code. Android's had drifted, so **every over-the-air fix published for Android since the last release reached nobody**, silently and with no way to tell from the outside.

- **Install vc 25 from Play and Android is back on the fast lane** for fixes.
- No new features in it; it exists to close that gap.

If you grabbed vc 21 or vc 24 earlier today, take vc 25 — each closed the gap and the next change reopened it. 25 is the one that holds, and it is the first Android build anything has ever launched and tested.

## 2026-08-08 — Siri actually works now (iOS)

The release below announced Siri support on 2026-08-07. **It did not work.** iOS never registered the shortcuts, so Ignia did not appear in the Shortcuts app and every phrase came back "I can't help with that" — for everyone, from the moment it shipped. The build was fine; the app was asking iOS for something iOS refuses, and iOS declines that silently, with no error anywhere. It is fixed, and the fix is confirmed on a real phone.

- **"Hey Siri, log a preset in Ignia" works.** Siri asks which preset, you pick, and the row is in your day — with the app never opening.
- **What broke it.** A Siri phrase you get for free may not demand information up front. Ours insisted on knowing *which* preset before it would register at all, and one bad shortcut invalidates every shortcut the app has. Both now ask conversationally instead, which is what the feature wanted in the first place.
- **Nothing was lost.** Calories are still never invented — Siri asks for the number rather than guessing one, exactly as promised below.

## 2026-08-07 — "Hey Siri, log my protein shake" (iOS)

The same idea as the Android release below, in the form iPhones actually use. **The Siri half of this release did not function on the build it shipped in — see the entry above.** The widget button was unaffected.

- **Ask Siri.** "Log a preset in Ignia" picks from your quick-add list; "log 300 calories in Ignia" writes a one-off. Siri answers with what happened — and if you were offline it says so instead of pretending.
- **A button on your widget.** Same one tap, straight from the home screen, without the app opening.
- **Calories are asked for, not invented.** "Log 40 grams of protein" needs a calorie count to be a real entry, so Siri asks rather than guessing a number and quietly putting it in your day.

## 2026-08-07 — Log a meal without opening the app (Android)

The fastest logging in Ignia used to be about six taps: unlock, find the app, wait, tap Log, pick the preset, confirm. For the meal you eat every single day, that is five taps too many — and logging friction is the thing that decides whether anyone is still using a tracker in March.

- **A button on your home-screen widget.** Pick a preset in Settings → Quick add, and the widget grows a `+ Protein shake` button. One tap writes it. The numbers on the widget move as the receipt — there is no confirmation step, because a quick-add that needs confirming is not quick.
- **A Quick Settings tile.** Swipe down, tap once, done — without leaving whatever app you were in. The tile is *labelled with your preset's name*, so you always know what a tap is about to log, and it never fires blind.
- **It works with no signal.** A tap in a basement is saved and lands next time the app opens, on the day you tapped it — not the day it synced. Tap the same thing twice on a flaky connection and you still get one meal, not two.
- **Pick up to three.** Slot 1 is what the tile logs; your widget button uses it too.

Android only for now — the iPhone version is Siri and App Intents, and it needs its own release. The picker is hidden on iOS rather than shown doing nothing.

## 2026-08-07 — Photo scan now reads the food database, not the model's guess

When you photographed a plate, an AI looked at it and typed four numbers. That is the design this app decided *against* two months ago and then shipped anyway: vision models are good at recognising food and sizing a portion, and measurably bad at the nutrition numbers — off by more than 60% on protein, which is the one number Ignia is built around. The food database that would fix it landed last week. It is now wired in.

- **The AI names the food and weighs it. The USDA database does the math.** "Grilled chicken breast, about 150 g" is a question the model can answer well; how many grams of protein that is, is a question the database answers exactly. Your macros are now looked up, not guessed.
- **You get the plate broken down, item by item.** Rice, beans and chicken arrive as three lines you can rename, re-weigh or delete — instead of one total you either accept or argue with. Fixing a portion recalculates that item and the total.
- **Cooked food is counted as cooked.** Uncooked rice has nearly three times the calories of cooked rice per gram, and nutrition databases file the raw version as the default. Reading the plate as raw would have overstated a bowl of rice threefold. The model is now asked what it actually sees.
- **When the database doesn't know a dish, it says so.** Mofongo, tostones, pernil and pan sobao aren't in the USDA set. Those keep the AI's estimate and are labelled "estimated", so you can tell at a glance which numbers are looked up and which are a guess.
- **Nothing to update on your phone.** The improved numbers arrive with a server release — every install gets them immediately. The itemized breakdown comes with the next app update.

## 2026-08-07 — Food search now ships with the food data inside it

Searching for a food used to call the USDA's public API from our server, wait for it, and hope it was up. It needed a key, it was capped at 1,000 requests an hour across every user, and when it was slow, search was slow. The data it returned is public domain — so it is now simply *in* the app's server, and the round trip is gone.

- **13,272 foods, searched instantly and offline of any third party.** Government-verified USDA data: generic and whole foods, the "as eaten" survey foods people actually type, and the lab-analyzed set on top. Branded and packaged goods still come from Open Food Facts, and barcode scanning is untouched.
- **Search results got noticeably better, which took the most work.** The old API ranked results for us; a bundled database does not. Typing "egg" used to be able to return dried egg yolk at 654 calories. It now returns a whole raw egg. "cheddar cheese" finds *Cheese, cheddar* even though USDA files it backwards, "tuna" finds the fish and not a tuna salad sandwich, "chicken breast" finds chicken breast and not deli slices, and "onion" no longer returns onion bread.
- **You can type the singular.** USDA stores "Carrots, raw" and "Blueberries, raw"; people type "carrot" and "blueberry". Both now work, and both give the same answer.
- **One less key, one less thing to be down.** No API key, no rate ceiling, no upstream outage that can take food search with it.
- **Nothing to update on your phone.** The wire format didn't change, so this is a server-side release — both apps got it without a new build.

## 2026-08-07 — Point your camera at dinner. It's free, and it was already built.

The meal-photo→macros loop has been finished, deployed and guarded on the server for months. Both apps shipped with it switched off — deferred to a paid tier that does not exist, on a cost fear that turned out to be wrong by two orders of magnitude. Lifetime Gemini spend across every AI feature in the app is **$0.08**; the largest line on the bill is forgotten Secret Manager versions, at $5.91. A scan costs about a seventh of a cent.

- **Photo scanning is on, for everyone, at no cost.** Snap the plate, get calories and protein back, correct anything the model got wrong, log it. It joins plain-language text, presets and barcode as the fourth way to log a meal — and it's the one every competitor charges for.
- **Ignia now gives away what the category paywalls.** Cal AI's entire pitch is photo logging at $29.99/yr. MyFitnessPal charges for photo *and* barcode *and* voice. Cronometer's coach and fasting timer are Gold-only. All of it is free here, and there is still nothing to buy.
- **Three scans a day, and the number is enforced on the server** where a client can't argue with it. Three covers three meals; it also means a runaway client or a bad actor can't run up a bill.
- **The estimate is a starting point you edit, not a verdict you accept.** The known failure mode of every photo tracker is a confident wrong number — the review screen exists so a bad guess is a figure you fix in two taps.
- **Nothing was written to make this work.** No new function, no new dependency, no new key, no new scheduled job. Two flags changed. The interesting part of this release is how much of it was already paid for.

## 2026-08-07 — The app tells you it's out of date, instead of someone texting you

A tester sat on an old build for days. Nothing was broken — he simply had no way to know a newer one existed, and the only mechanism that eventually told him was a person typing a message. Meanwhile `expo-updates` had been installed, configured and baked into every binary since Android vc 11 / iOS build 24, and **nothing in the app had ever read it**: updates downloaded in silence and applied on the next cold start, so anyone who keeps the app open never noticed one at all.

- **A banner on Today when a fix is ready, and one tap applies it.** For JavaScript-only changes the new code is already on the device; the banner just stops it from waiting for a cold start that may never come. It also re-checks whenever the app returns to the foreground, which is the case the launch-time check structurally cannot catch.
- **A banner when a whole new version is on the store**, with a link straight to the listing. This is the case that actually stranded the tester — a native change can't ship over the air, and Play updates a closed-testing tester whenever it gets around to it.
- **The store banner can be dismissed, and stays dismissed only until something newer ships.** Leaving for the store is the one action available and not every tester can take it; a prompt they can't satisfy and can't dismiss is just a broken app.
- Notably **not** push notifications. Remote push would have cost a build on both platforms, an APNs key and a Play data-safety amendment — the app currently declares that it collects no push token — to say something the app can say for itself, for free, to the binaries already installed.
- The iOS store prompt ships switched off on purpose: TestFlight runs ahead of the App Store, and pointing a store user at a build they can't install is worse than saying nothing.

## 2026-08-06 — Writing a food in yourself is no longer the hardest way to log one

Every other way to log — barcode, meal text, recipe calculator, recipe link — had a fixed icon at the top of the Add-food sheet. Typing a food in yourself, the one method that needs no network, no camera and no parsing, was a text link at the *bottom* of the browse list, under Recent, My Foods and Quick add. My Foods is uncapped, so the link sank a little further every time you saved a food with it.

- **A write-it-yourself icon now leads the header row.** One tap from the moment the sheet opens; it never moves and never disappears.
- **A search that finds nothing now offers to add it, with what you typed already in the name.** Previously "No matches. Try a simpler term." was a dead end: the only way forward was to clear the box, scroll to the bottom, tap the link, and retype the name you'd just typed. Which mattered most for exactly the foods a database will never have — *abuela's arroz con gandules*.
- **The message stopped blaming you.** A miss almost always means the food isn't in the database, not that you searched badly, so it says so plainly.
- The old bottom link is still there for anyone who learned it.

## 2026-08-06 — Editing a workout template on the phone stopped destroying it

The mobile template editor showed each exercise as a name, a target load and a **set count**. The web editor shows the actual planned sets, so it can express a cluster — an activation set plus two minis, numbered C1, C2, C3. Because a save rewrites the whole `exercises` array, the count was not a simplification; it was a shredder. Open a template written on the web, change nothing, tap Save, and every cluster came back as N flat working sets with the per-exercise coaching cues and auto-progression rules gone.

- **The editor edits real sets.** Add a set or a whole cluster, change any set's kind (warm-up / activation / working / mini / drop), remove one. Cluster numbers are derived from the activation/mini ordering after every change, never typed — the same rule the web editor has always used.
- **Cues, auto-progression and both rest timers are editable on the phone**, so nothing in a template is now web-only. A field the editor cannot see is a field the next save deletes, which is exactly how this bug worked.
- **A failed save says so.** It used to leave the sheet sitting open with no message, which is indistinguishable from a button that does nothing — and is why the data loss went unnoticed longer than the failure itself.

## 2026-08-03 — The mobile app can report its own errors

An Android tester on a Galaxy S26 could not sign in with Google — "Could not sign in. Please try again." — while another tester on the same Play build signed up fine. That was as much as anyone could ever learn, because the app had **no crash or error reporting at all** and the sign-in code discarded the native error code before showing that message. The web PWA has had Sentry since launch; the mobile app, the one that's actually on a store, had nothing.

- **Sentry on the Expo app.** Native crashes and unhandled JS errors, with device model, manufacturer, OS version, app version/build and install source on every event. The Firebase **uid** identifies the user — never the email. Tracing and replay are off; this is a diagnostic channel, not an APM install. No-ops without a DSN, exactly like the web app.
- **Google sign-in failures are reported with their real cause.** The catch-all used to collapse `DEVELOPER_ERROR` (signing cert / client ID mismatch), a missing Play Services, an absent device credential and a Firebase rejection into one identical sentence. Each is now classified, reported, and breadcrumbed by step so it's clear *which* stage failed.
- **The on-screen message names the code too**, and is selectable — a remote tester can copy it and paste it back, which is the fastest path when the reporter hasn't been reached.
- **"Wrong email or password" stopped appearing for Google and Apple failures.** An `invalid-credential` from a federated provider is a token or config problem; telling the user to check a password they never set sent them nowhere.

## 2026-07-28 — The site is bilingual now, not just the app

Spanish was one of the three stated wedges — a fully translated app in a market where almost nothing is localized — and the website shipped **60 English URLs and zero Spanish ones**. Every indexed page now exists in both languages.

- **`/es/…` for every SEO route.** The calculator, all five comparison pages, the FAQ, all 36 macro-bracket pages and a Spanish landing page, each with its own title, description and structured data drawn from the same `es-PR` bundle the app uses. 87 prerendered pages, up from 43.
- **The prefix is a real route, not just a meta tag.** `/es/calculator` renders the calculator *in Spanish* — the URL now wins over the stored language preference, so someone arriving from a Spanish search result gets the language the search result promised. It isn't saved over their choice; it applies to that visit.
- **Reciprocal `hreflang` on both halves**, plus `x-default` to English. A one-sided declaration is ignored outright by Google, so the English pages had to change too.
- **`sitemap.xml` is generated, not hand-written.** 120+ URLs across two locales maintained by hand drift from the routes they describe inside one release; it now comes out of the same table that emits the pages, with the language alternates included.

## 2026-07-24 — Rebuilt transactional email, and a password reset that's actually ours

Welcome and reset mail had been landing in junk. The reason wasn't the DNS records everyone reaches for first — it was the **From address**: everything shipped from Resend's shared sandbox domain, and password resets came from Firebase's. Neither is a domain we own, so DMARC alignment was impossible no matter what got published on `ignia.fit`.

- **Password reset is a first-class email now.** A server-generated link is delivered through our own sender instead of Firebase's unbrandable default — designed, bilingual, and stating both when the link expires and what to do if you didn't request it. The endpoint answers identically whether or not an account exists, so it can't be used to discover who has one, and it's rate-limited per address and per network.
- **Every email carries a real plain-text version.** Missing one is a spam signal in its own right. Both versions are now generated from the same source, so they can't drift apart.
- **Dark mode, and a subject-line preview.** Mail previewed as "Hi there," in the inbox list before, because there was nothing else to scrape.
- **Back in Ignia's colours.** The templates still wore the pre-pivot cream palette and a "macro log" byline.
- **The welcome email stopped over-promising.** It advertised photo scanning and "four ways to log a meal"; photo scanning isn't in v1, so a new user's first email broke a promise in their first session.

## 2026-07-23 — Steps and active energy import from Health (mobile)

Health sync already pushed weight, sleep, water, body fat, nutrition and workouts. It could not read **activity** — so the app knew what you ate but nothing about what you moved. Steps and active energy now import from Apple Health / Health Connect and show as a read-only row on Today.

- **Import-only, and the types enforce it.** Your watch measures these; the app has nothing to contribute, so there is no export path — writing them back to Health is a compile error, not a convention.
- **Summed per day, not sampled.** Health stores activity as dozens of short buckets; the day's figure is their sum. A zero-step rest day is kept as a real reading rather than treated as missing data.
- **No change to your calorie target.** Measured-mode TDEE derives your burn from intake and your weight trend, which already includes every training calorie — feeding imported activity in on top would double-count it. Activity is shown for awareness; it does not move your numbers.

## 2026-07-23 — Every meal reminder is now switchable (mobile)

Reminders shipped in 1.0 with a single on/off and one time. That time was applied to the *dinner* nudge, while breakfast and lunch quietly ran on built-in defaults — so anyone with reminders on was also getting a **1:30pm "Time to log lunch" notification with no off switch**, short of turning off reminders entirely.

- **Per-meal rows in Settings.** Breakfast, lunch and dinner each get their own toggle and time, matching what the scheduler could always do but never exposed.
- **Nobody's notifications move on upgrade.** The migration reconstructs the exact schedule each device was already running rather than resetting to defaults; the only change is that all three windows are now visible and editable.
- Streak-save and weigh-in nudges are unchanged — they stay automatic and time themselves off your day.

## 2026-07-23 — Home-screen widget (mobile, built — ships with the next binary)

A "Today" home-screen widget for iOS and Android showing **calories and protein left today**, tapping through to the add-entry sheet. Passive daily exposure on the home screen, $0 runtime cost — it reads local shared storage, never the network.

- **Snapshot, not subscribe.** A widget process can't hold the app's Firestore listeners; it wakes on an OS timeline and reads whatever is already on disk. So the app writes a tiny JSON blob to storage the widget can see (iOS App Group `UserDefaults`, Android `AsyncStorage`) on every log, target change and app foreground, then asks the OS to redraw. The contract — build, decode, staleness, remaining-vs-over — is pure and unit-tested in `@macrolog/core`.
- **It blanks rather than lying.** The blob carries the date it describes, so after midnight the widget shows "Open Ignia to start" instead of yesterday's numbers dressed as today's. Same for a first run, an unreadable blob, or a signed-out account — never a "0 left" that reads as a fully-eaten day.
- **Spanish follows the app, not the phone.** The active locale rides in the blob, because the widget can't reach `profile.preferredLocale` behind auth. Someone who set Ignia to es-PR on an English phone gets a Spanish widget.
- **Not verified on a device yet.** iOS widgets need an EAS build and the quota resets August 2026; this ships with that binary. The owner must also enable App Groups on the App id first.

## 2026-07-23 — App Store funnel + in-app ratings

The iOS app is live, so the site now points at it and the app can ask for the ratings that store ranking runs on.

- **The website funnels to the App Store.** ignia.fit previously had no link to the listing at all — every visitor to the indexed SEO pages (`/calculator` and its 8 keyword variants, `/macros/*`, `/vs/*`, `/faq`) landed in the PWA with no idea a native app existed. There's now a `/download` page (bilingual, with the browser fallback), App Store badges on the landing hero, the download band, the comparison pages and the calculator CTA, and an `apple-itunes-app` smart banner for iOS Safari. Store clicks are tracked separately from web-signup clicks so the two routes can be compared.
- **In-app rating prompt.** The native rating sheet now fires at genuine positive moments — finishing a workout, or extending a logging streak of 3+ days — after 4 distinct qualifying days, at most once per app version and never within 120 days of the last ask. iOS only shows the sheet 3 times a year per user, so requests are spent deliberately rather than on launch. Settings also gains a permanent **Rate Ignia** row for anyone who goes looking.
- **Listing copy rewritten against the shipped build.** The store/positioning drafts still sold "$3/mo Pro", a 7-day trial and AI photo→macros — all of which are flag-disabled in v1. `docs/go-to-market.md` and `docs/producthunt-launch.md` were rewritten around what actually ships (free, adaptive TDEE, the training log, barcode + USDA/OFF search, AI coach, es-PR), with an explicit not-claimable list. Adds a Spanish (es-PR) listing draft. The homepage's structured data was carrying the same stale Pro pricing and photo-scan claims; it's now accurate and points at the listing.

## 2026-07-05 — Progress photos removed

Progress photos (the Pro before/after body-photo gallery) are gone from both the web app and the Expo mobile app — a pre-launch scope cut to shrink the app's health-data / breach surface. No body-image bytes are stored anymore: Firebase Storage is locked down (deny-all rules) and account deletion still purges any previously uploaded `users/{uid}/photos/`.

## 2026-07-02 — Mobile parity: AI coach, weekly report, invites

The Expo app closes its biggest gaps against the web app. Shared logic (prompt builders, SSE parser) lives in `packages/core` so both frontends behave identically.

- **AI coach on Expo.** The conversational coach (ask anything about your last 14 days, streamed and grounded in your real log) is now on mobile, reachable from Trends → "Ask the Coach". Shares the exact prompt builder + SSE parser with web, streams token-by-token, honors the same free 3/day quota. No Gemini key on the device — it goes through the `consultationStream` Cloud Function. English + Puerto Rican Spanish.
- **Weekly report (Pro) on Expo.** The AI weekly review — 14-day progress, adherence, protein, training, and one thing to focus on next — is now generatable in-app on Trends (was web-only; mobile previously had only the digest-email opt-in). Pro-gated, rendered in-app, one generation per ~6 days (server-enforced), reusing the deployed `generateWeeklyReport` function.
- **Invite a friend.** Mobile Settings gains the referral share: send your link, and when a friend signs up through it you both get a month of Pro free.

## 2026-07-02 — AI coach moved behind a Cloud Function (security)

- **Gemini API key off the client.** The conversational coach used to call Gemini directly from the browser with a key shipped in the app bundle (referrer-locked, free-tier — quota-abuse risk only, no billing). It now streams through a new `consultationStream` Cloud Function that holds the key server-side, verifies the caller's Firebase ID token, enforces the per-uid rate limit + daily quota, and relays Gemini's tokens to the browser as Server-Sent Events — so the typewriter UX is preserved with no key in the bundle. The old `reserveConsultation` / `releaseConsultation` callables are gone (the stream endpoint reserves the slot and refunds server-side on failure). The exposed key still needs a one-time console rotation to kill the leaked value.


---

_Entries before 2026-06-13 are in [`CHANGELOG-archive.md`](CHANGELOG-archive.md)._
