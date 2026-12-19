# Ignia web UX round W3 (ignia.fit public site, full), 2026-12-18

Rubric core 1.0.0 · pack web 1.0.0 · judge Claude Opus 5.5: Reviewers A and B and the verify pass, native subagents on
PPE (usage gate GO; no juror) · capture Playwright + axe-core (`ux-tools/web/audit.mjs`) against
`SENTRY_AUTH_TOKEN= npm run build` served by `firebase serve --only hosting`.

**What was scored**: `web-revamp` at 786ab7b1b, fresh captures. **The scores are from before this round's fixes.** The
fixes were checked by machine, not judged again.

Matrix: en / es-PR × light / dark × 1440×900 / 390×844, 200 % text at 390 (en-light, es-dark), 320×256 reflow, keyboard
walk, the season band at 2026-12-28 and 2027-01-31, calculator error and result states, phone menu: 1,382 tiles.
Reviewer A also captured 320, 360, 768, 1024 and 1180 px on a few pages; the only High came from there.

## Results

**Compliance**: 18 pass · **3 fail** · 5 not tested. Failed: N-NAME, M-LEN-1, X-ignia-web-03.
**Judged score**: **92.3/100** (Reviewer A 91.8, Reviewer B 93.0; surface weights A 8.5 / B 5.5). W2 was 86.7. Cap applied:
C11 at 6 for A (N-NAME).
**Target "every criterion above 9"**: **not met**. Above 9: C3, C4, C5, C6, C8, C9, C10, C12. Below: C1, C2, C7, C11.
**Findings**: **1 High · 3 Medium** · 32 Low · 1 owner question. Verify pass: 4 of 4 High/Medium confirmed.
**Fixed in this round**: 1 of 1 High, 3 of 3 Medium, 29 of 32 Low.
**W2 findings**: 68 checked on fresh captures: 62 fixed, 5 partly, 1 not (the calculator length). Of those six,
four are fixed now and two are still open (see Open).
**Gate**: not clean (1 High, 3 Medium at capture) · clean rounds in a row: 0 → a round W4 has to judge the fixes.

## Compliance checklist

| Rule | Result | Screens | Finding |
|---|---|---|---|
| N-NAME, A-4.1.2 | **fail** | footer home link at 380 px and below | High, fixed |
| N-CONTRAST, A-1.4.3 | pass | all, both themes (axe 0) | |
| N-COLOUR, A-1.4.1 | pass | | |
| N-LOC-1 | pass | 0 missing | |
| N-LOC-2 | pass | | |
| N-FIGURE | pass | | |
| N-KEY, A-2.1.1, A-2.4.7, P-WEB-05 | pass | keyboard walk | machine A-2.4.11 dropped: it flags the off-screen skip link |
| P-WEB-02 skip link | pass | | |
| A-1.3.1 structure | pass | | |
| A-1.4.10, P-WEB-03 reflow 320 | pass | every route | |
| A-1.4.4, P-WEB-04 200 % text | pass | nothing lost; hero broke inside a word | Low, fixed |
| A-2.5.3 label in name | pass | | |
| A-3.2.3, A-3.2.4 | pass | | |
| A-3.3.x forms | pass | calculator | |
| P-WEB-01 title, lang, landmarks | pass | `/u/…` not servable locally | |
| P-WEB-10 dark, P-WEB-11 targets | pass | | |
| M-LEN-1 | **fail** | both calculators with a result | Low, fixed |
| M-LEN-2 | pass | | |
| X-ignia-web-01, 02, 05, 06 | pass | | |
| X-ignia-web-03 es-PR | **fail** | es FAQ, es terms | 2 Medium, fixed |
| X-ignia-web-04 figures | pass | | |
| A-1.4.11 non-text contrast | not tested | | |
| P-WEB-06 Core Web Vitals | not tested (field) | lab: see Measured | |
| Screen reader | not tested | DOM and accessibility tree only | |
| A-4.1.3 live regions | not tested | DOM only | |
| /u/<slug> | not tested | Cloud Function rewrite | |

## Criteria

| # | Criterion | Weight | A | B | App | W2 | Held back by |
|---|---|---|---|---|---|---|---|
| C1 | System status | 8 | 9 | 8.5 | 8.8 | 7.2 | 5 Low |
| C2 | Plain words & copy | 8 | 8 | 7 | 7.6 | 7.6 | root-W-TERM-31, es-terms-X-ignia-web-03-1, es-faq-X-ignia-web-03-1 · 6 Low |
| C3 | Control, freedom, undo | 8 | 10 | 10 | 10.0 | 9.0 | — |
| C4 | Platform consistency | 8 | 9.5 | 9.5 | 9.5 | 8.8 | 2 Low |
| C5 | Recognition & IA | 10 | 9.5 | 9 | 9.3 | 8.0 | 3 Low |
| C6 | Efficiency | 8 | 10 | 10 | 10.0 | 9.5 | — |
| C7 | Hierarchy & minimalism | 7 | 8.5 | 8 | 8.3 | 8.0 | 14 Low |
| C8 | Errors & dialogs | 8 | 10 | 10 | 10.0 | 9.7 | — |
| C9 | Empty, loading, first run | 6 | 10 | 10 | 10.0 | 9.3 | — |
| C10 | Keyboard & focus | 8 | 10 | 10 | 10.0 | 10.0 | — |
| C11 | Names & structure | 8 | 6 | 10 | 7.6 | 9.2 | footer-N-NAME-31 |
| C12 | Contrast, themes, scaling | 13 | 9.5 | 9.5 | 9.5 | 8.2 | 2 Low |

### What held each one down, and what changed

- **C1 System status**: the sign-up count arrived late and pushed the hero; the legal contents list marked the wrong section at
  the end of the page; two answers about food data; "× 11" had no floor. → The line keeps its room; the list marks the
  section asked for; restaurant dishes added to the comparisons; every calculator and `/macros` page warns under 1,500 kcal.
- **C2 Plain words**: Spanish FAQ answers and one legal line read as translations; one feature had two names; developer words
  in the changelog. → FAQ rewritten in both languages; "measured maintenance" everywhere, and the hero now says what it is
  ("how many calories you really burn in a day"); changelog, calculator and macros copy reworded.
- **C5 Recognition**: calculator results over 1.5 screens; the policy opened with the company; the FAQ had almost nothing
  about the app. → Results fit; the short version is first; the FAQ has an "About Ignia" group.
- **C7 Hierarchy**: titles started at five different left edges; stretched tiles on tablets; no picture of the app on
  `/download` or `/vs`; long legal lines; footer links wrapping. → One left edge; new tile grid; real captures there and on
  `/macros`; about 79 characters a line; short footer names.
- **C11 Names**: the footer link above.
- **C12 Contrast, scaling**: 200 % text broke the hero word and left icons small. → Capped by the viewport; icons in em.

## Findings

All lines, with what was done for each, are in `findings.jsonl`. High and Medium:

| ID | Screen | Summary | State |
|---|---|---|---|
| footer-N-NAME-31 (High) | every page with the app footer, 380 px and below | the footer home link had no accessible name | fixed |
| root-W-TERM-31 | landing | "Measured" and "Adaptive maintenance" for one feature | fixed |
| es-terms-X-ignia-web-03-1 | es terms | English email subject; a button quoted with another name | fixed |
| es-faq-X-ignia-web-03-1 | es FAQ | answers translated word for word | fixed |

**Open (Low)**: `not-a-page-U-OTHER-1` (an impossible weight answers HTTP 200; noindex), `privacy-U-HIER-3-1` (reordered, but
longer: the EEA section was added), `root-U-HIER-3-31` (the phone landing is still about 13 screens).

## Owner answers applied (2026-12-18), resolved

1. Gemini paid tier: Google doesn't use what Ignia sends to improve its products or train its models.
2. EU stays: legal basis per data type, consent for health data and how to withdraw it, rights, transfers. Arbitration
   doesn't apply to consumers in the EEA, the UK or Switzerland.
3. Age 16+ in both documents.
4. Contact by email only.
5. Audit log and feedback deleted after 2 years.
6. Account deletion revokes Apple, Oura, Google Drive and Dropbox. Microsoft has no way to do it: our key is deleted, and the
   text points to account.microsoft.com.
7. READ_STEPS and the iOS workout write: the text names only what the app reads and writes.
8. Cronometer licence claim dropped. "No offline mode, according to its staff (2019)" stays.
9. The policy describes the code; the store labels follow.
10. The Spanish legal text ships as written.

`docs/legal-inventory.md` §19 has the same list.

## Owner questions

1. **Gemini API age terms** bar apps "likely to be accessed by" people under 18. Ignia accepts 16+. Limit the AI features to
   18+, or get advice?
2. **EU and UK representative** (GDPR Art. 27): none is named. Appoint one?
3. **Consent for typed health data**: the policy rests on explicit consent, but no separate, recorded consent step was found in
   the app. Add one?
4. **Transfers**: the policy names the Data Privacy Framework or standard clauses; which one covers each provider was not
   checked.
5. **Feedback copies in the mailbox** are outside the 2-year deletion. Delete them too?
6. **Kilograms**: the calculators take pounds only. Add kg?

## Measured

Page length at 1440×900, captured → after fixes (worst language theme): calculator-result 1.74 → 1.41, es-calculator-result 1.83 → 1.40, protein-calculator-result 1.74 → 1.42, es-protein-calculator-result 1.83 → 1.40, calculator 1.38 → 1.37, es-calculator 1.42 → 1.35, support 1.47 → 1.43, es-support 1.48 → 1.42, download 1.39 → 1.47, es-download 1.49 → 1.48, status 1.38 → 1.37, app 1.20 → 1.19, not-a-page 1.17 → 1.16.
Every calculator variant, with a normal and a low-intake result: 1.40–1.49.
List pages (not counted): root 7.55 → 7.45, faq 1.68 → 2.06, macros-lose-180-lb 2.25 → 1.68, vs-myfitnesspal 2.96 → 2.87, vs-calai 2.41 → 2.34, changelog 2.96 → 2.76, privacy 10.17 → 11.66, terms 4.43 → 4.63.
Audits: axe 0 at capture and after the fixes. Reflow 320 and 200 %: 0. Every phone capture loads in both themes.
Lighthouse lab (mobile, local server), after fixes: `/` performance 39, LCP 8.5 s, CLS 0; `/calculator` performance 40, LCP 7.8 s, CLS 0; `/macros/lose/180-lb` performance 41, LCP 6.9 s, CLS 0; accessibility, best practices and SEO 100 on all three.
Performance is low because the PC was loaded, not because of these fixes: the W2 build (786ab7b1b) measured in turn on the same machine gave the same blocking time (landing 7.1 and 7.8 s before, 8.8 s after; calculator 6.7 and 7.9 s before, 7.9 s after; LCP 7.7-9.5 s on both). The comparison was cut short at the owner's request: two runs of the old build, one of the new. A difference under about 1 s cannot be ruled out, and no reliable performance number exists for this round.
Readability (advisory, builtin engine), after fixes: en Flesch 75.9, es Szigriszt-Pazos 75.0 (W2: 74.6 and 74.3).
Walkthroughs: every persona finished within budget, no failed question. Install: 1 tap from the landing, 2 from a comparison.

## Not checked

- The fixes were not judged again: machine checks and behaviour checks only.
- `/u/<slug>`, screen reader, a real phone, field Core Web Vitals, non-text contrast beyond axe, the store pages.
- Calibration: none exists for the web.
- The owner-decision code (revokes, 2-year deletion, age) is reported live by the owner's agent; it was not tested here.

## Departures and disclosures

- Both reviewers and the verify pass ran on one account with one model; no juror (owner).
- **Both reviewers saw W2's total (86.7) by accident**, in a commit title in `git log`. Neither opened a report. This round's
  commit titles carry no score.
- Two probes by Reviewer A failed on page loads while the PC was at full load and were repeated.
- The Sentry upload was a no-op on every build ("SENTRY_AUTH_TOKEN not set … skipping upload").
