/**
 * UX-review capture state: give the capture account (ux-test@ignia.fit, never a real user) a plan-range
 * window with a protein minimum and a weekly guide, so Today's "7-day average · guide" line and the
 * History day's floor/ceiling and protein-minimum lines render (app commit a264eaa11).
 * The seeder (`seed-demo-account.mjs`, targets 2,180 / 165) has no home plan; run this after it.
 *
 *   npx jiti scripts/ux-capture-plan.mts [--apply]
 */
import { homePlanOf, nutritionWindowToday } from '../packages/core/src/index.ts';
import { open } from './lib/user-data.mts';

const EMAIL = 'ux-test@ignia.fit';
const s = await open('ux-capture-plan');
const user = await s.user(EMAIL);
const profile = await user.get();
if (!EMAIL.includes('test')) throw new Error('capture account only');

const ymd = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'America/Puerto_Rico' });
const from = ymd(new Date(Date.now() - 28 * 864e5));
const to = ymd(new Date(Date.now() + 60 * 864e5));
const WINDOW = { from, to, kcalMin: 2050, kcalMax: 2300, proteinTarget: 165, proteinFloor: 150, weeklyAvgMax: 2200, note: 'UX capture: range 2,050–2,300, guide 2,200' };

const stored = (profile.get('homePlan') ?? {}) as Record<string, unknown>;
const plan = { ...stored, nutrition: [WINDOW] };
const w = nutritionWindowToday(homePlanOf({ homePlan: plan }), ymd(new Date()));
if (w?.kcalMin !== 2050 || w.weeklyAvgMax !== 2200 || w.proteinFloor !== 150) s.problem(`window reads ${JSON.stringify(w)}`);
if (JSON.stringify(stored['nutrition']) !== JSON.stringify([WINDOW])) s.update(profile, { homePlan: plan }, `homePlan.nutrition → ${JSON.stringify(WINDOW)}`);
await s.run();
