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
