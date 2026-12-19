# Round diff

Judged score change: +8.3

| State | Count |
|---|---|
| new | 2 |
| open | 1 |
| fixed | 19 |
| regressed | 0 |
| closed | 169 |
| metric regressions | 16 |

## New

- `ignia-web-calculator-M-LEN-1-2` Low: With a result shown both calculators are 1.74-1.83 screens at 1440x900.
- `ignia-web-privacy-U-HIER-3-1` Low: The rewritten policy is 11 screens at 1440 (5.4 in W1) and 20 on a phone (es 22), under the line "plain English". On a phone the 20-item contents fills the rest of the first screen, so nothing about your data is readable before the second. Features nobody has (AI weekly report, public profiles, cloud export "where available") get full paragraphs.

## Open

- `ignia-web-not-a-page-U-OTHER-1` Low: Partly fixed: an out-of-range macros URL (/macros/lose/1000-lb, en and es) answers HTTP 200 while showing "This page doesn’t exist".

## Fixed

- `ignia-web-app-M-LEN-1-1` Low: app is es-app@1440x900 1.56 screens long at the 1440x900 reference size
- `ignia-web-calculator-M-LEN-1-1` Low: calculator is 1.72 screens long at 1440x900 after the W1 fixes
- `ignia-web-calculator-U-OTHER-4` Low: Partly fixed: after a result, changing the weight to an out-of-range value (20) keeps the old card ("For 182.5 lb", 2,010 kcal) with no message, so the field and the result disagree.
- `ignia-web-download-M-LEN-1-1` Low: /download is 1.52 screens at 1440x900 (es 1.66), down from 1.77 (1.90): just over the limit.
- `ignia-web-es-vs-myfitnesspal-U-HIER-2-1` Low: At 390 the two store badges still stack at different widths (138 and 155 px), with a ragged right edge, on every /vs page (en too); /download shows them side by side at the same screen width.
- `ignia-web-legal-OQ-1` Advisory: Privacy/terms wording describes things that no longer exist (legal; not fixed by the round).
- `ignia-web-privacy-U-OTHER-1` Low: Privacy (5.4 screens) and terms (4.2) have an 'On this page' list only at the top; it scrolls away at 1440 where the left column is empty, and there is no way back up. Proposed rule: long prose pages keep their table of contents reachable.
- `ignia-web-protein-calculator-M-LEN-1-1` Low: The Spanish protein calculator is 1.57 screens at 1440x900 (en is now 1.46).
- `ignia-web-protein-calculator-U-HIER-3-1` Low: The protein calculator still asks for a goal and then explains that the goal does not change the protein target; the field and its two-line hint serve only the secondary figure.
- `ignia-web-season-U-OTHER-1` Low: During the New-Year window the hero Today capture is stamped "Fri, Dec 18" (and the Train shot "on 12/17") under "New year, 2027": a visitor on 15 January reads a dated, last-year screen. Proposed rule: in-season imagery shows no out-of-season date.
- `ignia-web-status-M-LEN-1-1` Low: status is es-status@1440x900 1.73, status@1440x900 1.72 screens long at the 1440x900 reference size
- `ignia-web-support-M-LEN-1-1` Low: /support is 1.72 screens at 1440x900 (es 1.88); it was 1.80 (1.85). More than a third of it is the footer.
- `ignia-web-transformations-OQ-1` Advisory: Transformations gallery is empty in production.
- `ignia-web-transformations-U-EMPTY-1` Low: The empty state still says profiles appear "when people choose to share their progress from the app" without saying how, and the new privacy policy says the app "doesn’t currently offer a way to create one": the two pages contradict each other. The page is hidden by owner decision, so few people see it.
- `ignia-web-vs-calai-OQ-1` Advisory: The Offline row awards Ignia the win because Cal AI's photo recognition "runs server-side, so it needs a connection", but Ignia's own photo scan is server-side (Gemini) too; it compares Ignia's offline search with Cal AI's photo feature.
- `ignia-web-vs-cronometer-OQ-1` Advisory: The structural claim that Cronometer "licenses its databases, and those licence terms do not permit storing them on your device, so it has no offline mode" is stated as fact but is not in the research source.
- `ignia-web-vs-loseit-OQ-1` Advisory: Lose It! rows assert things the research source does not cover (offline "Requires a connection", "Fasting timer: Not offered") and omit the one sourced difference: barcode moved to Premium (addendum 2026-11-19), which the MyFitnessPal page does show.
- `ignia-web-vs-macrofactor-OQ-1` Advisory: MacroFactor claims absent from the research source: "Requires a connection" (offline), "No-signup calculator: No", and "no ... fasting timer"; MacroFactor publishes free web calculators, so the calculator row may be wrong.
- `ignia-web-vs-myfitnesspal-OQ-1` Advisory: "68,500 brands", "380+ restaurant chains" and "Private-equity owned" are not in the research source (it has 20.5M+ foods only). (The es pages repeat every unsourced figure.)

## Metric regressions

- `ignia-web-en-light-changelog-1440x900-M-LEN-GROW-1` Low: en-light:changelog@1440x900 grew from 2.17 to 3.15 screens
- `ignia-web-en-light-privacy-1440x900-M-LEN-GROW-1` Low: en-light:privacy@1440x900 grew from 5.4 to 10.88 screens
- `ignia-web-en-light-terms-1440x900-M-LEN-GROW-1` Low: en-light:terms@1440x900 grew from 4.16 to 4.71 screens
- `ignia-web-en-light-changelog-390x844-M-LEN-GROW-1` Low: en-light:changelog@390x844 grew from 3.39 to 5.15 screens
- `ignia-web-en-light-privacy-390x844-M-LEN-GROW-1` Low: en-light:privacy@390x844 grew from 9.32 to 19.92 screens
- `ignia-web-en-light-terms-390x844-M-LEN-GROW-1` Low: en-light:terms@390x844 grew from 7.27 to 8.22 screens
- `ignia-web-es-dark-es-changelog-1440x900-M-LEN-GROW-1` Low: es-dark:es-changelog@1440x900 grew from 2.33 to 3.32 screens
- `ignia-web-es-dark-es-privacy-1440x900-M-LEN-GROW-1` Low: es-dark:es-privacy@1440x900 grew from 5.55 to 11.61 screens
- `ignia-web-es-dark-es-terms-1440x900-M-LEN-GROW-1` Low: es-dark:es-terms@1440x900 grew from 4.45 to 5.12 screens
- `ignia-web-es-dark-es-vs-cronometer-390x844-M-LEN-GROW-1` Low: es-dark:es-vs-cronometer@390x844 grew from 5.48 to 6.14 screens
- `ignia-web-es-dark-es-vs-loseit-390x844-M-LEN-GROW-1` Low: es-dark:es-vs-loseit@390x844 grew from 5.25 to 5.82 screens
- `ignia-web-es-dark-es-changelog-390x844-M-LEN-GROW-1` Low: es-dark:es-changelog@390x844 grew from 3.64 to 5.61 screens
- `ignia-web-es-dark-es-privacy-390x844-M-LEN-GROW-1` Low: es-dark:es-privacy@390x844 grew from 10.05 to 21.67 screens
- `ignia-web-es-dark-es-terms-390x844-M-LEN-GROW-1` Low: es-dark:es-terms@390x844 grew from 7.91 to 9.05 screens
- `ignia-web-es-dark-es-support-390x844-M-LEN-GROW-1` Low: es-dark:es-support@390x844 grew from 3.18 to 3.9 screens
- `ignia-web-es-dark-es-download-390x844-M-LEN-GROW-1` Low: es-dark:es-download@390x844 grew from 2.91 to 3.66 screens
