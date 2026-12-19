# Ignia: UX project file

> Written 2026-12-10 by the ux-review skill from `CLAUDE.md`, `UX_AUDIT.md` §S18–§S25,
> `docs/research/app-ux-standards.md`, `apps/mobile/.maestro/capture/ux-s25/` and `scripts/seed-demo-account.mjs`.
> The owner answered four questions on 2026-12-10 (capture account, Android, the recomp card, page length).
> Lines marked **(provisional)** are defaults taken the same day so round 1 can run; the owner may overrule any.

## Product

Ignia is a free, private kcal + protein tracker (Expo SDK 57 / React Native, `apps/mobile`), live on the App Store and
Google Play. A person logs meals several times a day (search, barcode, photo, Quick add, the dial), weighs in in the
morning, reads Trends and Body weekly, and logs gym sessions in Train. Measured maintenance (ADR-0024) and
protein-first plan ranges are the parts no competitor explains the same way. The web shell (`src/`) is marketing +
`/admin` only (ADR-0036) and is **out of scope** (provisional).

Platforms and packs: **ios 1.x** (every round, iPhone simulator), **android 1.x** (**full rounds only**, owner
2026-12-10: the OnePlus 8T over adb, S25's Android device; no emulator on the PC). Rules: `P-MOB-A1…A92`
(`rubric/packs/mobile-rules.md`, copied from this repo's `app-ux-standards.md`).
Languages: **en (default), es-PR, pt-BR**. Themes: **dark (leads, ADR-0014), light**.

## Scratch data (never real data)

- Captures and walkthroughs sign in as the capture account **`ux-test@ignia.fit`** (created 2026-12-10, owner's
  choice; the seeder's guard wants "test" in the address). Reseed before each round:
  `node scripts/seed-demo-account.mjs --email ux-test@ignia.fit --reset --any-hour` (production Firestore, that uid
  only). Its password: `C:\Users\gabri\.ignia\ux-capture-password` on the PC (`Z:/machines/SECRETS.md`); pass it
  unseen, `-e PASSWORD="$(cat …)"` inside the one command. `demo@` and `review@` (App Store) stay untouched.
- A state a check needs (a plan window, a trip, protein first) is written to the capture account only.
- One-off throwaway accounts (`delivered+<label>@resend.dev`, `test-mobile-web` skill) are deleted afterwards.
- Never: the owner's account, stph's, any real user's; no purchase, no store submission, no OTA from a round.

## Capture

- **Engine**: release build on an **iPhone 17 simulator (iOS 27.2) on the build Mac**, driven by Maestro:
  `mac run 'apps/mobile/.maestro/capture/ux-s25/run.sh <udid> <flow>.yaml -e EMAIL=… -e THEME=… -e LANG=…'`
  (`setup.yaml` first). Shots land in `~/ux-s25/shots/` on the Mac; `mac get` brings them back to
  `docs/ux/rounds/<n>/capture/` (git-ignored; provisional).
- **Gate**: the build Mac is the owner's wife's laptop. `mac status` / `mac run` exit **75** = she is using it → stop
  and tell the owner; no retry, no `-f`. No PC-screen windows are opened, so the desktop idle gate does not apply.
- **Default** (changed screens): en-dark + es-PR-light, the flows that hold the changed screens.
- **Full**: every flow in en light / en dark / es-PR / pt-BR, plus **AX5** (largest accessibility text) and a
  narrow device, iPhone SE (3rd gen) 375 × 667 pt (provisional). Android: OnePlus 8T over adb.
- Reference size: iPhone 17 (402 × 874 pt, 3×). Text scales: default, AX5.
- Names: `t-` tabs, `s-` sheets, `p-` settings pages, `r-` Train, `f-` first run, `g-`/`x-` gap and fix-up shots,
  `<vac>-` vacation mode (each flow's `takeScreenshot` lines).
- **Page length**: Maestro has no scroll metrics. Stand-in: each long screen is captured as numbered viewport shots
  (`t-trends-01…10`), and the count of viewports is the length measure (owner, 2026-12-10).

## Machine checks

| Check | Command |
|---|---|
| Tiles | `python checks/tile_screens.py <capture>/<combo> --viewport 1206x2622 --out <tiles>/<combo>` |
| Page length | `python checks/page_length.py --project ignia` over the viewport counts (stand-in above) |
| Contrast | palette pairs from `apps/mobile/src/theme.ts` (`palettes.dark`, `palettes.light`) → `python checks/contrast.py tokens pairs.json --project ignia`. `theme-contrast.test.ts` already pins the onFill/accent pairs: read its output first |
| Copy, parity | `python checks/readability.py apps/mobile/src/i18n/{en,es-PR,pt-BR}.ts --project ignia` (flat keys, `{var}`); the i18n parity test already fails a missing key |
| Accessibility tree | iOS: Xcode Accessibility Inspector audit on the simulator (S25 round 10, 29 surfaces); Android: `adb shell uiautomator dump` on the OnePlus (S25 TB-*) |
| Encoding | `grep -rn "â€\|Ã" apps/mobile/src/i18n` → 0 (the 2026-12-09 mojibake reached users; no test reads characters) |

## Screens

| Screen (capture) | Surface | Primary path | List page | Weight |
|---|---|---|---|---|
| Today (`t-today-*`) + hero, protein-first line, day-complete question | Today | yes | yes (diary) | 3 |
| Add sheet: dial, search, food detail, manual, Quick add, recipe, text (`s-add-*`, `s-dial`, `s-food-detail*`) | Logging | yes | yes | 3 |
| Barcode, photo scan (`s-barcode`, `s-scan*`) | Logging | yes | | 1.5 |
| Entry edit / menu (`s-entry-*`) | Logging | | | 1 |
| Weight, water, sleep, hunger, fast sheets (`s-weight`, `s-water`, …) | Today | | | 1 |
| History + past day (`history/*`) | History | | yes | 1 |
| Trends (`t-trends-*`) + glossary | Trends | | | 1.5 |
| Body (`t-body-*`) + measurement sheet | Body | | | 1 |
| Train: start, session, rest, RIR, finish (`r-session-*`, `r-finish*`) | Train | yes | | 1.5 |
| Train: templates, editor, library, exercise detail (`r-editor*`, `r-library`, …) | Train | | yes | 1 |
| Settings pages (`p-*`): Daily targets, Refine, Connected apps, Medication, Milestones, Feedback, … | Settings | | | 0.5 |
| First run: sign-up, goal, weight, body, activity, plan, first log, tour (`f-*`) | Onboarding | yes | | 2 |
| Vacation / trip mode (`<vac>-*`) | Plan states | | | 0.5 |
| Home-plan states: plan range, protein first, tape check-in (the admin-flagged recomp card is **out of scope**, owner 2026-12-10) | Plan states | | | 0.5 |

Changed-screen map (default mode): `apps/mobile/src/app/(app)/<tab>*` and `hooks/use<Tab>.ts` → that tab's screens;
`components/HeroRings.tsx`, `components/MealEntries.tsx` → Today; `components/train/**` → Train;
`app/history/**` → History; `app/settings/**` → the settings page; `i18n/*.ts` → the screens using the changed keys;
`src/theme.ts`, `lib/theme-context*` → every screen (contrast + both themes); `packages/core/src/**` → the screens that show the figure
(grep the export's callers).

## Personas and top tasks

Budgets are provisional (proposed from S24's measured tap counts).

| Persona | Task | Success state | Step budget |
|---|---|---|---|
| New user, no fitness vocabulary | Sign up → first meal logged | a row on Today, ring moved | 10 from the account created (Apple path ≈10 in all); email path 13, its 4 account steps are typing (owner, 2026-12-13) |
| Daily logger | Log a meal already saved (Quick add) | row on Today | 3 |
| Daily logger | Log a new food by search | row with kcal + protein | 5 |
| Daily logger | Log by barcode | row on Today | 4 |
| Daily logger | Morning weigh-in | weight on Body, trend updated | 3 |
| Weekly reader | Answer "am I on track?" from Trends | reads the weekly average against the target | 2 |
| Lifter | Start today's session, log a set, finish | session saved, next loads shown | 6 + 1 per set |
| es-PR reader | Any task above in Spanish | no English words left | same |
| VoiceOver / TalkBack user | Log a meal and hear the new total | total announced | (no budget; failures only) |

## Recorded decisions (not defects)

- Adherence-neutral colours and words: no red/green shaming, no praise for eating under target (UX_AUDIT §2; owner).
- Inside a plan range a day is "in range", never "over" (2026-12-09). Outside it (owner, 2026-12-11, `a264eaa11`):
  "N kcal under the 1,850 floor" / "N kcal over the 2,000 ceiling", calendar marks "under floor" / "over ceiling";
  protein on a range day with a minimum: "122 g minimum met" / "N g under the 122 g minimum"; Today's hero
  "7-day average N kcal · guide ≤ 1,950" (intake only, the logged days among the 7 before today).
- Measured maintenance is from logged intake and weigh-ins only; steps never reach it (ADR-0024).
- v1 is free: Pro surfaces are hidden by flag, not missing features (CLAUDE.md).
- There is no web logging app; a feature missing on the web is not a gap (ADR-0036).
- Mobile theming: dark leads; StyleSheet, not NativeWind (ADR-0012, ADR-0014).
- Milestones: no counts-to-go or encouragement beyond `milestones.nextStreak` (S25 r17, relaxed once by the owner).
- Rules relaxed or decided against in `UX_AUDIT.md` (`[-]` items) stay decided.

## Project rules (`X-ignia-nn`)

| ID | Severity | Rule | Criterion |
|---|---|---|---|
| X-ignia-01 | High | A figure shown on two screens is the same number (Today hero, History, Trends, Body, widget) | C1 |
| X-ignia-02 | Medium | No shaming or praise for intake: no "over"/"under" judgement inside a plan range, no red for a high day | C3 |
| X-ignia-03 | Medium | Every locale reads naturally: no English left in es-PR / pt-BR, no mojibake | C2 |
| X-ignia-04 | Medium | Every number carries its unit ("2,199 kcal", "40 g"), formatted for the locale | C2 |
| X-ignia-05 | Medium | A health claim or estimate says how it was made (measured / estimated / from a plan) | C3 |

All five are provisional, drawn from the decisions above; the owner may cut or re-rank.

## Reviewers

Default rounds: one reviewer (this session's account). Full rounds: Reviewer A on **ppe**, Reviewer B on **sss**,
same model and brief every round; split: **A** Today, Logging, History, First run; **B** Trends, Body, Train,
Settings, plan states. Juror: Claude Fable 5.2 (provisional, as Fieldweek). Usage gate before each agent (`usage-gate.ps1`).

## Calibration

Not built yet. Candidate anchors from S25 round 26 (each surface scored 9.08–9.13 on the old 10-point scale): Today
`t-today-01`, Trends `t-trends-01`, Train `r-session-01`, Settings `p-daily-targets`. Round 1 proposes their scores
on this rubric as an owner question; none are invented here.

## History

§S16–§S25 in `UX_AUDIT.md` (S18–S20 code-only, S21 first on-device, S25 rendered, 27 rounds, closed 2026-12-06 with
every surface ≥ 9.0 on its own 10-point rubric). **Round 1 under `docs/ux/rounds/1/` is the first on this rubric:
the score trend restarts there**; S25 scores are history, not comparable.

## Web (ignia.fit public site) — added 2026-12-18, all lines provisional unless marked owner

Owner, 2026-12-18: revamp the whole public site for Jan 1; review it with /ux-review in a loop until EVERY judged
criterion is above 9 (stricter than "clean"); agents on **sss only** (owner overrode the sss usage gate).

- **Platform / pack**: web 1.0.0 (`rubric/packs/web.md`, first pilot → its trend starts at round W1). Web rounds are
  numbered `docs/ux/rounds/web-<n>/` so they never mix with the mobile trend.
- **Scope**: the public shell: `/`, `/vs/<competitor>` (every one prerendered), `/calculator`, `/macros/...` (sample 3:
  one lose, one gain, one es), `/faq`, `/transformations`, `/changelog`, `/status`, `/privacy`, `/terms`, `/support`
  (and `support.html`/`download.html`/`open.html` if served), `/u/<slug>` (a public profile that exists; read-only),
  a retired route (`/app`), a 404. Spanish routes as the prerender emits them. **Out of scope**: `/admin`, admin-gate,
  auth-action (owner-only or token flows; nothing is signed in).
- **Scratch data**: none needed: public pages only, no sign-in, no form submits that write. Firestore reads are the
  public docs the pages already read (`public/stats`, `publicProfiles/{slug}`, `status/heartbeat`).
- **Capture engine**: prod build in the web-revamp worktree (`npm run build`), served through the real hosting config:
  `npx firebase serve --only hosting --port 5055` (test-web-ui skill). Then
  `node <skill>/checks/web_audit.mjs --base http://localhost:5055 --routes <list> --project ignia-web --out <dir>
  --list-pages <long pages> --primary /` with playwright + @axe-core/playwright installed in a scratch tools folder
  (NOT the repo lockfile). Tiles: `tile_screens.py --viewport 1440x900` and `390x844`.
- **Matrix**: default rounds en-light + es-PR-dark at both viewports; full rounds en/es-PR × light/dark × 1440/390,
  plus 200 % text and 320 px reflow, plus Lighthouse (lab) on `/`, `/calculator`, one `/macros` page.
- **Reference size** for M-LEN: 1440×900 (desktop); 390×844 lengths are reported in `metrics.json`, not counted (a
  phone page is always longer; judged under C5 instead). Provisional, lead W1 [owner].
- **List/landing pages** (M-LEN not flagged): `/`, `/vs/*`, `/faq`, `/changelog`, `/macros/*`, `/privacy`, `/terms`.
- **Weights**: landing 3 · calculator 2 · /vs 1.5 · /macros 1 · /faq 1 · /support 1 · /status 0.5 · /changelog 0.5 ·
  /transformations 0.5 · /privacy + /terms 0.5 · /u profile 0.5 · 404 + retired 0.5 · header/footer/nav (every page) 2.
- **Personas / top tasks**:
  | Persona | Task | Success | Budget |
  |---|---|---|---|
  | Visitor from a New-Year search, phone | Understand what Ignia is and install | store page opened from the right badge for their OS | 1 tap from the first screen |
  | Visitor comparing apps | From `/vs/myfitnesspal` know what differs and what is free | can state 3 differences, reaches install | 2 |
  | Calculator user | Get a kcal + protein number for themselves | number with unit and how it was made | 6 fields max |
  | es-PR visitor | Any of the above in Spanish | no English left | same |
  | Existing user | Delete my account / get support | delete-account instructions reached | 2 from `/` |
  | Keyboard / screen-reader user | Reach install and the calculator result | announced, focus visible | failures only |
- **Project rules (web)**:
  | ID | Severity | Rule | Criterion |
  |---|---|---|---|
  | X-ignia-web-01 | High | No invented social proof: no testimonials, ratings, user counts, logos or awards that are not real and sourced | C3 |
  | X-ignia-web-02 | Medium | Store badges go to the right store listing for the locale; both platforms always reachable | C6 |
  | X-ignia-web-03 | Medium | es-PR reads naturally, parity with en, no mojibake | C2 |
  | X-ignia-web-04 | Medium | Every number carries its unit and says how it was made (estimate vs measured) | C2/C3 |
  | X-ignia-web-05 | Medium | A seasonal (January) element never looks stale outside its window | C4 |
  | X-ignia-web-06 | High | Every app screenshot on the site matches the current app (owner, 2026-12-18: no stale images): captured from a build of `main` no older than the last UI change, recorded in `docs/ux/web-revamp-direction.md`; es-PR pages show es-PR screens | C3 |
- **Reviewers**: default = one reviewer on sss; full = two reviewers, both on sss (owner, 2026-12-18; same model and
  brief), split A: landing, header/footer, calculator, /macros, 404/retired; B: /vs, /faq, /support, /status,
  /changelog, /transformations, legal, /u. Verify pass on sss. Juror: skip (sss Fable at 97 %); disputes → owner.
- **Calibration**: none yet; round W1 proposes anchors as an owner question.
