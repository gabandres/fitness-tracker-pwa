/**
 * @macrolog/core — the shared, framework-free brain consumed by both the
 * Angular PWA and the Expo app. Domain types + pure math only; NO Firestore
 * SDK, NO Angular, NO React. See docs/adr/0012.
 *
 * **The sections below mirror CONTEXT.md's headings**, so a reader who knows
 * the glossary can find the module and a reader who finds the module can look
 * up the term. They are the only structure this surface has: one flat namespace
 * that an import from '@macrolog/core' autocompletes to all of. Keep a new
 * module under the heading its concept lives under in CONTEXT.md, and add the
 * term there if it has none — a module whose name means nothing in the glossary
 * is a module nobody will find twice.
 *
 * (A symbol count used to live in this line. It said ~430 when the real figure
 * had drifted past 590, so it is gone rather than re-stated: nobody updates a
 * number that no test can fail on, and a stale one is worse than none.)
 *
 * This barrel has TWO tiers, and the difference is load-bearing:
 *  - `export *` (74 modules) — the whole module is reachable from
 *    '@macrolog/core', and it needs no subpath entry in package.json.
 *  - curated `export { … }` (13 modules: cardio, cluster-groups, csv-export,
 *    health-workouts, oura-daily, oura-scopes, oura-workouts,
 *    restaurant-chains, source-axes, usda-search, workout, workout-mappers,
 *    workout-session) — only the listed names come through, because the rest
 *    are colliding type names. The withheld half has no barrel path, so those
 *    13 are the ones package.json republishes as deep subpaths.
 *
 * That list in package.json `exports` is now EXPLICIT, not a `"./*"` wildcard:
 * a deep import of any other module fails to resolve. Adding a module here as
 * `export *` needs no packaging change; adding it as a curated block does.
 */

// ─────────────────────────── Foundations ───────────────────────────
export * from './types';
export * from './unit-system';
export * from './date';
export * from './day-boundary';
// Which document could hold the MANUAL twin of a night an importer is filing.
// Foundation-level because it is a consequence of `day-boundary`, not of sleep:
// the manual writer buckets by the user's day and every importer buckets by the
// calendar wake day, so the two disagree in a window (issue #80).
export * from './sleep-night';
export * from './tier-limits';
// Completed fasts (ADR-0032, #97). Foundation-level for the same reason
// `sleep-night` is: it is a consequence of `day-boundary`, not of any one
// screen. Two functions that must not collapse into one — `completedFastHours`
// attributes a fast to the day it ENDED (the headline, one fast on exactly one
// day), `fastingOverlapHours` intersects it with the day (the calendar, an
// overnight fast marks both). Neither is called "fasting hours" on purpose.
export * from './fasting-history';
// The fourteen-day water window (#115 §3). Sits beside `fasting-history` rather
// than under Logging because it is the same kind of thing: a per-day scalar
// read back as a window, owning no goal and asserting no target.
export * from './water-history';


// ──────────────────────────── Logging ────────────────────────────
// One row of intake (`DailyLog`) and the shapes around it: the per-day rollup,
// the write-time meal-slot default, the entry-form draft, presets, My Foods.
export * from './day-summary';
// Sleep against intake (ADR-0033) — the Trends card's whole arithmetic, and
// the gates that decide whether it is allowed to say anything. Nothing here is
// read by `dailyTargets`, `tdee` or `weekly-insights`, and
// `sleep-target-independence.test.ts` fails the build if that changes.
export * from './sleep-intake';
// Evening hunger (0–10 per day): the reader, the 7-day average and the rule
// threshold Trends prints. Display only — nothing reads it into a target.
export * from './evening-hunger';
// Complete day (2026-10-24): the "Day fully logged?" reader and the rule that
// decides which days' intake the measured maintenance fit may use.
export * from './complete-day';
export * from './travel';
export * from './travel-plan';
export * from './travel-volume';
export * from './reentry';
export * from './home-plan';
// Protein-first mode (2026-11-20): Today leads with protein, calories are a range.
export * from './protein-first';
export * from './medication';
export * from './meal-slots';
export * from './meal-draft';
export * from './meal-preset';
// My Foods library helpers (ADR-0013). Types (CustomFood, FoodSource,
// ServingUnit) live in ./types; these are the pure scaling helpers.
export * from './custom-food';

// ──────────────────── Time windows over logs ────────────────────
// The windows every screen takes over logs and weights, named once. ADR-0004
// gave the Angular app typed windows; the Expo app was built afterwards and
// inherited none of it, so `400` was declared in three hooks and had already
// drifted into a bare literal in a fourth. Builders take `now` explicitly.
export * from './log-window';

// ────────────────────────── Aggregations ──────────────────────────
export * from './weekly-insights';
export * from './weekly-summary';
export * from './weekly-budget';
export * from './streak';
// The retrospective record (#108/#109/#110). A NARROWING of `UX_AUDIT.md` §S12's
// rejection of gamification, not a reversal of it: a record of what already
// happened is permitted, a mechanism applying forward pressure is not. The
// module cannot express "distance to the next one" — there is no such export and
// `milestones.test.ts` fails the build if one appears.
export * from './milestones';
export * from './share-card';

// ─────────────────── Targets + derivations ───────────────────
// The TDEE → calorie-target → protein-target chain. `dailyTargets` in
// ./targets is the one entry point both frontends derive from; change the
// target math there, not per-frontend.
export * from './macro-heuristic';
export * from './tdee';
// Sanity bands for the four Mifflin-St Jeor profile inputs, named once so the
// two screens that collect them and the rules that validate them cannot drift.
export * from './profile-bounds';
// The FIRST calorie number a user ever sees. Mifflin-St Jeor when onboarding
// collected sex/height/age/activity, `computeKcal` when it could not — the
// heuristic alone was biased by sex by up to 27% (UX_AUDIT F1/F2).
export * from './onboarding-seed';
export * from './onboarding-preview';
// Activity-informed activity-level correction (docs/activity-informed-tdee-spec.md).
// Imported Health activeKcal CORRECTS the self-reported activityLevel bucket
// via a suggestion the user confirms; it never enters calculateTdee's
// arithmetic (measured mode already contains every training calorie). Pure —
// the window read + decline memory are mobile-side adapters.
export * from './activity-level';
export * from './targets';
// Adaptive-TDEE recalibration digest (v1.1 retention loop). Read-only over
// calculateTdee/dailyTargets — turns the silent measured-mode adaptation into
// a surfaceable "your real burn shifted" digest. No production target-math
// change; the ack state is persisted per-device by each frontend.
export * from './tdee-recalibration';
// The Today "maintenance" line — intake read against measured burn rather than
// against the target. Presentation gate only; invents no math. Null unless the
// TDEE is genuinely measured, so a formula/seed guess never appears on Today
// dressed as an observation.
export * from './maintenance-view';
export * from './maintenance-display';
// How far a NOT-yet-measured account is from its first measured burn — the
// Today hero's footer before `maintenanceView` has anything to show. Same
// contract: presentation gate over the estimator's own thresholds, no math.
export * from './measurement-progress';
// The logging record read backwards (retention levers 5, 7, 9): week count,
// missed days, the day-7 "so far" readout. Never a forward count.
export * from './logging-record';
// Last week read back on Monday (2026-12-18): a record, built on lever 9's helpers.
export * from './weekly-review';
// The maintenance estimate's history (a per-day replay of calculateTdee, no
// new math) and the weight trend line — the two lines Trends draws.
export * from './tdee-series';
// What a chosen pace actually delivers once calorieFloor clamps the target.
// Same shape as maintenance-view: a reading over calculateTdee's own
// arithmetic, no target math changed. Exists because the pace control is a
// promise the app is free to break silently — 0.9 lb/wk against a floor 20
// kcal under maintenance really ships 0.04.
export * from './pace-reality';

// ──────────────────────────── Body ────────────────────────────
export * from './body-fat';
export * from './body-composition';
export * from './composition-maintenance';
export * from './recomp-signal';
export * from './weight-projection';
// Trend weight (EWMA, gap-aware) — the Body headline, its long-range chart,
// the "trend moved" receipt and the trend milestone. See the header for why
// it is not the projection's fitted line.
export * from './weight-trend';
// The one sentence a weight chart leads with (S25 TB-4).
export * from './weight-pace';
// Bodyweight sanity rules (shared by both frontends — logger, workout-finish
// mirror, store backstop). Distinct from ./macro-heuristic's CALC_WEIGHT_*
// input range; see the header of ./weight-bounds.
export * from './set-load-bounds';
export * from './rest-after-set';
export * from './activation-validity';
export * from './set-structure';
export * from './macro-energy-check';
export * from './weight-bounds';
// Body weight in the unit the user reads and types, over a store that is always
// POUNDS. Display/input seam only — see the header for why the model never
// learns kilograms exist (UX_AUDIT F3).
export * from './body-weight-units';
export * from './body-measure-units';
// A number and its unit as one unbreakable word (S25 AX-13).
export * from './unit-text';
// A database food name as a person writes it — display only (S25 r4 ADD-4).
export * from './food-display-name';
// The portion a one-tap add logs: meal-sized for a meat or main (S25 r5 SRCH-1).
export * from './default-portion';
// Per-field tape-measurement bands, in inches. One shared 0–200 range could
// not tell a 15in chest from a 15in neck; these can.
export * from './measurement-bounds';
// Health Sync Phase 1 — pure mapping layer (weight two-way). Types + lb↔kg +
// same-day dedup + conflict policy shared by the iOS/Android health adapters
// (apps/mobile/src/lib/health.ts). No native imports; the adapter + settings
// wiring are gated on the EAS dev build. See STATUS.md §2.
export * from './health-mapping';

// ──────────────────── Workout (Train tab) ────────────────────
// NOTE: workout.ts TYPES are intentionally NOT re-exported here — the PWA's
// utils shims do `export * from '@macrolog/core'` and already define their own
// WorkoutSet/LogStyle/etc. in models/workout.ts, so barrel-exporting these
// names would clash. The pure functions below need the types only in their
// signatures (structural typing covers call sites in both apps). That is why
// this section is the one place `export {}` outnumbers `export *`.
export * from './plate-math';
// Lifted load in the unit the user TRAINS in, over a pound store. Separate
// from body weight on purpose: the bar, the plates and the step are all
// different objects per unit, so plate math is solved in the display unit
// rather than solved in pounds and converted (UX_AUDIT F3).
export * from './load-units';
export * from './warmup';
// Mobility dose guardrail (ADR-0028). The single implementable consequence of
// the stretching research: a pure predicate over a template's ordered
// `exercises[]`, flagging mobility prescribed above 60 s before the first
// working exercise. It warns, never caps, and a mobility-only session has no
// `pre` position at all so it produces nothing.
export * from './mobility';
export * from './workout-progression';
// The progression engine: validity gate → activation-only progression →
// increment check → stall diagnosis, plus the weekly CLUSTER count. Sits
// beside ./workout-progression (double progression for straight sets) rather
// than inside it: the engine is a property of the cluster protocol and says
// nothing about a straight-set lift.
export * from './progression-engine';
export * from './weekly-cluster-audit';
export * from './progression-apply';
export * from './template-structure';
// Supersets (2026-10-11): grouping, the alternating flow, guardrails, the
// context-change baseline, drafts, and the "is it working" report.
export * from './superset';
export * from './session-pause';
export * from './session-idle';
export * from './gym-busy';
export * from './gym-units';
export * from './row-options';
export * from './deload';
export * from './load-flags';
export * from './superset-context';
export * from './load-source';
export * from './session-call';
export * from './superset-report';
// Program v2 (2026-10-11): versioned program drafts, side tracks and the
// cluster-count rule, fractional weekly volume, and the duration estimate.
export * from './program';
export * from './side-tracks';
export * from './volume-credits';
export * from './session-duration';
// Function-only export (the ./workout types stay un-barreled — see note above).
export { normalizeClusterGroups, setRowLabels } from './cluster-groups';
// Finish-boundary guard: fill a logged set's missing load from its siblings
// (both apps — ADR-0012). Function-only, so the ./workout types stay un-barreled.
export { fillMissingClusterLoads } from './workout';
// Set/exercise validation shared by both loggers — same function-only rule as
// above, so the ./workout types stay un-barreled.
export {
  MUSCLE_GROUPS,
  RIR_MAX,
  RIR_MIN,
  clampRir,
  exerciseNameKey,
  findDuplicateExercise,
} from './workout';
// The in-progress session's edit rules as data: one pure reducer over a closed
// SessionAction union, replacing seven mobile hook callbacks whose differing
// write behaviour lived only in their doc comments. Function-only export, so
// the ./workout types stay un-barreled; both apps' structurally identical
// session shapes pass through it without a cast.
export {
  type SessionAction,
  applySessionAction,
  newCardioBlock,
  newCluster,
  newWorkoutSet,
} from './workout-session';
// Workout doc → domain read mappers (both adapters — arch review E).
// Function-only export; the ./workout types they return stay un-barreled and
// each frontend assigns the result to its own structurally-identical type.
export { toWorkoutExercise, toWorkoutTemplate, toWorkoutSession } from './workout-mappers';
// Shipped Train starter content (library + templates + es-PR maps + resolvers).
// Exported names are seed-specific (Seed*, EXERCISE_LIBRARY, seed*) — no clash
// with the intentionally-un-barreled ./workout types.
export * from './locales';
export * from './workout-seed';
export * from './seed-display';
// Session- and screen-level Train derivations (idle hero, sparkline series,
// summary counts, PR crossing). The layer above ./workout-progression; both
// Train tabs read these instead of hand-mirroring them, which is how the two
// apps came to disagree about the user's heaviest lift.
export * from './train-view';
// What to train NEXT, what you did LAST time, and what a declared structure
// scaffolds — the questions the Train UI asks that had no answer here, so each
// frontend was about to answer them in a renderer. Sibling of ./train-view.
export * from './train-plan';

// ──────────────────── Cardio (ADR-0025) ────────────────────
// Same un-barreled rule as ./workout above, for the same reason: both
// frontends keep their own structurally-identical CardioBlock next to their
// Firestore code, so barrel-exporting the TYPES here would collide with the
// PWA's `export *` shims the moment the web grows a copy. The types are
// reachable at `@macrolog/core/cardio`; only values come through the barrel.
export {
  CARDIO_DISTANCE_MAX_M,
  CARDIO_DURATION_MAX_SEC,
  CARDIO_KCAL_MAX,
  CARDIO_MODALITIES,
  CARDIO_RATE_STYLE,
  HR_MAX,
  HR_MIN,
  RPE_MAX,
  RPE_MIN,
  clampCardioDurationSec,
  clampCardioKcal,
  clampDistanceM,
  clampHr,
  clampRpe,
  isLoggedCardioBlock,
  // The energy seam: a finished session's marker log is ZERO calories however
  // much the ring reported (ADR-0026 decision 5). Both write paths call this
  // rather than an inline literal, so the one place a cardio calorie could
  // cross into the estimator is named and tested.
  WORKOUT_MARKER_KCAL,
  workoutMarkerEntry,
  isWorkoutMarkerRow,
  // Zone 2 (Program v2, 2026-10-11): the HR band and the two flags.
  ZONE2_BAND,
  ZONE2_RPE_MAX,
  hrBand,
  isZone2,
  zone2Check,
  zone2MissingRpe,
  // Program v2.1 (2026-10-15): "Above Zone 2" and the Trends in-band count.
  isAboveZone2,
  zone2Summary,
} from './cardio';
// Health WORKOUTS — the event-stream sibling of ./health-mapping's daily
// scalars (ADR-0026). Modality + provider normalization, import filtering and
// the suggest-never-merge dedup. Function-only, so the ./cardio types stay
// un-barreled; `HealthWorkout` is at `@macrolog/core/health-workouts`.
export {
  OVERLAP_MERGE_THRESHOLD,
  humanizeActivityType,
  importableWorkouts,
  looksLikeSameEffort,
  mergeImportedBlocks,
  normalizeProvider,
  overlapRatio,
  blockSpan,
  toCardioBlockFromHealth,
  toCardioModality,
  workoutDurationSec,
  // 2026-10-20: which session an import belongs to, and the Zone 2 merge.
  SESSION_WINDOW_SLACK_MS,
  ZONE2_MERGE_TOLERANCE,
  inSessionWindow,
  fillMergedHr,
  mergeIntoZone2,
  sessionWindow,
  watchWorkoutName,
  zone2MergeIndex,
} from './health-workouts';
// Oura Cloud API — the SECOND cardio import transport (issue #72, ADR-0026
// Amendment 2). Parse-only: it turns Oura's wire shape into the same
// `HealthWorkout` the health-store path produces, so there is one mapper and
// two readers. The fetch itself is server-side (the refresh token is denied to
// clients); this half is pure so it can be tested without the one ring.
// Function-only, matching ./health-workouts — `OuraWorkout` is at
// `@macrolog/core/oura-workouts`.
export { parseOuraWorkouts, toHealthWorkout, ouraDateParam } from './oura-workouts';
// Cardio derivations — weekly roll-up, per-block summary cells, distance/pace
// formatting. A SIBLING of ./train-view and never an edit to it: the strength
// derivations walk session.exercises and must keep walking only that.
export * from './cardio-view';

// ──────────────────── Food-resolution pipeline ────────────────────
// Barcode / label / text / photo → an editable macro draft → a CustomFood.
// Every arm is pure; the fetch, the camera and the OCR are per-frontend
// adapters. See ADR-0013.
//
// Is a food's nutrition data believable? Atwater reconciliation + range sanity,
// plus the source-trust buckets both the ranking and the UI badge read. Pure —
// the Cloud Functions filter with it and the clients label with it.
// MIRRORED, not imported, by functions/src/food-plausibility.ts; the two are
// held identical by functions/test/food-plausibility-parity.spec.ts.
export * from './food-plausibility';
// Food-search wire module (searchFoods / getFoodDetail): shared types +
// normalize + serving-sort + a transport-injected client. Both frontends'
// callable adapters plug in via makeFoodSearch. Wire-compatible with
// functions/src/food-search.ts (separate project).
export * from './food-search';
// Open Food Facts product resolution (ADR-0013 barcode path): OFF payload →
// single-basis ResolvedProduct + the barcode-keyed save context. Pure; each
// frontend keeps its own fetch and scanner adapter. Distinct from the cached
// server search path in functions/src/food-search.ts — see the file header.
export * from './off-product';
// Nutrition Facts panel parser (ADR-0013 phase 3): OCR label text → editable
// grams-first draft. Native OCR is a per-frontend adapter; the parse is pure.
export * from './nutrition-label';
// Recipe-URL import (v1.1): schema.org/Recipe JSON-LD → editable per-serving
// draft. Pure extract + normalize; the HTML fetch is a per-frontend adapter
// (mobile direct fetch, web CF proxy — no CORS in RN).
export * from './recipe-import';
// Natural-language meal parser (ADR-0013 text modality): free-text utterance →
// macro-free {qty,unit,food}[] + a resolver that scales database servings. The
// voice/text input adapter is per-frontend; the decomposition + scaling is pure.
export * from './meal-utterance';
export * from './food-aliases';
export * from './meal-repeat';
export * from './speech-locale';
// Meal-photo scan types + macro helpers (ADR-0015). Pure; the CF + both apps
// share these. The scan itself (camera + Gemini) is a per-frontend/CF adapter.
// Deliberately de-emphasized against the pipeline above — meal-photo guessing
// has a ~26–36% error floor.
export * from './photo-scan';

// ────────────────────── Firestore codecs ──────────────────────
// Shared Firestore write-path pruner (both frontends' ledger adapters).
// Date-guard is built in; each edge injects its Timestamp predicate.
export * from './prune-undefined';
// Shared Firestore READ-path mappers (doc → domain), the read-path twin of
// prune-undefined. Structural Timestamp → Date (no firebase import); both
// frontends' adapters map here. Workout mappers are in ./workout-mappers above.
export * from './firestore-mappers';
// Shared Firestore WRITE-path serializers (domain → doc), the twin of the
// mappers above. Also pure, but a write must PRODUCE SDK values, so each edge
// injects Timestamp/deleteField through a DocCodec. Adapters keep their I/O.
export * from './firestore-writers';
// Readers for the four per-day scalar collections (weights, water, sleep,
// activity). The shaped collections go through firestore-mappers above; these
// four are one number per day and used to be re-read inline at every call
// site, legacy `ml` branch and all.
export * from './daily-scalars';
export * from './steps';

// ─────────────────────────── AI surfaces ───────────────────────────
// Wire format + renderer of the two text-generation callables. The app sends
// numbers-only context; the server (which carries a byte-identical copy of
// this module) validates it and renders every word of the prompt.
export * from './ai-prompt-wire';
// AI-coach context builder (ADR-0012/0013): turns logs + TDEE into the wire
// context the app POSTs to consultationStream.
export * from './coach-prompt';
// Shared SSE frame parser (coach stream) — used by both frontends' readers.
export * from './sse';
// Shared Pro weekly-report prompt builder (both frontends → generateWeeklyReport).
export * from './weekly-report-prompt';

// ───────────────── Platform surfaces (outside the app) ─────────────────
// Retention nudge planner (ADR-0015). Pure; the expo-notifications layer is a
// dumb adapter over what this returns.
export * from './reminder-plan';
export * from './target-history';
export * from './maintenance-mode';
// Home-screen widget snapshot contract (apps/mobile/WIDGET.md). A widget
// can't hold our onSnapshot listeners, so the app writes a blob to shared
// storage and the widget renders it: build (app side) + parse/view (widget
// side) both live here. Android calls these directly; the iOS SwiftUI timeline
// mirrors them in Swift against these tests. Storage + reload are adapters.
export * from './widget-snapshot';
// Quick-add: logging a preset from outside the app — widget button, Quick
// Settings tile, iOS App Intent (ADR-0020). Slot resolution, the row that gets
// written, the offline queue and the pre-minted ledger id. Pure; the storage
// and the platform trigger are adapters.
export * from './quick-add';
// Product analytics: the closed event catalogue, the per-user-per-day doc id
// and the pure buffering/clamping both frontends flush through. No transport
// here — each app writes it with its own SDK, like every other document.
export * from './usage-events';

// ────────────────────── Import / export ──────────────────────
// Shared CSV export serializer (both apps). buildCsv + ExportData are unique
// names; the ./workout types it consumes stay un-barreled (see note above).
export { buildCsv, type ExportData } from './csv-export';
// Which templates make up the rotation (Train's volume sheet + the export).
export * from './rotation-templates';
// The mid-session calibration prompt: set 1 overshot a new straight row.
export * from './calibration-raise';
// RIR required on the last working set of a straight rir1/rir2 lift.
export * from './rir-required';
// Same reps on every set, no RIR, two sessions running (straight lifts).
export * from './flat-reps';
// Switcher CSV import parser (MFP / Lose It! / Cronometer), pure + shared.
export * from './import-csv';
export * from './workout-import';

// On-device USDA food search: the ranking `searchFoods` runs server-side, run
// instead inside the app against the compact index built by
// `scripts/build-food-index.mjs`. Exported NARROWLY on purpose — the module's
// `words`/`stem`/`normalizeQuery` helpers are tokenizer internals with names
// far too generic for a shared barrel, and tests import them from the module
// directly. Ranking parity with `functions/src/usda-db.ts` is pinned by
// `__fixtures__/usda-search-golden.json`; see `usda-search.ts`.
export {
  FOOD_INDEX_FORMAT_VERSION,
  loadFoodIndex,
  searchFoodIndex,
  headAnchoredGeneralisations,
  generalisesFood,
  findFoodById,
  buildFoodDetail,
  type CompactFoodIndex,
  type CompactFoodRow,
  type IndexedFood,
} from './usda-search';

// Oura daily summaries (ADR-0026, `daily` scope) -> the sleep/steps/activeKcal
// rows the Health importer already writes.
export {
  parseOuraDaily,
  sleepSecondsToHours,
  type OuraDailyParse,
  type OuraDailyRow,
} from './oura-daily';

// Oura scope comparison (ADR-0026). The required set lives here and is
// hand-mirrored by `SCOPE` in functions/src/oura-link.ts; both sides assert the
// literal so a scope added to one cannot silently skip the other.
export {
  OURA_REQUIRED_SCOPES,
  missingOuraScopes,
  needsOuraScopeUpgrade,
  parseOuraScopes,
} from './oura-scopes';

// Chain-restaurant routing (ADR-0027). Only the chain NAMES ship to the client;
// the corpus itself stays on the server. `restaurant-chains.ts` explains why.
export {
  RESTAURANT_CHAINS,
  RESTAURANT_SNAPSHOT_YEAR,
  matchRestaurantChain,
  queryNamesRestaurantChain,
} from './restaurant-chains';

// Validation for user-typed calorie/protein targets (targetMode). Shared so
// the onboarding plan step and the Settings editor cannot disagree about what
// a legal number is.
export * from './target-input';

// ────────────────────── The `source` axes ──────────────────────
// Type-only registry of every domain axis spelled `source`, plus the pins that
// make "these eight stay disjoint" a build failure rather than a doc comment.
// Emits no runtime code; nothing needs to import it to be protected by it.
export type { SourceAxes, SourceAxis, SharedLiterals } from './source-axes';
export * from './typical-band';
export * from './pace-balance';

// Scheduled cloud export (docs/cloud-export.md): the schedule, retention and
// retry rules, and the raw-document → `buildCsv` input the server reads with.
export * from './cloud-export';
export * from './export-dataset';
