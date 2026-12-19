# Ignia web UX round W1 (ignia.fit public site, full), 2026-12-18

Rubric core 1.0.0 · pack web 1.0.0 (first pilot) · judge Claude Opus 5.5: Reviewers A and B and the verify pass, all
on sss (owner overrode the usage gate; no juror) · capture Playwright + axe-core (`ux-tools/web/audit.mjs`, the
skill's `checks/web_audit.mjs` plus colour scheme, frozen clock, structure and keyboard checks) against `npm run build`
served by `firebase serve --only hosting` · commit `1b4bdeed2` (branch `web-revamp`).

**The score trend starts here**: first web round, first pilot of the web pack. Web rounds live in `rounds/web-<n>/`
and never mix with the mobile trend.

Matrix: en / es-PR × light / dark × 1440×900 / 390×844 (80 full-page captures, 698 tiles), 200 % text at 390 in
en-light and es-dark (40), 320×256 reflow + 200 % with 1.4.12 spacing on every route, keyboard walk on `/`,
`/calculator` and their es twins, the season band with the clock at 2026-12-28 and 2027-01-31 22:00, Lighthouse lab on
`/`, `/calculator`, `/macros/lose/180-lb`. Six persona walkthroughs on the live build (run by the two reviewers).

## Results

**Compliance**: 14 pass · **10 fail** · 5 not tested. Failed: N-FIGURE, A-2.5.3, A-1.4.4, A-3.2.3, A-3.2.4,
P-WEB-01, P-WEB-11, M-LEN-1, M-LEN-2, X-ignia-web-02/03/04.
**Judged score**: **78.4/100** (Reviewer A 78.5, Reviewer B 78.4; surface weights A 8.5 / B 5.5). Caps applied: C11
at 6 for A (A-2.5.3, Level A on the primary path); C1 at 6 for B (N-FIGURE); C2 at 6 for both (many Medium).
**Findings after verify**: **6 High · 43 Medium** · 64 Low · 8 owner questions (60 High/Medium checked: 47
confirmed, 7 downgraded, 5 dropped, 1 disputed).
**Fixed in this round**: 6 of 6 High, 43 of 43 Medium, 55 of 64 Low, plus 2 Medium the re-check found in the rebuilt
static pages and fixed. Open: 13 Low (9 carried, 4 new M-LEN-1 after the M-LEN-2 fixes), 7 owner questions.
**Gate**: not clean (6 High, 43 Medium at capture) · clean rounds in a row: 0 · non-clean in a row: 1 → round W2
re-captures and verifies every `fixed` finding.

## Compliance checklist

| Rule | Result | Screens | Finding |
|---|---|---|---|
| N-NAME, A-4.1.2 | pass | all (axe 0) | |
| N-CONTRAST, A-1.4.3 | pass | all, both themes (axe 0) | |
| N-COLOUR, A-1.4.1 | pass at capture | | the re-check's static-footer link (`support-A-1.4.1-1`) was introduced by a fix and fixed |
| N-LOC-1 | pass | 527 = 527 keys | |
| N-LOC-2 | pass | es FAQ loanwords downgraded to X-ignia-web-03 | |
| N-FIGURE | **fail** | /vs MFP + Cal AI (en, es): Cal AI "bought Dec 2025"; /download: iOS 16 | 5 High, fixed |
| N-KEY, A-2.1.1, A-2.4.7, P-WEB-05 | pass | keyboard walk: every stop has a ring, none hidden | machine A-2.4.11 dropped (heuristic) |
| P-WEB-02 skip link | pass | every page | |
| A-1.4.10, P-WEB-03 reflow 320 | pass | every route | |
| A-1.4.4, P-WEB-04 200 % text | **fail** | header overlapped at 200 %; fact strip; skip link | fixed; re-check: every page 390 px wide |
| A-2.5.3 label in name | **fail** | store badges | High, fixed |
| A-3.2.3 consistent navigation | **fail** | static /support, /download headers | fixed (same header and footer as the site) |
| A-3.2.4 consistent identification | **fail** | footer calculator labels | fixed |
| P-WEB-01 title, lang, landmarks | **fail** | `/` and /transformations titled "Ignia" | fixed |
| P-WEB-11 targets | **fail** | /macros breadcrumbs 32 px at 390 | fixed |
| P-WEB-10 dark finished | pass | | dropped finding |
| M-LEN-1 / M-LEN-2 | **fail** | calculator, protein, support, download (>2.0); status, transformations, app (>1.5) | M-LEN-2 fixed (now 1.64–1.90); M-LEN-1 open |
| X-ignia-web-01 social proof | pass | "120+ people" is live `public/stats.totalUsers` (verified accounts, floor 10, shown ≥100) | |
| X-ignia-web-02/03/04 | **fail** | English App Store badge on es pages; es calques; unsourced method/figures | fixed |
| X-ignia-web-05 season | pass | band 26 Dec–31 Jan; hero pill duplicated it | fixed (pill back to "Free") |
| X-ignia-web-06 screenshots | pass | es Train re-captured (548722267), es food search removed | |
| A-1.4.11 non-text contrast | not tested | | |
| P-WEB-06 Core Web Vitals | not tested (field) | lab: see Measured | |
| Screen reader, A-4.1.3 live | not tested | DOM read only | |
| /u/<slug> | not tested | Cloud Function rewrite, not servable locally | |
| A-3.3.x forms | pass | calculator: label, hint, error at field + summary | |

## Criteria

| # | Criterion | Weight | A | B | App | Held back by |
|---|---|---|---|---|---|---|
| C1 | System status | 8 | 8 | 6 | 7.2 | vs N-FIGURE ×4, download-N-FIGURE-1, calculator-U-WALK-4-1 |
| C2 | Plain words & copy | 8 | 6 | 6 | 6.0 | es X-03 ×5, W-TERM ×7, W-JARGON ×2, calculator-W-UNIT-1 |
| C3 | Control, freedom, undo | 8 | 7 | 9.5 | 8.0 | calculator-X-04-1, macros-X-04-1, vs-loseit-X-04-1 |
| C4 | Platform consistency | 8 | 9 | 8 | 8.6 | support-A-3.2.3-1, season-U-OTHER-1 |
| C5 | Recognition & IA | 10 | 8 | 7 | 7.6 | M-LEN-2 ×4, vs-myfitnesspal-U-WALK-2-1, U-IA-3 ×5 |
| C6 | Efficiency | 8 | 8 | 8 | 8.0 | es-X-02-1, es-download-X-02-1 |
| C7 | Hierarchy & minimalism | 7 | 8 | 8 | 8.0 | ~20 Low (U-HIER-2/3) |
| C8 | Errors & dialogs | 8 | 9 | 7 | 8.2 | privacy-U-ERR-1, status-U-ERR-1 |
| C9 | Empty, loading, first run | 6 | 10 | 9 | 9.6 | transformations-U-EMPTY-1 (Low) |
| C10 | Keyboard & focus | 8 | 10 | 10 | 10 | — |
| C11 | Names & structure | 8 | 6 | 8 | 6.8 | root-A-2.5.3-1 (cap), transformations-P-WEB-01-1 |
| C12 | Contrast, themes, scaling | 13 | 6.5 | 8 | 7.1 | header-A-1.4.4-1/2, root-A-1.4.4-1, faq-A-1.4.4-1, macros-P-WEB-11-1 |

Scores are the reviewers' after the verify pass (B's C9, C6 and C12 rose where findings were dropped or downgraded).

## Findings

All 132 lines are in `findings.jsonl` (state per finding; `note` says how it was fixed or why not). Highs:

| ID | Rule | Screen | Summary | State |
|---|---|---|---|---|
| ignia-web-root-A-2.5.3-1 | A-2.5.3 | every page with badges | badge alt "Download Ignia on the App Store" lacked the visible words | fixed: alts are the badge words, en and es |
| ignia-web-{,es-}vs-{myfitnesspal,calai}-N-FIGURE-1 | N-FIGURE | /vs ×4 | "MyFitnessPal acquired Cal AI in December 2025", "15 million downloads" | fixed: "reported March 2026, not confirmed on either company's site" (scan addendum 2026-11-19); download count removed |
| ignia-web-download-N-FIGURE-1 | N-FIGURE | /download | "Requires iOS 16"; the app needs 16.4 | fixed (text + JSON-LD) |

Medium themes, all fixed: the English App Store badge on Spanish pages (Apple's official ES-MX artwork from Apple's
marketing toolbox, and the official US artwork replaces the redrawn English one); es-PR calques and Spanglish in the
FAQ, /macros, /vs and calculator ("trackea", "cut", "coaching", "meta" for both goal and number, "coach" vs the app's
"Asesor"); stale Settings paths on /support and /download; calculator pages claiming Mifflin-St Jeor and "doesn't
track carbs"; the result off-screen on phones after Calculate; /vs first screen not saying how Ignia differs (a
three-item strip now); one term for measured maintenance; dated source note on /vs; the status page calling the
visitor's own failed read an "Outage"; the privacy delete card telling visitors to sign in on the web; 200 % text
overlaps; static support/download pages with their own header and footer.

## Owner questions

1. Privacy and terms text describes things that no longer exist ("download CSV from the dashboard", "Privacy →
   Delete account", "use the button below", "coach de IA"). Legal wording was out of scope: rewrite? (legal-OQ-1)
2. /transformations has 0 public profiles in production: keep the page, its footer link and sitemap entry live, or
   hide them until there are profiles? (transformations-OQ-1)
3. /vs claims not in `competitive-feature-scan.md`: MFP "68,500 brands", "380+ chains", "private-equity owned";
   MacroFactor/Lose It! offline, fasting and calculator rows; Cronometer's licence/offline reason. Source or drop?
   (vs-*-OQ-1)
4. Cal AI offline row: Ignia's photo scan also needs a connection; compare like with like? (vs-calai-OQ-1)
5. In season (26 Dec–31 Jan) the hero Today capture is stamped "Fri, Dec 18": re-capture with a neutral date before
   26 Dec? (season-U-OTHER-1)
6. Reference size for M-LEN on the web: this round used 1440×900 (390 lengths reported, not counted). Keep?
7. Calibration: none exists for the web; propose `/` hero, `/calculator` and `/vs/myfitnesspal` at 1440 en-light as
   anchors once W2 scores them.

## Measured

Page length at 1440×900, captured → after fixes: calculator 2.19 → 1.72, protein-calculator 2.25 → 1.72, support
2.60 → 1.80 (es 1.85), download 2.25 → 1.77 (es 1.90), status 1.72 → 1.64, transformations 1.54 → 1.36, app 1.56
→ 1.49 (es 1.52), not-a-page 1.35 → 1.39. List/landing pages (not counted): `/` 8.0, /vs 2.9–3.4, privacy 5.4,
terms 4.2, changelog 2.2 → 3.5 (two months added), faq 2.1 → 2.0, macros 2.5–2.7. The site-map footer is ~540 px of
every page; it is the crawl graph (prerender-seo.mjs), so it stays.
Audits: axe 0 errors on every route, both themes, both languages (capture and re-check). Reflow 320: 0. 200 % text:
the captured SPA pages were 412–452 px wide (header, skip link, footer words, FAQ grid, buttons); re-check 390 on
every page. Keyboard: every stop shows the 2 px ember ring.
Lighthouse lab (mobile, local server), after fixes: `/` perf 65, a11y/BP/SEO 100, LCP 5.9 s, CLS 0.013; `/calculator`
76, CLS 0 (was **1.0**: the static footer jumped when the deferred page rendered; the route placeholder now holds a
screen); `/macros/lose/180-lb` 78, CLS 0 (was 1.0). LCP 4.4–5.9 s is a lab flag (P-WEB-06 is field data).
Readability (advisory, builtin engine): en Flesch 71.0, es Szigriszt-Pazos 72.2.
Walkthroughs: every persona finished within budget; failures were U-WALK-4 (calculator result off-screen, en and es)
and U-WALK-2 (/vs first screen), both fixed.

## Known items from the revamp

1. Apple badge on es pages: fixed with Apple's official ES-MX badge (toolbox.marketingtools.apple.com).
2. Public changelog: brought to December 2026 in en and es-PR, user-facing only, month headings throughout.
3. /vs Cal AI date: now matches the scan and its hedge.
4. `calculator_cta_signup`: nothing in `functions/`, `/admin`, `scripts/` or docs reads it; not restored (a GA4
   report outside the repo could; the owner would know).
5. "120+ people": live from `public/stats.totalUsers` (verified accounts), kept.
6. Long pages: list/landing pages marked in `ux-project.md`; calculator, support, download, status shortened.
7. es food search: dropped from Spanish pages (`add-food-search` English dark only).
8. es Train: re-captured by the owner (548722267) and wired in; provenance in `web-revamp-direction.md`.

Also in this round (owner-approved): `/download` and `/es/download` send phones to their store with the flyer's
campaign (App Store `pt=117931002&ct=<campaign>`, Play `referrer=utm_*`); `public/js/store-link-v1.mjs`, spec
`src/app/utils/store-link.spec.ts`, behaviour in `web-revamp-direction.md` § Download page.

## Before / after

Not rated this round: W2 re-captures the matrix and the reviewers verify each `fixed` finding against new tiles.

## Not checked

- `/u/<slug>`: a Cloud Function rewrite, not servable by `firebase serve` (the local SPA fallback breaks).
- Screen reader (VoiceOver/NVDA); live-region behaviour judged from the DOM.
- A-1.4.11 non-text contrast beyond what axe covers; P-WEB-06 field data (lab only).
- Fixes were re-checked by machine only (axe, lengths, 200 %, reflow, Lighthouse), not re-judged: W2 does that.
- en-dark / es-light main captures were not re-run after the fixes (en-light + es-dark were).
- Calibration screens: none exist for the web yet.
- Reviewer budgets: B read privacy/terms tiles for layout only and skipped some second tiles in en-dark/es-light;
  A judged the landing below the fold from live re-captures because the capture script's reveal-on-scroll left
  tiles blank (fixed in the script for W2).
