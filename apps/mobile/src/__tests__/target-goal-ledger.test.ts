/**
 * The goal and pace writes (S25 SET-3): Daily targets saves them through
 * `saveTargetMode`, and Refine ("About you") no longer sends them through
 * `saveRefinedTargets`. Both run one rule (`goalPacePatch`): absent leaves the
 * field alone; Maintain stores pace 0 and clears the goal weight in both
 * legacy fields. Runs the real ledger over the in-memory Firestore.
 */
jest.mock('firebase/firestore', () => require('@/test-support/memory-firestore').firestoreModule);
jest.mock('@/lib/firebase', () => ({ db: {}, auth: {} }));

import { saveRefinedTargets, saveTargetMode } from '@/lib/ledger';
import { memory } from '@/test-support/memory-firestore';

const USER = 'users/u1';
const stored = () => memory.read(USER) as Record<string, unknown>;

beforeEach(() => {
  memory.reset();
  memory.seed(USER, {
    targetMode: 'auto',
    goalDirection: 'lose',
    targetPaceLbsPerWeek: 0.8,
    targetWeightLbs: 170,
    goalWeightLbs: 170,
    heightIn: 68,
    age: 33,
    sex: 'male',
    activityLevel: 'moderate',
  });
});

describe('saveTargetMode — the goal and its pace', () => {
  it('stores a new goal and pace, rounded to the stored precision', async () => {
    await saveTargetMode('u1', 'auto', { goalDirection: 'gain', paceLbsPerWeek: 0.25 });
    expect(stored()).toMatchObject({ goalDirection: 'gain', targetPaceLbsPerWeek: 0.3, targetWeightLbs: 170 });
  });

  it('Maintain stores pace 0 and clears the goal weight, even one sent beside it', async () => {
    await saveTargetMode('u1', 'auto', { goalDirection: 'maintain', paceLbsPerWeek: 0.8, goalWeightLb: 165 });
    const s = stored();
    expect(s.goalDirection).toBe('maintain');
    expect(s.targetPaceLbsPerWeek).toBe(0);
    expect(s).not.toHaveProperty('targetWeightLbs');
    expect(s).not.toHaveProperty('goalWeightLbs');
  });

  it('without a goal, leaves the goal and pace alone', async () => {
    await saveTargetMode('u1', 'custom', { calories: 2000 });
    expect(stored()).toMatchObject({ goalDirection: 'lose', targetPaceLbsPerWeek: 0.8, manualCaloriesTarget: 2000 });
  });
});

describe('saveRefinedTargets — About you', () => {
  it('sent no goal or pace, leaves both as stored', async () => {
    await saveRefinedTargets('u1', { heightIn: 69, age: 34, sex: 'male', activityLevel: 'light' });
    expect(stored()).toMatchObject({ heightIn: 69, age: 34, activityLevel: 'light', goalDirection: 'lose', targetPaceLbsPerWeek: 0.8, targetWeightLbs: 170 });
  });
});
