# Ignia web UX round W2 (ignia.fit public site, full), 2026-12-18

Rubric core 1.0.0 · pack web 1.0.0 · judge Claude Opus 5.5: Reviewers A and B and the verify pass, native subagents on
PPE (owner overrode the usage gate; no juror) · capture Playwright + axe-core (`ux-tools/web/audit.mjs`) against
`npm run build` served by `firebase serve --only hosting`.

**What was scored**: `web-revamp` at 4609c59f5 plus uncommitted work: a stopped W2 run's changes (legal rewrite,
/transformations hidden, /vs sourced, Today retakes) and layout fixes made just before the capture. **The scores are
from before this round's fixes.** The fixes were checked by machine, not judged again.

Matrix: en / es-PR × light / dark × 1440×900 / 390×844, 200 % text at 390 (en-light, es-dark), 320×256 reflow,
keyboard walk on `/`, `/calculator` and their es twins, the season band at 2026-12-28 and 2027-01-31: 1,343 tiles.
Reviewers were not shown earlier scores.

## Results

**Compliance**: 14 pass · **7 fail** · 5 not tested. Failed: N-FIGURE, A-1.3.1, A-1.4.4, M-LEN-1, M-LEN-2,
X-ignia-web-03, X-ignia-web-04.
**Judged score**: **86.7/100** (Reviewer A 88.9, Reviewer B 83.2; surface weights A 8.5 / B 5.5). W1 was 78.4. Cap applied:
C1 at 6 for B (N-FIGURE).
**Target "every criterion above 9"**: **not met**. Above 9: C3 (9.02; Reviewer B gave 7.5), C6, C8, C9, C10, C11. Below 9: C1,
C2, C4, C5, C7, C12.
**Findings**: **1 High · 10 Medium** · 58 Low · 8 owner questions. Verify pass: 11 High/Medium and disputed checked, 11 upheld (1 stays Low).
One Medium (`privacy-U-STATUS-2-1`) was found by the lead during the fixes; both reviewers missed it.
**Fixed in this round**: 1 of 1 High, 10 of 10 Medium, 54 of 58 Low. Left: 4 Low (3 open, 1 recorded decision).
**Round W1 findings**: 126 checked: 116 fixed (every High and Medium), 6 partly, 4 not. Those 10 were worked on again
in this round; what is left of them is listed under Open.
**Gate**: not clean (1 High, 10 Medium at capture) · clean rounds in a row: 0 · non-clean in a row: 2 → round W3 on
fresh captures.

## Compliance checklist

| Rule | Result | Screens | Finding |
|---|---|---|---|
| N-NAME, A-4.1.2 | pass | all (axe 0) | |
| N-CONTRAST, A-1.4.3 | pass | all, both themes (axe 0) | |
| N-COLOUR, A-1.4.1 | pass | | |
| N-LOC-1 | pass | 463 = 463 keys | |
| N-LOC-2 | pass | | |
| N-FIGURE | **fail** | /faq: "Two-question onboarding", "under 30 seconds" | High, fixed |
| N-KEY, A-2.1.1, A-2.4.7, P-WEB-05 | pass | keyboard walk | machine A-2.4.11 dropped: it flags the off-screen skip link |
| P-WEB-02 skip link | pass | | |
| A-1.3.1 structure | **fail** | legal provider table under 640 px | Medium, fixed |
| A-1.4.10, P-WEB-03 reflow 320 | pass | every route | |
| A-1.4.4, P-WEB-04 200 % text | **fail** | five Spanish calculators | Medium, fixed |
| A-2.5.3 label in name | pass | | |
| A-3.2.3, A-3.2.4 | pass | | |
| A-3.3.x forms | pass | calculator | |
| P-WEB-01 title, lang, landmarks | pass | `/u/…` not servable locally | |
| P-WEB-10 dark, P-WEB-11 targets | pass | | |
| M-LEN-1 | **fail** | support, download, es protein calculator | fixed; a calculator result is still over 1.5 |
| M-LEN-2 | **fail** | both calculators with a result | Medium, fixed |
| X-ignia-web-01, 02, 05, 06 | pass | | |
| X-ignia-web-03 es-PR | **fail** | /macros and calculator calques, legal text | 2 Medium, fixed |
| X-ignia-web-04 figures | **fail** | /faq "1,000 kcal surplus day" | Medium, fixed |
| A-1.4.11 non-text contrast | not tested | | |
| P-WEB-06 Core Web Vitals | not tested (field) | lab: see Measured | |
| Screen reader | not tested | DOM and accessibility tree only | |
| A-4.1.3 live regions | not tested | DOM only | |
| /u/<slug> | not tested | Cloud Function rewrite | |

## Criteria

| # | Criterion | Weight | A | B | App | W1 | Held back by |
|---|---|---|---|---|---|---|---|
| C1 | System status | 8 | 8 | 6 | 7.2 | 7.2 | faq-N-FIGURE-1, header-U-STATUS-2-1 · 1 Low |
| C2 | Plain words & copy | 8 | 8 | 7 | 7.6 | 6.0 | es-macros-maintain-160-lb-X-ignia-web-03-2, vs-calai-W-TERM-1, es-privacy-W-TERM-1, es-terms-X-ignia-web-03-1 · 14 Low |
| C3 | Control, freedom, undo | 8 | 10 | 7.5 | 9.0 | 8.0 | faq-X-ignia-web-04-1 · 4 Low |
| C4 | Platform consistency | 8 | 9 | 8.5 | 8.8 | 8.6 | 6 Low |
| C5 | Recognition & IA | 10 | 8 | 8 | 8.0 | 7.6 | calculator-M-LEN-2-2 · 8 Low |
| C6 | Efficiency | 8 | 9.5 | 9.5 | 9.5 | 8.0 | 2 Low |
| C7 | Hierarchy & minimalism | 7 | 8 | 8 | 8.0 | 8.0 | 16 Low |
| C8 | Errors & dialogs | 8 | 9.5 | 10 | 9.7 | 8.2 | 1 Low |
| C9 | Empty, loading, first run | 6 | 9.5 | 9 | 9.3 | 9.6 | 2 Low |
| C10 | Keyboard & focus | 8 | 10 | 10 | 10.0 | 10 | — |
| C11 | Names & structure | 8 | 10 | 8 | 9.2 | 6.8 | privacy-A-1.3.1-1 |
| C12 | Contrast, themes, scaling | 13 | 8 | 8.5 | 8.2 | 7.1 | es-protein-calculator-A-1.4.4-1 · 4 Low |

## Findings

All lines, with what was done for each, are in `findings.jsonl`. High and Medium:

| ID | Screen | Summary | State |
|---|---|---|---|
| faq-N-FIGURE-1 (High) | /faq | promised two onboarding questions and logging under 30 seconds; the app asks more | fixed |
| header-U-STATUS-2-1 | every page | "Features" and "Compare" did not reach their section outside the English landing | fixed |
| privacy-U-STATUS-2-1 | legal | contents links opened the landing; `/privacy#delete` did not scroll | fixed |
| es-protein-calculator-A-1.4.4-1 | es calculators | text cut on the right at 200 % | fixed |
| calculator-M-LEN-2-2 | calculators | 2.01–2.07 screens with a result | fixed: 1.74–1.83 |
| es-macros-maintain-160-lb-X-ignia-web-03-2 | es macros, calculator | "contra estos números" calque | fixed |
| vs-calai-W-TERM-1 | /vs | one feature, two names across pages | fixed |
| es-privacy-W-TERM-1 | es legal | daily targets called "objetivos" | fixed |
| es-terms-X-ignia-web-03-1 | es legal | reads translated | fixed |
| faq-X-ignia-web-04-1 | /faq | a figure without its assumption | fixed |
| privacy-A-1.3.1-1 | legal, phone | provider table lost its column names | fixed |

**Open**: `not-a-page-U-OTHER-1` (an impossible weight in a /macros URL shows "not found", now noindex, but answers
HTTP 200), `privacy-U-HIER-3-1` (the policy is 10.2 screens at 1440; its contents list is collapsed on phones),
`calculator-M-LEN-1-2` (result state 1.74–1.83). **Recorded decision**: `changelog-W-STYLE-1`, the legal pages keep
"Last updated: 2026-12-18" as the owner wrote it.

## Owner questions

1. **App Store privacy labels**: `docs/app-store-metadata.md` says "health data + email, no Photos". The code also
   sends meal photos to Gemini and collects name, crash data, usage, user ID and feedback. Update the labels?
2. **In-app copy that disagrees with the code**: "never to a third party" vs. Coach sharing, feedback "Nothing else",
   deletion mentioning a saved photo, the Health prompt leaving out heart rate and distance. Change the app?
3. **Gemini billing tier**: the policy's line about training depends on the paid tier. Confirm.
4. **Legal terms only the owner can settle**: EU availability and arbitration for EU consumers, 16+ in the text vs. 13
   in the rules, a postal address, the basis for health data, and the Spanish wording.
5. **Retention**: audit log and feedback have no end date. Set one?
6. **Data code gaps**: Oura, Microsoft, Drive and Dropbox grants are not revoked on deletion; a full JSON export exists
   only by email; admin reads are not logged; whether Sentry stores IP addresses was not checked.
7. **Health permissions**: Health Connect READ_STEPS in the manifest, and the iOS workout write that is never
   authorised (`health.ts:699-708`). Intended?
8. **/vs Cronometer licence**: its only source is a 2019 staff forum post, and the page says so. Keep or drop?

## Measured

Page length at 1440×900, captured → after fixes: calculator 1.46 → 1.38, protein-calculator 1.46 → 1.38, es-protein-calculator 1.57 → 1.42, support 1.72 → 1.47, es-support 1.88 → 1.48, download 1.52 → 1.39, es-download 1.66 → 1.49, status 1.39 → 1.38, app 1.25 → 1.20, not-a-page 1.19 → 1.17; with a result both calculators 2.01 → 1.74 (es 2.07 → 1.83).
List pages (not counted) after fixes: root 7.55, faq 1.68, macros-lose-180-lb 2.25, vs-myfitnesspal 2.96, changelog 2.96, privacy 10.17, terms 4.43.
Audits: axe 0 errors at capture and after the fixes. Reflow 320: 0.
Lighthouse lab (mobile, local server), after fixes: `/` perf 66, LCP 6.0 s, CLS 0.014; `/calculator` perf 71, LCP 5.5 s, CLS 0; `/macros/lose/180-lb` perf 73, LCP 4.7 s, CLS 0; accessibility, best practices and SEO 100 on all three. Other work was running on the PC, so performance is indicative.
Readability (advisory, builtin engine): en Flesch 74.6, es Szigriszt-Pazos 74.3 (W1: 71.0 and 72.2).
Walkthroughs: every persona finished. Failures were all U-WALK question 4: menu links to Compare (phone en and es,
keyboard user) and the calculator keeping an old result after an invalid weight (en and es). Both fixed.

## Before / after

Every W1 High and Medium was compared with a new tile and is fixed. Better: /download and /support, static headers and
footers, /vs first screens, 200 % text, calculator result on phones. Worse: the privacy page, 5.4 → 11 screens at
capture, because it now lists what the code does.

## Not checked

- The fixes were not judged again: machine checks and targeted behaviour checks only.
- `/u/<slug>`, screen reader, field Core Web Vitals, non-text contrast beyond axe, the store pages behind the badges.
- Calibration: none exists for the web.
- Reviewers skipped some 200 %, en-dark and es-light tiles.
- Page lengths at 390 are reported in `metrics.json`, not counted.
- Departures from the skill: both reviewers and the verify pass ran on one account with one model; usage gate skipped
  (owner); no juror (owner).
- One build after the fixes ran with a Sentry token in the shell, so it created and finalized release
  `4609c59f577e…` with source maps in the live `ignia-web` project. This branch was meant to skip that upload and is not
  deployed. Deleting the release is left to the owner.
- Local captures made before the block was added sent Sentry session envelopes (no errors) to the web project.
