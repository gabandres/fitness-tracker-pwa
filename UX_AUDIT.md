# Ignia — UX Audit

> Updated: 2026-11-19 — cut from 1,075 lines to the open backlog on this date. Shipped items, score narratives and correction stacks were deleted; outcomes are in `CHANGELOG.md`, reasoning in `docs/adr/`, the full text in `git log -- UX_AUDIT.md`.

The **open UX backlog** for Ignia, and nothing else. §S13 is the launch-readiness checklist. Past audit sections survive as two-line stubs so references elsewhere in the repo (`§S16`…`§S23`, `F0`–`F7`, `N5`) still resolve. **Status legend:** `[ ]` open · `[~]` in progress · `[-]` decided against. When an item ships, delete it here and record the outcome in `CHANGELOG.md`.

---

## 2. Strengths to preserve

- Log-first layout — capture before analytics.
- Many paths to the same form (preset, barcode, photo, webhook).
- Adherence-neutral colors (no red/green shaming).
- Signals everywhere; views never stale after mutations.
- SwUpdate banner + 5-min poll keeps users on latest.

Don't regress these while fixing below.

---

## 🎯 S12 — Market-informed strategic direction (2026-04-17)

Positioning: **"The calm, private macro log with an AI coach that actually reads your data."** — calm (vs shame-based MFP), private (trust moat), log (editorial, not gamified), coach that reads your data (photo-AI *and* adaptive TDEE; no competitor does both). Weeks 1–3 of the backlog shipped.

#### Week 4 — market signals
- [ ] Play Store TWA wrap for discovery. *(Likely moot: it wraps the PWA, which ADR-0036 retired, and the native Android app is on Play. Owner to confirm and delete.)*
- [ ] One creator collab for "calm macro log" TikTok angle.

Market research sources:
- [Best Macro Tracking Apps Compared 2026](https://www.macronutrientcalculator.org/blog/macro-tracking-apps/)
- [MyFitnessPal Premium Cost 2026](https://healthfitpublishing.com/myfitnesspal-premium-cost-is-macro-tracking-worth-it-in-2026/)
- [MacroFactor Review 2026 — Outlift](https://outlift.com/macrofactor-review/)
- [How top subscription apps approach paywalls — RevenueCat](https://www.revenuecat.com/blog/growth/how-top-apps-approach-paywalls/)
- [Paywall tactics for health apps — Adapty](https://adapty.io/blog/paywall-newsletter-22/)
- [App Retention Benchmarks 2026](https://enable3.io/blog/app-retention-benchmarks-2025)
- [Two Teens Built Cal AI — Slashdot](https://slashdot.org/story/25/04/04/2338220/two-teenagers-built-cal-ai-a-photo-calorie-app-with-over-a-million-users)

---

## 🚀 S13 — Public-launch readiness (2026-04-18)

The launch-readiness checklist: what stands between "deployed" and "safe to share with strangers". Every hard blocker and all but one soft/advised item shipped (Stripe items are history: the extension was removed 2026-08-31). The app is live on both stores; what gates wider promotion now lives in `STATUS.md`. Since ADR-0036 the launch surface is the two store apps plus the `ignia.fit` shell and `/admin`.

### 💪 Strongly advised
- [ ] **Support inbox + SLA.** Provision a real support address and state a 30-day response SLA in the privacy policy. Not `support@macrolog.app` (pre-pivot domain, does not exist); the org address is `gabriel@bermudezsystems.com` (Microsoft 365).

### 🔧 Engineering cleanup
- [ ] **Staging environment on a separate Firebase project.** Deploys go straight to prod; the dev app also talks to prod Firestore.
- [ ] **Function-handler unit tests** for `sendDayThreeCoachPush`, `publishUserCount`, `generateWeeklyReport`, `analyzePhoto`, `exportUserData`, `deleteAccount` (needs `firebase-functions-test` + admin-SDK mocking).

### Decided against (deliberately not shipping)
- [-] **Shame-based gamification** (streak-break punishment, red/green progress). Narrowed 2026-08-29: a *retrospective record* is allowed (**Milestones**, never "achievements"/*Logros*/*Conquistas*; earned only, never the locked remainder, no countdown, cannot be revoked); *forward pressure* is rejected. Enforced by `packages/core/src/milestones.test.ts` and `apps/mobile/src/__tests__/milestones-copy.test.ts` — those tests are the decision.
- [-] **Third pricing tier** ($7.99/mo "Pro+") — revisit at 1,000+ active users.
- [-] **Forced account creation before first log** — Guest Mode (N5) is the fix if Day-1 retention data warrants it.
- [-] **ToS legal review** — closed 2026-09-17: its trigger was auto-renewal language, and no subscription exists (any paid tier goes through Apple/Google IAP). Re-open with a paid tier.

---

## 🧭 S15 — Competitive roadmap backlog (2026-08-07)

From `docs/research/competitive-feature-scan.md`. Shipped and not to be re-scoped: Health sync, widgets (N4, N4b), Watch, Siri/Quick Settings tile (N1), bundled USDA DB (N2), photo-scan grounding (N2b), fasting Live Activity (N3), recipe import, adaptive TDEE, nudges, streak + freeze, barcode, voice, AI coach, chain-restaurant data (N6).

- [ ] **N5 · Guest mode / log-before-signup.** Forced signup before the first log is the standard freemium leak; "no account needed" carries the privacy pitch. Revisit against real D1 retention data (`STATUS.md` lever 6).
- [-] **N6 remainder · Starbucks/Chipotle-style build-your-own drinks** need a licensed menu source; never invent macros (fabricated health data is worse than no result). *(The 2026-08-12 entry said Starbucks had 0 rows and Chipotle 3; `CHANGELOG.md` 2026-08-24 later added 25k items from 91 chains incl. Chipotle.)*
- [-] **N7 · Full micronutrient panel (80+).** Deferred: off the kcal+protein focus; Cronometer owns the niche.
- [-] **N8 · Social challenges / community.** Not planned: needs a server + moderation (cost discipline) and gamified competition contradicts "calm".

### From a real user — Abdiel Medina, 2026-08-21

Reported in Spanish over chat against the live Android build: the speed dial stayed open over the scan result; *"no se le puede añadir un custom mode que la persona misma pueda poner la cantidad que quiere?"* (custom calorie goal); and *"una parte de feedback in-app para que por shy te escriban sugerencias"* (the social barrier, not the channel). All three resolved — `CHANGELOG.md` 2026-08-22. Nothing open.
- [-] Custom-target input floor of 1,200 — decided against: `dailyTargets` clamps at `calorieFloor` (1,500 default), so a lower input would be stored and silently overridden.

### From a real user — "not intuitive for women", relayed 2026-08-22

She said she needs **a tutorial or walkthrough** of the app; the owner's framing: men tend to start tapping and figure it out. GenderMag (Burnett et al.) finds learning style — **tinkering vs. process-oriented** — clusters by gender statistically, not individually, so the fix is an orientation path anyone can take, **never a gender-branched UI**. Durable rules: a guided path with an order and an end; show the whole map first; say what is reversible; replayable and skippable.

Findings **F0–F7** (F0 tutorial/tour, F1 sex-blind calorie seed, F2 Mifflin inputs at onboarding, F3 kilograms, F4 "Search foods" naming, F5 + button over the empty-state CTA, F6 glossaries on Today/Trends, F7 signed pace for "gain") all shipped 2026-08-22 — `CHANGELOG.md` 2026-08-22. Still open: whether *she* finds it intuitive now — no follow-up from her is recorded.

---

## 🎨 S16 — Full-app design audit (2026-08-31)
96 device screenshots + code audits; verdict "foundation strong, drift". 3 fixes + all twelve S16-1…S16-12 judgment calls shipped 2026-08-31 (`fcdcea07`, `534b55c2`; Android OTA 96 / iOS OTA 60) — not in `CHANGELOG.md`, see the list at the bottom.

## 🏋️ S17 — Train module UX overhaul (2026-09-16)
S17-1…S17-7 shipped, OTA'd 2026-09-17 — see ADR-0041 and `CHANGELOG.md` 2026-09-16.
- [-] **S17-8 · Continuous scroll instead of the accordion** — owner 2026-10-07: keep the accordion (load-bearing for nine exercises at 360dp). Revisit only if the complaint survives.
- [ ] **S17-9 · A real program entity with ordered days.** Needs a new entity, editor and migration; `nextTemplateUp` covers rotation statelessly, and a program would replace that one function. Not urgent.

## 📏 S18 — Scored UX audit against 2026 standards (2026-09-28)
Rubric: Usability 25 · A11y 20 · Platform 15 · Visual 15 · Perf 10 · Copy 10 · Delight 5 (reused by S19–S23). Scored **69/100**; all eighteen S18 items shipped — `CHANGELOG.md` 2026-09-28. Preserve: `lib/motion.tsx` accessible motion, offline-first adds with honest dedupe, self-explaining validation, teaching empty states, PREVIOUS column.

## 📏 S19 — Today + add-meal re-scored to 9+ (2026-10-04)
Baseline 74.5 / 68.6 → shipped **91.1 / 90.3** (`4773b4b1`) — `CHANGELOG.md` 2026-10-04.
- [ ] **Device QA never run:** in-app camera (`onCameraReady` + 2 s fallback), per-field iOS KeyboardBar, a confirm presented from inside an open sheet, `sendAccessibilityEvent` focus moves, in-panel toast elevation on Android.

## 📏 S20 — all five tabs re-scored for 1.2.5 (2026-10-05)
Round 3: Today 89.8 · Add-meal 90.4 · Train 85.3 · Trends 83.8 · Body 82.8 (round-3 fixes not re-scored) — `CHANGELOG.md` 2026-10-05.
- [ ] **Android 16 large screens ignore the portrait lock, with no width cap on Today** (from the Impeccable native audit; its other open item, ⋯ menu subtitles, shipped in vc 48).
- When running the Impeccable audit, hand it the recorded decisions — raised +, brand fonts, predictive back off, no iPad, no Material You — or ~9 come back as defects.

## 📏 S21 — whole-app audit, six reviewers incl. the first on-device pass (2026-10-06)
Weighted code score **83.5**, ~**81** after blending the simulator pass; fixes shipped OTA — `CHANGELOG.md` 2026-10-06. Lesson: code-only re-scores ran 3–6 points hot against rendered screens.
- [ ] **Real VoiceOver / TalkBack pass** (placeholder hints in Train, focus moves) — same work as S23-9.

## 🤖 S22 — the first Android pass on the S21 work (2026-10-06)
Emulator pass found Android does not resize for the keyboard under `<KeyboardProvider>`; fixed in vc 48 + OTAs, remainder closed 2026-10-07 incl. a OnePlus 8T hardware pass — `CHANGELOG.md` 2026-10-06 / 2026-10-07. *(S21's open list still said "a hardware pass is still owed"; S22's 2026-10-07 close supersedes it.)*

## 🏋️ S23 — Train tab scored against 2026 standards, two passes (2026-10-12): 72.3 → 81.6 → 83.9
Rubric `docs/research/train-ux-standards-2026.md`, scored from rendered captures — `CHANGELOG.md` 2026-10-12 (both entries). JS alone reaches ~87–88; 9.5+ needs the items below plus a native build and a device a11y pass. Evidence lived in `apps/mobile/.maestro/capture/train-ux/` on `ignia-mac` (not in git; that Mac was sold 2026-11-13).

### Open — JS
- [ ] **S23-2** Android keeps the branded confirm over native sheets; a device check decides whether it moves to the system dialog too.
- [ ] **S23-3** AX5: "Sets | Clust…" label; "TOP WEIGH/T"; home hero pills overflow; one-line rest bar over a card. Re-capture the post-capture fixes (Finish tiles, exercise-detail Delete row, card title cap).
- [ ] **S23-5** Myo-rep rows still read 1a/1b/1c; "REPEAT — couldn't judge last time" shows twice.
- [ ] **S23-6** Editor: ↑↓ row doubles a collapsed card's height; More options is a third level; title close to Cancel; set row is 5 focus stops (grouping waits on S23-9).
- [ ] **S23-7b** Android Maestro flows 16/22 can't find their lift past the 5-row inline catalog (`CATALOG_INLINE`, `StartView.tsx`) — use Browse all; 18's keyboard-dismiss tap expands Template options; 18's drag workaround can go. Flow maintenance, not app bugs.

### Open — native build
- [ ] **S23-8** Whole-workout Live Activity / Android notification with lock-screen **Done set**; Android 16 promoted Live Update with −30/+30/Skip. Needs the device script in `FIX-N2.md`.

### Open — device
- [ ] **S23-9** Owner's VoiceOver + TalkBack pass (checklist `DEVICE-A11Y-CHECKLIST.md`, was on `ignia-mac`); then group the set row; measure tick feedback and cold paint on a mid-range Android.

### Owner calls still open
- [ ] **S23-13 (rest)** Red on status surfaces ("WORKOUT IN PROGRESS"); "Next up" picks never-done templates first.

---

## 🧭 S25 — Rendered review of every surface, four fix rounds (2026-11-30 → 12-01)

**Method.** Release builds on an iPhone 17 simulator (iOS 27.2) driven by Maestro (`apps/mobile/.maestro/capture/ux-s25/`:
tabs, sheets, fixups, settings-pages, train, gaps, onboard, perf) in en light / dark / es-PR / AX5, plus the OnePlus 8T
(Android 14, adb over Tailscale, accessibility-tree dumps). Fresh reviewers each round scored blind against
`docs/research/app-ux-standards.md` before reading the previous findings. Performance measured: tab switch 0.11–0.16 s,
OnePlus cold start to first frame 0.92–1.16 s, sim cold start to the first diary row 3.3 s.

| Surface | Baseline | R1 | R2 | R3 | Final |
|---|---|---|---|---|---|
| Today + logging | 70 | 81.5 | 85.1 | 86.9 | 84.2* |
| Trends + Body | 72.5 | ~79 | ~86 | 87.8 | 86.9 |
| Train | ~74 | 82.5 | 82.1 | 86.2 | 86.1 |
| Settings + shell | 69 | 81.6 | 84.7 | 88.1 | 88.7 |
| *Round 5 (second OTA)* | | | | | Today 83.1 · Trends+Body 88.9 · Train 88.5 · Settings 87.7 |
| *Re-score 7 (round-6 build)* | | | | | Today 85.7 · Trends+Body 90.3 · Train 87.2 · Settings 87.4 |
| *Re-score 8 (round-7 build; third OTA adds the r8 fixes)* | | | | | Today 86.2 · Trends+Body 87.6 · Train 87.5 · Settings 88.3 |
| *Re-score 9 (round-8 build; fourth OTA adds the r9 fixes)* | | | | | Today 87.5 · Trends+Body 89.3 · Train 87.6 · Settings 88.4 |
| *Round 10 (fifth OTA): Apple accessibility audit + VoiceOver tree on 29 surfaces stands in for the spoken walk* | | | | | glyph/empty focus stops 0 · Settings 0 issues |
| *Re-score 11 (round-11 build; sixth OTA)* | | | | | Today 87.1 · Trends+Body 90.2 · Train 86.5 · Settings 86.8 |
| *Re-score 12 (round-12 build; seventh OTA)* | | | | | Today 88.4 · Trends+Body 88.1 · Train 87.6 · Settings 88.9 |
| *Re-score 13 (round-13 build, already shipped as the eighth OTA)* | | | | | Today 88.5 · Trends+Body 88.9 · Train 88.9 · Settings 89.8 · vacation 8.8 / 8.7 |
| *Re-score 14 (round-14 build; ninth OTA adds the vacation N-fixes after it)* | | | | | Today 88.9 · Trends+Body 89.1 · Train 89.2 · Settings 89.9 · vacation 90.2 / 89.9 |
| *Round 15 (tenth OTA): SRCH-1, SET-11, TRN-4, TR-3, BD-1, N4, N6, N7, N12, R1 done (`CHANGELOG.md` 2026-12-04)* | | | | | re-score pending |
| *Round 16 (eleventh OTA): two round-15 follow-ups done: a narrow trip range no longer collapses to one number (N6); protein-first reads the 4 weeks too (TR-3) (`CHANGELOG.md` 2026-12-04)* | | | | | re-score pending |
| *Round 17 (twelfth OTA): SRCH-2, UNIT-1, TRN-1, TR-1b (copy), TR-7, CO-1, V16-1, REF-2, DT-1, DT-2, SET-13, next milestone, TRN-11, TRN-8, TRN-16, TRN-17, TR-10, TR-8, GL-2, PAST-1, V16-2, R2, R3, REC-1, N8, N10, SHEET-1 done; TalkBack TB-1, 2, 3, 4, 6, 7 done (`CHANGELOG.md` 2026-12-05)* | | | | | re-score pending |
| *Round 18 (thirteenth OTA): SHEET-2, TRN-21, TRN-9, TRN-24, TRN-20, TRN-23, TRN-25, TRN-22, RIR sheet, TRN-26, TRN-16b, TRN-3b, TRN-19, DT-3, DT-4, REF-3, REF-1, MIL-2, MIL-1 (part), ADV-1, sign-out, SET-14, TR-1c (display), BD-7, BD-5b, BD-6, TR-11 (part), TR-13, V17-1, V16-5 (copy), V17-2, V16-6, HUNG-2, HIS-2 (part), GLOS-1/3, UNIT-2 done (`CHANGELOG.md` 2026-12-05)* | | | | | re-score pending |
| *Round 19 (fourteenth OTA): TRN-28 (logic: a kept Finish load holds next session), TRN-16c, WRITE-2, WRITE-3, V16-3, V16-1b, V16-4, V18-1, V17-5, V18-4, V18-2, V18-3, BD-10, ADV-2, DT-5, TRN-31, TRN-24b, TRN-29, PPL starter, UNIT-2b, GLOS-4 (part), BAR-1, TR-15, CO-2, DEL-2, REF-4, MED-1, MED-2 done (`CHANGELOG.md` 2026-12-05)* | | | | | re-score pending |
| *Round 20 (fifteenth OTA): TODAY-3 (display: the day-complete question from 5 PM), HUNG-3, DIAL-1, EDIT-1, REC-2, LOGA-2, BD-13, V19-2, V19-1, V16-1b, TRN-28b, TRN-33, TRN-34, TRN-32, TRN-35, TRN-24c, V16-5, TR-16, TR-15b (display), TR-18, GL-2, DT-6, DT-7, V17-2 (rest), COPY-1, TOUR-2, CON-1, DA-1 done (`CHANGELOG.md` 2026-12-06)* | | | | | re-score pending |
| *Round 21 (sixteenth OTA): TRN-37 (logic: the template editor's set boxes open at the next session's load; typing the old one back keeps it), TRN-38, TR-19 (display), LOGA-3, FORM-1 (header Save on Daily targets and About you), DT-8, SAVE-1, WRITE-4, WN-4 (part), ADV-3, V16-5 (note), MS-1, MS-2, GL-3, GLOS-5, TR-20, TRN-34b, REC-3, EDIT-2, WRITE-5, TRN-41, TRN-24d, TRN-40, MEAL-2, FAST-2, WAT-2, HUNG-4, V20-1, V20-2, V20-3, CO-3 done (`CHANGELOG.md` 2026-12-06)* | | | | | re-score pending |
| *Round 22 (seventeenth OTA): TR-1c (logic, owner decision A: no day's share of the week above maintenance), V16-5 (logic: trip weigh-ins drawn hollow), V21-1 (protein hits against each day's own target), V21-2, SAVE-2, TRN-42, FORM-2, TR-19b, ADV-4, MS-3, TDEE-1, BW-1, HIS-3, BD-14, REC-4, FAST-3, HUNG-5, QA-2, MORE-2, barcode hint, Describe hint, EDIT-3, TRN-44, TRN-43, V21-3, V20-1 done (`CHANGELOG.md` 2026-12-06)* | | | | | re-score pending |
| *Round 23 (eighteenth OTA): DAY-3 (+HIS-4: an unlogged past day says "Nothing logged"), TRN-45 (Finish says a seen step goes back), TR-24 (display), V22-1, V22-2, TR-21 (copy half), MS-3b, TODAY-4, V19-3, WAT-3, FAST-4, DESC-1, IMP-3, ADV-6, ADV-5, FORM-2b, WN-3, CO-4 done (`CHANGELOG.md` 2026-12-06)* | | | | | re-score pending |
| *Round 24 (nineteenth OTA): MS-4 (the measurement's day pinned under the title), FAST-5 (faint Save past fast from the start; a tap outlines the missing times; replaces r22 FAST-3), MIL-1 ("21 of 30 days" bar; relaxes r17), V23-1, V23-2, TRN-46, TRN-47, TRN-49, TRN-12 (seed), TR-24b (display), HIS-5, BAR-2, FORM-3 (replaces ADD-6's resting line), HUN-6, SRCH-5, WN-5, BW-2 done (`CHANGELOG.md` 2026-12-06)* | | | | | re-score pending |
| *Round 25 (twentieth OTA): V23-3 (logic: a trip's or plan's calorie range shaded and averaged only from its first day), V24-1, V24-2, V24-3, MS-5, FAST-6, TRN-50, TRN-51, DAY-4 (= HIS-6), BD-13, MIL-2, SEED-1 (seed `--reset` replaces), CAP-2 (capture flow) done (`CHANGELOG.md` 2026-12-06)* | | | | | re-score pending |
| *Round 26 (twenty-first OTA): V25-1 (a mark's label takes the first row clear of the lines, ◆ and labels), V25-2, REC-5, TR-25, MS-6 (complete sentences, wraps), HIS-7, HUN-7, TRN-52, MIL-3 done (`CHANGELOG.md` 2026-12-06)* | | | | | Today 9.08 · Trends+Body 9.13 · Train 9.08 · Settings 9.10 · Vacation 9.10 |
| *Round 27 (twenty-second OTA, final nit cleanup): MS-6 (the reveal keeps the whole two-line sites line clear of the keypad bar), V26-1 + TR-26 (mark guides break around chart labels; "Measured from here" sits at its line), DAY-5 (◀ day ▶ one capsule, apart from Back), TRN-53 ("+2 more below" on the starter preview), TRN-54 (the live list fades into its foot over the rest bar), MIL-3 ("Earned · the start of your record") done (`CHANGELOG.md` 2026-12-06)* | | | | | not re-scored: the loop closed at round 26 |

**§S25 closed 2026-12-06.** The round-26 re-score (10-point scale) put every screen at or above 9.0: Today 9.08,
Trends + Body 9.13, Train 9.08, Settings 9.10, Vacation 9.10; no screen under 9.0. Round 27 shipped the remaining low
nits. The open items below are what is left for a later pass, not the loop's.

\* the final Today grader scored Accessibility at 8 (not 8.5) and four screens captured for the first time.
Shipped as one OTA — `CHANGELOG.md` 2026-12-01. Screens ≥90 at the end: Sign-out sheet, Send feedback; 89–90: Body and
Trends glossaries, weight sheet, Tour, Redo setup, What's new, Delete step 1.

**What still caps 90 (open):**
- [ ] **S25-A11y · device screen-reader pass.** Every grader held Accessibility at 8–8.5 without one. VoiceOver on an
  iPhone and TalkBack on the OnePlus over the set row, rest timer, Finish, Today hero, add sheet. (Same as S23-9.)
  *2026-12-01, OnePlus, round-5 OTA, accessibility-tree pass (not yet a spoken one):* every app-owned clickable node has a
  label; no icon glyph sits outside a labelled control on any tab; sub-48 dp visuals (+, previous day, streak, History)
  carry hitSlop to 48; Settings switches are full-row controls. Two Android-only gaps, both native: the formSheet's
  dimming view (react-native-screens `DimmingView`) is a full-screen clickable node with no label, and the screen under
  an open sheet stays in the TalkBack tree. The label needs a binary (patch-package on `DimmingView`); hiding the
  underlying screen may be JS (`importantForAccessibility="no-hide-descendants"` on the tabs root while `app/sheet.tsx` is up).
- [ ] **S25-R5 Today/logging:** Recipe ingredient search (M); one-tap "+" meal-sized defaults and USDA clause clean-up (M);
  fast sheet primary not red and a last-night default; food detail "Add · 112 kcal · 23 g protein" on the button;
  Cancel/✕ on every sheet; edit-entry labels when scrolled and the display-time clamp (`EntryWhen.tsx:144`);
  Write it in Time chip; protein "left" on Today; History glyph size, last-5-weeks view, today → Today tab;
  copy nits ("280 kcal (usual)", no allrecipes brand, "Scan a meal", recipe header size).
- [ ] **S25-R5 Trends/Body:** the "how this is worked out" breakdown names its window and uses the same 4-week rate as the
  headline; the budget caption reconciles with Today's "left"; one time window on Trends (28 days); milestone diamond
  pinned to the series; Coach prefill and window; "points" not "pts"; Add measurement keyboard-avoiding; weight sheet fit.
- [ ] **S25-R5 Train:** Finish "next time" as one block (suggested vs template); preview and editor share one set
  summary; the discard toast slot; set-row spacing; labelled volume; pill rest time persisted (`active-workout-signal.ts`)
  and one time format; starters with one filled primary; RIR column hidden until used; duration estimate from history.
- [ ] **S25-R5 Settings/shell:** "Add a set once my weight's 7-day average reaches…"; one voice ("Ignia", "I" only on
  Feedback); notification action "End Workout" title case and body copy (A87); "Your only sign-in" tag; Connected apps
  footer; "Never leaves this phone"; header hairline on scroll; tab-bar fade height; Shortcuts empty-state wording.
- [ ] **S25-TB · TalkBack pass, 2026-12-04 (emulator, keyboard navigation).** Done in round 17: TB-1 hero ring number,
  TB-2 closed swipe actions, TB-3 budget day columns, TB-4 the + state and its silent stops, TB-6 Body double reads,
  TB-7 Train card name first. TB-5 (sheets unreachable by keyboard, the unlabelled full-screen dimming node) is merged
  as an Android build step (`patch-android-release.mjs` step 6, `b2e202b6`) and **shipped in vc 54** (Play alpha +
  production, 2026-12-06, in review; seen in the AAB's dex). **Owed:** a TalkBack pass on the OnePlus once vc 54 installs.
  **Open:** TB-8, Water's −8 read before the row's name: the label precedes the pills in
  the tree and on screen, and the one JS lever (`experimental_accessibilityOrder`) is behind a native flag that is off
  in RN 0.86. Confirm on a device with TalkBack's own swipe navigation before changing anything.
- [ ] **Round-21 leftovers.** Need a device look: FORM-1 (the header Save and its reason bar under the iOS 26 glass
  header and Android's toolbar), HUNG-4 (six equal columns), MS-1 (2 pt focus border), V16-5 (the trip note line),
  WRITE-2, TRN-19, BD-13. Owner calls: TRN-37 (the template editor's set boxes open at the next session's load, and
  typing the old one back logs a kept load: a progression-path change), TRN-40 (a logged RIR clears by tapping its chip
  again; Skip is gone), SAVE-1 (Describe a meal, Build a recipe and Import a link lost their top-right Cancel: ‹ and a
  swipe remain), DEL-3 (Delete stacked vs Sign out side by side is the double-tap guard), TODAY-4 (one morning
  check-in), TRN-39 (Finish fit-to-content: iOS detent `'fit'`), V19-1, TODAY-3's 5 PM hour, TRN-30, TR-11. Not
  done: WN-4's scroll-to-toggle (Settings takes no focus param), DATE-1, UNIT-3, TR-17, WN-3, V19-3, HIS-2 rest (M);
  V19-4, MIL-1, MIL-2, BD-12, TRN-5, TRN-7b, TRN-12, TRN-27, TRN-30, TRN-36, ADD-2, LOGA-1, MEAL-1, SRCH-3, COPY-2, BD-8,
  BD-11 (recorded decisions or nits); TRN-18, BD-4, exercise detail "Manage exercise", GLOS-4b, TR-7b, TR-9, TR-12,
  TR-14, BD-9, GL-1, ACC-3, WN-2, V16-7, V17-3, N11, and V17-2's debug-flag capture.
- [ ] **Round-22 leftovers.** Need a device look: MS-3 (the next tape field above the keyboard bar), V16-5 (hollow trip
  dots and their legend), V21-2 (two-line S/M/L chips), TRN-43 (glossary hairline), BW-1, TR-1c's capped line. Owner
  calls: HUNG-5 (hunger hidden before 5 PM unless answered), SAVE-2 / TRN-42 (an untouched Save stays faint on Sleep,
  Log weight's own day and the template editor; Log weight no longer closes on it), TR-19b (the last day's wording, no
  Left-today row), FAST-3 ("Save past fast" only once a row is touched), LOGA-4 vs LOGA-2's one name, a gaining target
  above maintenance stays uncapped (TR-1c), a native read of TR-1c's es-PR / pt-BR line. Not done: TR-21, TR-22 (chart
  internals, M), V19-3 (slot picker in the eyeball sheet), the live body-fat preview on Add measurement (new feature),
  TB-5 / TB-8 / lock-screen rest timer (native), TR-23, TR-17, BD-12.
- [ ] **Round-23 leftovers.** Need a device look: MS-3b (Chest whole above the bar with Waist focused), the V22-1 step line, V22-2 hollow dots on Body, TR-24 on a capped last day. Owner calls: UNIT-3 (grams first everywhere, an ounce stepper, or leave it), TRN-36 (opaque editor header vs r14 TRN-3's fade), TODAY-4 (reminders ask after the day's first log), V19-3 (Snack, not the next meal), ADV-6's "about 1 kg" for the 2.5/5-lb grid, a native read of the new es-PR / pt-BR copy (TRN-45 above all). Not done: TR-22, TR-21's drawing half (chart internals, M), TR-23 (two real windows), DAY-2, SRCH-4 (M), TB-5 / TB-8 / lock-screen rest timer (native), TRN-39 (native feel).
- [ ] **Round-24 leftovers.** Need a device look: MS-4 (pinned day stepper with Waist focused, small screens), HUN-6 ("10 · Starving" at large text), V23-1 label at the right end, TRN-46 gap. Owner calls: TRN-12 seed (a Lower A template, or untemplated Lower A sessions as now), TRN-48 (editor chevron, r8/r15 flip-flop), TRN-36 (editor fade), a native read of the new es-PR / pt-BR copy (MIL-1, TRN-47, BW-2, BAR-2, WN-5). Not done: V23-3 (trip range vs a 4-week average, M), DAY-2, TR-22, TR-21 drawing half, SRCH-4 (M), the lighter optional-RIR placeholder, TB-5 / TB-8 / TRN-39 / lock-screen rest timer (native).
- [ ] **Round-25 leftovers.** Need a device look: MS-5 (sites line under the fields, hairline once scrolled, Waist focused), TRN-50 (Type row whole at the new detent), TRN-51 (dashed border on iOS and Android), V24-2 (the held label row under "Measured from here"), CAP-2 (s-budget-day reaches the bars, next capture). Owner calls: run the seed with `--reset` on the capture account (and demo@ / review@ when convenient) to clear the stale `templateId`; V23-3 says nothing about calories on a range's first day; MIL-2's second half (teal bar vs Today's flame); a native read of the new es-PR / pt-BR copy (V24-1, V24-2, V23-3, BD-13, MIL-2, V24-3). No change: EDIT-4 (the field is already labelled total past one serving). Not done: DAY-2, TR-22, TR-21 drawing half, UNIT-3, SRCH-4 (M), the live body-fat preview, the lighter optional-RIR placeholder, TB-8 / TRN-39 (native).
- [ ] **Round-26 leftovers.** Need a device look: V25-1 (the held label's new row at 320/375/430 dp and large text), MS-6 (the two-line adds-to-today sentence with Waist focused, above the keypad bar), HUN-7 (both ends at large text), REC-5 (example line and the moved how-it-works line on a small phone). Owner calls: TODAY-5 (gate the day-complete ask on Hunger, or fold both into one "Close the day" row, M); MIL-3 wording ("Earned · your first one" vs naming it); a native read of the new es-PR / pt-BR copy (TR-25, V25-2, TRN-52, MIL-3, REC-5). Not done: Check and add (UNIT-3, owner call), Barcode (VoiceOver/TalkBack walk), DAY-2, TR-22, TR-21 drawing half, SRCH-4 (M), TB-8 / TRN-39 (native).
- [ ] **Round-27 leftovers.** Need a device look: MS-6 (the whole sites line above the keypad bar with Waist focused, a last-row field not scrolled past the content), DAY-5 (the capsule in the header's title slot at 360 dp), TRN-54 (the fade over the rest bar), V26-1 at the largest axis text ("Held for travel" lands in the dot band there). Owner calls: MIL-3 wording ("the start of your record", or plain "Earned"); TRN-54 as a fade (an auto-scroll of the next card when a rest starts is the alternative, not done); V26-1 guide gaps rather than a card-colour box behind the text; a native read of the new es-PR / pt-BR copy (TRN-53, MIL-3). Skipped, owner-accepted: ADV-7, FB-1, DEL-3, COPY-2, TODAY-5, UNIT-3.
- [-] **A "next milestone" row with a countdown** — proposed by two graders; rejected, `milestones-copy.test.ts` is the
  decision. Relaxed by the owner in round 17 for ONE line that names the next streak milestone, with no count; and in
  round 24 (MIL-1) for "21 of 30 days" and a thin bar under it, still no "to go".

---

## 🧭 S24 — "Is it hard to understand?" — comprehension audit + market refresh (2026-11-19)

**Different question from S18–S23.** Those scored conformance (a11y, platform, visual). This one asked whether a first-time, non-expert user understands the app, and what solid competitors have that Ignia lacks. Five reviewers read every surface in code plus the 2026-10-12 simulator captures; two surveyed the market (`docs/research/competitive-feature-scan.md`, 2026-11-19 addendum). **Not run on a device** (no Mac, no simulator), and the production sample is 43 signups — treat tap counts as measured in code, percentages as small-sample.

**Verdict.** On the right track where it counts: logging is 2 taps with no wait (search, typed kcal, preset), every write has Undo, the glossaries are plain, and the market moved toward Ignia's position this year (MyFitnessPal's Today redesign, Yazio's 78-step onboarding and Cal AI's subscription wall all drew backlash). **The gap is not features. It is that a new user is stopped before the first log, lands on a screen that does not point at the next action, and reads the owner's vocabulary.** Difficulty for a novice: logging easy · Today / Body moderate · Trends, Train, Settings hard. Every item below is JS (or rules) and ships by OTA.

### Scored against current standards (same day, second pass)

Rubric: `docs/research/app-ux-standards.md` — 92 rules A1–A92 read from primary sources on 2026-11-19 (Apple HIG for iOS 27, Android / Material 3 at target API 36, WCAG 2.2 AA, store policy, plain-language guidance), §S18 weights; Train also against `train-ux-standards-2026.md`. **Every score is CODE-ONLY** — no Mac, no simulator, no Android SDK on `winbox` — and §S21 found code-only scores 3–6 points above rendered ones. This rubric is stricter than October's (48 dp on Android, visible field labels, units and plain words on every number), so the totals are **not** a like-for-like drop from 83.5.

| Surface | Code-only | Lowest dimension |
|---|---|---|
| First run | 75.0 | Accessibility 6 (placeholder-only labels on sign-in; 33–40 pt links) |
| Today | 79.5 | Accessibility 7.5 |
| Add-food sheet + scan | 73.5 | Accessibility 6.5, Platform 6.5 (26–30 dp fields; scan controls in the home-indicator band) |
| Trends | 75.5 | Visual 7, Copy 7 |
| Body | 77.8 | Copy 7 |
| History | 69.5 | Accessibility 6 (colour-only dots; unit-less rows) |
| Train: home / logger / editor / finish | 81.5 / 81.0 / 79.3 / 83.0 → **81.2** | Editor Usability 7 |
| Settings + shell | 75.0 | Accessibility 7, Platform 7, Copy 7 |
| **Whole app, §S21 usage weights** | **≈ 77** (rendered would read ≈ 71–74) | |

**Train eroded.** 81.2 code-only against 83.9 *rendered* on 2026-10-12 means roughly 75–78 rendered: five weeks of additions (kg|lb, plate #, Gym busy, time cap, home-plan cards) put up to seven notes and switches above the first exercise, with new controls under 48 dp and spoken names that do not contain their visible text.

Measured, whole app: locale parity 2,755 keys × 3, 0 missing · roles and labels 0 missing (matches `a11y-roles.test.ts`) · reduce-motion 0 bypasses · 454 pressables, 0 under 44 without `hitSlop`/`TARGET`, but 8 use a literal 44 (4 dp short on Android) · contrast under the bar and **not pinned by `theme-contrast.test.ts`**: light `warn` on `tealSoft` 4.39, dark `faint` on `tealSoft` 4.04 and `danger` on `tealSoft` 4.20 (text, need 4.5); light `ring` 2.70, `protein` 2.89, `carbs` 2.04, `habitFasting` 2.85 (non-text, need 3.0).

**S24-20 … S24-26 shipped 2026-11-19** (`d9cb2e9a`, OTA on iOS build 75 + Android vc 53 — `CHANGELOG.md`), with the wrong-copy half of S24-7. Not seen on a screen before publishing; the owner's phone check is the first rendered look. What that batch left:

- [ ] **S24-27 · Left over from the sweep, all OTA.** **Done 2026-11-20 (`12ad5720`):** `GymBusyPanel` rows are `TARGET` tall; the two Quick add failure notes name no tile; sleep hours use the decimal keypad; the tour says its step once; `train.plateHead` and `recipe.invalidNumbers` are gone. Since `cae457e0` the spoken labels in food search, the diary, Quick add and the scan totals say grams with a singular ("1 gram of fat", `spokenGrams`), and the six spoken strings that said "kcal" say calories. **Still open:** chart descriptions were added to the three line charts only, not the sleep / fasting / water / budget strips. Deleting a fast still confirms where meals get Undo (`addFast` mints a new id, so undo would not restore a timer fast). No Increase Contrast handling (A19). Hero number capped at 1.2× text size (A14). Finish can chain three confirms. No "check with a doctor" line where targets are set (A73, Settings only).
- [ ] **S24-28 · Portrait lock vs WCAG 1.3.4 (AA).** An `app.json` value: waits for a binary. ("Not now" on pre-permission screens and the two hero rings were decided as keep, ADR-0049.)
- **Blocked on a binary:** the camera purpose string says barcodes only (photo scan uses it too) and the Health read string omits steps, active energy and workouts — **store-policy accuracy, fix in the next build of either platform**; the portrait lock is ignored at ≥ 600 dp on Android at API 36, so large-screen layout is unverified; predictive back; confirming the shipped `targetSdk` from the artifact.
- **Needs a device, not scored as passes:** real VoiceOver / TalkBack, clipping at 200 % / AX5, edge-to-edge scrims, keyboard reveal, paint and tick timing. No reader test of the copy exists (A65).

### Batch 1 — activation (the measured problem: 33% ever log, 34 min to the first one, 0 of 43 reminders)

**Shipped 2026-11-19 (`af651bff`, S24-1…4 + tracker switches; `CHANGELOG.md`).** Checked after publishing with a fresh unverified account: onboarding with no wall, first-meal card, a logged meal, the reminder card, Scan and Coach locked, and `analyzePhoto` refusing the account server-side. Re-measure "ever logged", time to first log and reminder opt-in two weeks after vc 53 is live. Left open:
- [x] **S24-1b · Welcome mail for an account that verifies after onboarding** — shipped 2026-11-20 (`bff138f8`, `functions/src/late-welcome.ts`, run by `hourlyTasks`): profiles completed 30 minutes to 14 days ago with no `welcomeEmailSentAt`, whose Auth record is verified and was itself created in those 14 days. A read-only dry run before the deploy found one candidate, a 126-day-old account that had been through onboarding again; the account-age rule exists because of it. Nobody was mailed by the first run.

### Batch 2 — legibility

**Shipped 2026-11-19 (`7ebe7c86`; `CHANGELOG.md`), checked rendered in a browser.** **Left open:**
- [ ] **S24-5 · Trends, what is left.** Below 3 logged days the three charts still draw empty under the checklist. No reader has seen the answer sentences.
- [ ] **S24-6 · Names, what is left.** "Volume" is weight × reps in the glossary and sets per muscle on the link; "Safety floors" / "minimum" / "floor"; es-PR "Volumen" is both the bulk phase and training volume; pt-BR "Cutting/Bulking"; the three two-line strings that said "burn" say maintenance since `12ad5720` (`today.addToSlotA11y` was checked: "Slot" is only in the key, the label says the meal).
- [ ] **S24-8 · "Day fully logged?"** still shows for an existing account before the measured number exists. Today does not hold the estimate's source; pass it down, then hide the row until then. **Left alone 2026-11-20, now an owner call:** the answer feeds the measurement (a day under 1,000 kcal counts only when marked fully logged), so hiding the row until the number exists would slow the number down for someone eating little.
- [ ] **S24-9 · Photo review is a form, not a confirm.** NOT STARTED, on purpose: it restructures the one AI-cost screen (28 test references), the median of `secsPerLog` has not been read, and nothing renders here to check it. Up to seven decisions after the model returns (name, per-item name and grams, add an item, portion, meal, time, another angle; `scan.tsx`). Add is already pinned in the footer. Fix: total + read-only items + Add, everything else behind one "Adjust".
- [ ] **S24-10 · Settings, what is left.** Two doors for targets: Daily targets shows the goal but cannot change it; Refine changes it but does nothing visible for a Custom user — put the goal picker on Daily targets and Safety floors there as "Minimums". The phase caption no longer says "cluster" (`12ad5720`). The build / bundle line stays in About on purpose: it is the only way to tell which OTA a phone is running.
- [ ] **S24-11 · Smaller, what is left.** Diary rows: Move to meal and Copy to today exist only behind long-press and swipe — add a ⋯ (needs a rendered check: it changes every row). History: reached by an unlabelled calendar icon; dots do not say over/under. Body: the weekly sleep chip. Recipe builder has no food lookup (`RecipeBuilder.tsx`; `MealText` already resolves foods). Camera and barcode appear twice in the add sheet. Coach is reachable only from Trends.

### Batch 3 — Train for someone who is not the owner
**Shipped 2026-11-19 (`2cd8511c`; `CHANGELOG.md`), checked rendered in a browser.** Every call opens with a plain sentence (a first session says how to pick a weight); form cues open from "How to do it" on the card; starters offer "Push / Pull / Legs" as one plan and each says its muscles and sets × reps; the kg | lb switch, the flat-reps question and "Gym busy" appear only where the lift or the account uses them; the glossary gained PREV, Gym busy, calibration, deload, rotation and Zone 2. **Left open:**
- [ ] **S24-12 · What is left.** (The cues are in the exercise detail sheet since `12ad5720`.) A lift with no progression rule and no history shows no first-time sentence (the sentence rides the engine's FIRST SESSION call).
- [ ] **S24-13 · What is left.** No picker (goal · days a week · equipment → a plan): the seeds have one variant each, so there is nothing to pick between until home / dumbbell-only versions exist. Starter rows do not show the days a week except Full Body.
- [ ] **S24-14 · What is left.** A lifter without a `gymBusy` template cannot turn "Gym busy" on at all (no editor switch writes the flag). The owner's cluster split still ships as a starter, last and tagged Advanced.
- [ ] **S24-15 · What is left.** The numbers still show under the plain sentence rather than behind a tap (kept: the note is the owner's most-read surface and collapsing it was not checked on a phone). Call labels do not open their glossary entry.

### Batch 4 — what the market has that Ignia lacks, OTA-able
**S24-16 and S24-17 shipped 2026-11-20 (`3762bca3`; `CHANGELOG.md`), checked rendered in a browser.** A past day in History has "Log again…": a checklist of its entries, added to today with one receipt and one Undo. Settings → Import reads a Hevy or Strong workout CSV and writes completed sessions. **Left open:**
- [ ] **S24-16 · What is left.** Only from a past day's own screen: no search across days ("that chicken bowl from last month"). (Each row says its meal since `12ad5720`.)
- [ ] **S24-17 · What is left.** (Tested against real exports 2026-11-20, `a1d8a64e`: a 7,211-row Hevy file and four Strong files, the two big ones imported end to end. A set marked "failure" imports as RIR 0.) Since `12ad5720` a lift matches by exact name, then by the same words in any order when exactly one of the account's lifts has them ("Bench Press (Barbell)" → "Barbell Bench Press", "Pull Up" → "Pull-Up"); only lifts ALREADY in the account are candidates, not the whole starter library, and the preview does not list which names were matched. No cardio, supersets or notes are carried. A workout over 40 lifts is cut to 40 (the rules' limit).
- [ ] **S24-18 · Exercise stills.** BLOCKED on a licence (looked again 2026-11-21): `yuhonas/free-exercise-db` is Unlicense for its data, and the issue asking what licence its images carry is unanswered; the Everkinetic / wger images are CC BY-SA 3.0 or 4.0 with per-image attribution and mixed origins. Shipping either means the owner accepting attribution and share-alike. Stills via `expo-image` are OTA (served from hosting, they would not grow the bundle); video is native (`expo-video` is not in the binary). The form cues are on the card since batch 3.
- [x] **S24-19 · The GLP-1 set — built 2026-11-20.** Protein-first mode (`9ed28fa5`); then, the same day: a **medication log** (dose days, what was logged, a reminder; on the phone only, removed on sign-out, with a Share log action), **protein first on Trends and the Android widget** (one core function decides the mode for a day; the iOS widget is native and unchanged; the share card has no calorie number), and an **AI label scan** into a custom food (a mode of `analyzePhoto`, on the photo scan's daily scans and spend ceiling). `CHANGELOG.md` has the detail. **Unseen on a device: all three.**
- **Blocked on a build, so parked:** Apple Watch food and workout logging (the reason lifters name for switching apps), a share extension, Control Center / Smart Stack, exercise video, S23-8.

**Keep (reviewers' lists agree):** the 2-tap ⊕ against the on-device index and "Food or kcal" in one field; Undo on every write; the first-log step that opens the add sheet; Next up + PREV + tick-to-accept; RIR asked only for lifts that use it; locked tiles that say what unlocks them; the replayable tour; the non-judgmental voice (no shaming copy was found).

**Not worth copying:** a paywall before the first log, streak-restore as a purchase, hiding the diary behind a "Today" feed, free-tier caps on routines and history, a generator that overwhelms beginners.

---

## 5. Notes for future additions

- When adding a new surface, check it against: (a) does copy work for a first-time user; (b) is every icon-only button labelled; (c) does it announce state changes via `aria-live`.
- The "Personal Calibration Log" aesthetic is the differentiator — preserve it in *typography and frames*, not in *function-gating* words.
- A feature claim inside a lifecycle email is a promise to every future signup: check it against the flags, not memory.
- Before treating an unticked box here as open work, check the code: this file has listed finished work as pending at least five times.

---

## Shipped, not in the changelog

- **S14 feature declutter (web, 2026-06-14, `c824b99d`)** — Trends Weekly panel + Coach panel; web code since retired (ADR-0036). Mobile one-Nudge gate (`useTodayNudge`) shipped 2026-08-12.
- **S16 design audit (2026-08-31, `fcdcea07` + `534b55c2`)** — unformatted numbers, dingbats → Ionicons, S16-1…S16-12 (light accent vs danger, short What's-new, single FAB on day detail, calendar legend, case drift, habit-shortcut scroll, sheet dismiss idiom, measurement labels, USDA badge, branded ConfirmSheet, es-PR "preset", "Ignia estimates").
- **Maestro findings (2026-08-09)** — Coach quota visible on mount (reads own `consultationQuota` doc); failed dictation start shows `voice.failed`.
