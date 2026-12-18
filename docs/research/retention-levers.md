# Retention: what the numbers say and what to try (2026-12-17)

> **VERDICT.** Getting people to log is no longer the main leak; the problem
> is now the second day and the second week. Since the 2026-11-19 activation
> batch, half of sign-ups log (42 of 83) and the median first log is 5 min (it
> was 34). What drops is everything after day 1: of 31 activated users, 61% log
> again after day 1, 22% after day 7 and 9% after day 30. The likeliest
> reasons, in order:
> **(1)** "activated" (3 logs) can happen in one sitting, so it counts
> people who never came back the next day;
> **(2)** Ignia's main promise, maintenance measured from your own logs, needs
> 14 complete days, so it arrives after most people have left;
> **(3)** nothing brings people back the next day: 5 of 31 activated users have
> reminders on, and the ask comes before they have logged anything;
> **(4)** each log takes about 41 s, and nobody new uses the repeat or quick
> paths.
> **What to do:** measure properly first (cheap), then ask about reminders after
> the first log, bring back yesterday's meals with one tap, add a calm "welcome
> back" path plus Monday and 1st-of-the-month emails, and make the 14-day
> measurement the visible reason to keep going. **Do all of it before
> January**, the busiest month of the year for fitness apps.
> At 31 activated users no number here is statistically readable. **Talking to
> the 20 who stopped is worth more than any dashboard.**

## 1. What `config/retention` says (read 2026-12-17 09:18Z)

| | 2026-09-16 (STATUS.md) | **2026-12-17** |
|---|---|---|
| Sign-ups in 120 days | 43 | **83** (+4 synthetic excluded) |
| Ever logged | 33% | **51%** (42) |
| Activated (3+ logs) | 14 (33%) | **31 (37%)** |
| Time to first log, median | 34 m 43 s | **5 m 15 s** (49% under 5 min; p75 3.6 h) |
| Reminders on | 0 of 43 | **10 of 83; 5 of 31 activated (16%)** |
| Logs per activated user per day | 0.34 | **0.16** |
| Seconds per log (mean, capped) | 56.2 | **41.2** |

Activated users, retained at checkpoint (the dashboard's 61 / 22 / 9):

| Main logging method | Users | D1 | D7 | D30 |
|---|---|---|---|---|
| search | 26 | 16/26 | 5/23 | 1/18 |
| photo | 4 | 2/4 | 1/4 | 1/4 |
| barcode | 1 | 1/1 | — | — |
| repeat, quick, voice | 0 | — | — | — |

**How to read these, from `functions/src/retention.ts`:**

- **"Retained at day N" = last log at least N days after sign-up.** That is
  *unbounded* (rolling) retention, which is more generous than the classic
  "used the app on day N" that the published benchmarks use. So 22% at D7 is
  not comparable to a benchmark "D7 = 10%". Classic D7 here would be lower.
- **Activated = 3 logs ever.** Breakfast, lunch and a snack on day one
  qualify. 39% of activated users have no log 24 h after sign-up: they were
  never activated in any sense that predicts a habit.
- **The denominator is tiny.** 31 activated users across 17 weekly cohorts;
  `insufficientSample: true` (threshold 100). At ~4 activated users a week,
  100 is about 6 months away. A swing of one person moves a cohort cell by 25
  to 100 points.

**Benchmarks (all installs, classic definition), for orientation only.**
Health and fitness apps keep roughly 20 to 27% on day 1, 7 to 10% on day 7
and 3 to 8% on day 30. The sources disagree and several re-cite the same
data ([UXCam](https://uxcam.com/blog/mobile-app-retention-benchmarks/),
[Adjust](https://www.adjust.com/blog/what-makes-a-good-retention-rate/),
[Business of Apps](https://www.businessofapps.com/?p=98298),
[Braze](https://www.braze.com/resources/articles/mobile-app-retention)).
Fitness also has the largest seasonal swing of any category: a January spike
and a fall decline.

## 2. What the research says

**Logging always decays, and early engagement predicts who stays.**
- Every calorie-counting study in a 2013–2024 scoping review saw adherence
  decline, some to near zero. In one MyFitnessPal study, logging fell from 5.4
  days a week in weeks 1–4 to 1.4 in weeks 5–12
  ([JMIR 2026 scoping review](https://mhealth.jmir.org/2026/1/e64139)).
- In the 2SMART trial, fewer than half the participants were still tracking
  after week 10. The best adherence marker was **days with at least 2 eating
  occasions logged**, not total logs
  ([Turner-McGrievy 2019](https://pubmed.ncbi.nlm.nih.gov/31155473/)).
- Tailored feedback slowed the decline in the 12-month SMARTER trial (in the
  same review).

**Effort per log is the reason people give for quitting.**
- Lapsed users across MyFitnessPal, FatSecret and CalorieCount said logging
  took too long. Some ate the same thing every day *to make logging easier*
  ([Cordeiro et al., CHI 2015](https://www.washington.edu/news/?p=36478)).
- In a 4-day MyFitnessPal study, 80% called it easy to use but only 20% would
  keep using it: food matching, portions and time
  ([PMC4755274](https://pmc.ncbi.nlm.nih.gov/articles/PMC4755274)).
- A simplified calorie option kept adherence at a median of 97% of days,
  against 49% for detailed counting (JMIR review above).

**Habits form slowly, and a missed day does not break them.**
- Average time to automaticity is 66 days, ranging from 18 to 254.
  Gains come early, then plateau.
  **Missing one day did not affect habit formation, but very inconsistent
  people formed none**
  ([Lally 2010, UCL](https://www.ucl.ac.uk/news/2009/aug/how-long-does-it-take-form-habit)).
  A habit forms around a stable cue, and a meal is one.
- MacroFactor's "adherence-neutral" design: no shame visuals, no "make up for
  yesterday". Partial logging is the one thing its algorithm cannot absorb,
  so it flags suspected partial days at check-in instead
  ([MacroFactor help](https://help.macrofactorapp.com/en/articles/29-how-do-macrofactor-s-coaching-algorithms-deal-with-partially-logged-days)).
  Ignia already follows this ("Day fully logged?").

**Fresh starts.** People take up goals more at temporal landmarks: Mondays,
the 1st of the month, New Year, birthdays
([Dai, Milkman & Riis 2014](https://faculty.wharton.upenn.edu/wp-content/uploads/2014/06/Dai_Fresh_Start_2014_Mgmt_Sci.pdf)).
Inviting a lapsed user back on a landmark ("new week") is an untested but
cheap use of this. A landmark can also *lower* motivation (Dai & Li 2018).

**Notifications help in the short term, not as a cure.**
- In a micro-randomised trial, a tailored push raised engagement in the next
  24 h ([JMIR mHealth 2018](https://mhealth.jmir.org/2018/11/e10123/)).
- In a 350-user trial of the Drink Less app, pushes raised same-day opens but
  **did not change time to disengagement**
  ([PMC10337295](https://pmc.ncbi.nlm.nih.gov/articles/PMC10337295)).
- So reminders can carry someone across the first week; they do not create the
  reason to stay.
- Opt-in: health and fitness averages 33.5% on iOS and 43.2% on Android
  ([OneSignal 2024](https://onesignal.com/mobile-app-benchmarks-2024)).
  The iOS system prompt can be shown only once, so asking *after* a moment of
  value with a soft screen of your own beats asking in onboarding
  ([OneSignal docs](https://documentation.onesignal.com/docs/en/prompt-for-push-permissions)).
  Ignia's 16% among activated users is half the category average.

**Streaks work, and flexible ones work better.** These are company reports,
not independent studies. Duolingo saw +14% D7 retention from letting a streak
survive a weekend, and found separating the streak from the daily goal worth
+3.3% D14 ([Duolingo](https://blog.duolingo.com/improving-the-streak)).
Ignia rejected forward-pressure streaks on purpose (`UX_AUDIT.md` S13). The
compatible reading is that **forgiveness of a missed day is what moved the
number**, which fits Lally and the adherence-neutral design.

**Widgets.** Gratitude (Android) reports +25% retention among widget users,
with about 10% of daily users adding one after an in-app prompt
([Android Developers, 2026-05](https://android-developers.googleblog.com/2026/05/how-gratitude-widgets-boosted-user-retention-25-percent.html)).
That is self-selected, not causal, but cheap: Ignia has widgets on both
platforms and never asks anyone to add one.

**First week → three months.** Amplitude's guidance: 7-day activation is the
strongest predictor of 3-month retention. Find the early behaviour that
separates stayers from leavers with your own cohorts, and don't assume a flow
causes what its completers do
([Amplitude](https://amplitude.com/blog/7-percent-retention-rule)).

## 3. What to do, in order

Cost is in Ignia's own terms: OTA = JS only, free and instant;
binary = a store build; server = a Cloud Functions deploy through the hourly
dispatcher, with no new scheduled job.

| # | Lever | Why (evidence) | Cost |
|---|---|---|---|
| 1 | **Measure it right.** Add classic D1/D7/D30 (a log *on* day N ±1) beside the unbounded one; a "days logged in the first 7" histogram; and a second activation definition, **logs on 2+ distinct days in the first 3** (or 2+ meals on 2 days, after Turner-McGrievy). Re-read weekly, not daily. | Today's activation counts single-sitting tourists, and the checkpoint is generous. | server, `retention.ts` (aggregations already read) |
| 2 | **Ask the people who left.** A one-question email to everyone activated in the last 120 days with no log in 7+ days: "What made you stop?" with 4 options and free text. Plus 3–5 short calls. | n=31 cannot be A/B tested; at this size the qualitative answer *is* the data. | email via existing Resend; owner's time |
| 3 | **Reminder ask after the first log** (STATUS lever 10, still open). A soft screen when the first meal lands: "Remind you at lunch tomorrow?", defaulting to the meal times they just logged, then the system prompt. Only "Not now" if declined; never the iOS prompt cold. | Opt-in is 16% vs a 33–43% category average; the next-day return is where 39% are lost; pushes help short-term (MRT). | OTA (local notifications are already in the binary) |
| 4 | **Yesterday's meals, one tap.** On Today, an empty breakfast slot offers "Same as yesterday: Casein Bowl, 315 kcal" (also lunch and dinner). History's "Log again…" exists but only on a past day's own screen. | Effort is the stated reason for quitting; people repeat meals to cut effort (CHI 2015); 0 new users use repeat or quick logging. | OTA |
| 5 | **A calm "welcome back".** After 3+ days with no logs, open Today with "Welcome back. Start with today". No backfill request, no gap shown as a failure, nothing about what was missed. The measured estimate already skips incomplete days. | One missed day doesn't matter (Lally); the "I already blew it" spiral is the dropout path; adherence-neutral design. | OTA |
| 6 | **Fresh-start emails to lapsed users.** One email at most, on a Monday or the 1st (and **Jan 1**), to activated users idle 7–30 days: "New week. Log one meal today and your measured maintenance keeps building: N of 14 days done." Then never again unless they come back. | Fresh-start effect; this needs no notification permission; the email and hourly paths already exist (`late-welcome.ts`, weekly digest). | server (folds into `hourlyTasks`) |
| 7 | **Make the 14-day measurement the reason to return.** "Log food on N more days…" already exists on Today. Show it from day 1 as progress ("Day 3 of 14: Ignia is learning what you burn"), with something partial at day 7 (the trend so far, or how close the formula is to their logs). | The core value lands at day 14, after the D7 cliff; early feedback slows decay (SMARTER). | OTA; the day-7 partial readout needs a core decision (ADR-0024 seam: steps never reach the measured number) |
| 8 | **Ask once to add the widget**, on day 2–3, after a log, with a picture of it. | Gratitude +25% among widget users (self-selected); the widgets are built and unadvertised. | OTA |
| 9 | **A forgiving week view** (owner call). "4 of 7 days logged this week" as a retrospective record that resets weekly and cannot be lost by one miss. Never a count-up streak. | Duolingo's gains came from forgiving misses; this stays inside the S13 rule (retrospective, earned, no countdown) only if worded as a record. | OTA |

**Not recommended:** a punishing streak, social features or leaderboards, a
paywall or AI coach as a retention play, and any new scheduled job. All of
these were decided against in `STATUS.md` §4 and `UX_AUDIT.md` S13, and
nothing here is new information against them. Guest mode (N5) stays deferred:
the first log now takes 5 minutes and half of sign-ups log, so the front door
is not the leak.

## 4. The January window

Fitness apps get their largest wave of new installs in the first weeks of
January, which is also the biggest fresh-start landmark of the year. Levers 3
to 6 are OTA or a small functions deploy. Shipped by about 2026-12-28, the
January cohort is the first one big enough to read, and it would arrive into
the fixed product rather than the current one. Lever 1 must land first, or
that cohort will be measured with the old activation definition.

## 5. How to tell if it worked

- Re-read `config/retention` **weekly**. Compare cohorts that signed up before
  and after each ship, and treat anything under 20 activated users per side as
  a direction, not a result.
- Watch the D1 checkpoint first: 61% of activated users today. Levers 3–5 aim
  at it.
- Watch the share of activated users on 2+ days in their first 3. This is the
  new activation definition, and the earliest signal there is.
- Reminder opt-in among activated users, against the 33% category figure.
