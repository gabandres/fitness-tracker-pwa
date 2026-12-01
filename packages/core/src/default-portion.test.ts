import { describe, expect, it } from 'vitest';
import { defaultPortion, isMealSizedFood } from './default-portion';
import type { ServingOption } from './food-search';

const per100 = (kcal: number): ServingOption => ({ label: '100 g', grams: 100, kcal, protein: 20, kind: 'per100g' });
const portion = (label: string, grams: number): ServingOption => ({ label, grams, kcal: grams, protein: 0, kind: 'portion' });

describe('defaultPortion (S25 r5 SRCH-1)', () => {
  it('a meat whose first portion is a slice gets a meal-sized portion', () => {
    const s = [portion('1 oz, cooked (28 g)', 28), portion('1 large breast (135 g)', 135), portion('1 medium breast (120 g)', 120), per100(208)];
    expect(defaultPortion(s, 'Chicken breast, baked, coated, skin / coating eaten')?.label).toBe('1 medium breast (120 g)');
  });

  it('deli slices with no meal-sized portion fall back to 100 g', () => {
    const s = [portion('1 slice (12 g)', 12), per100(100)];
    expect(defaultPortion(s, 'Chicken breast, deli, rotisserie seasoned, sliced, prepackaged')?.grams).toBe(100);
  });

  it('one whole piece counts when nothing reaches 85 g', () => {
    const s = [portion('1 oz (28 g)', 28), portion('1 thigh (70 g)', 70), per100(180)];
    expect(defaultPortion(s, 'Chicken thigh, roasted')?.label).toBe('1 thigh (70 g)');
  });

  it('leaves a food that is eaten by the slice or spoon alone', () => {
    const bread = [portion('1 slice (28 g)', 28), per100(260)];
    expect(defaultPortion(bread, 'Bread, whole-wheat')?.label).toBe('1 slice (28 g)');
    const bacon = [portion('1 slice (8 g)', 8), portion('1 cup (100 g)', 100), per100(540)];
    expect(defaultPortion(bacon, 'Pork, bacon, cooked')?.label).toBe('1 slice (8 g)');
  });

  it('keeps a first portion that is already a meal, and the metric 100 g lead', () => {
    const s = [portion('1 serving (85 g)', 85), per100(150)];
    expect(defaultPortion(s, 'Beef, ground, cooked')?.label).toBe('1 serving (85 g)');
    const m = [portion('1 oz (28 g)', 28), per100(165)];
    expect(defaultPortion(m, 'Chicken breast, raw', 'metric')?.kind).toBe('per100g');
  });

  it('returns null with no portions', () => {
    expect(defaultPortion(undefined, 'Chicken')).toBeNull();
    expect(defaultPortion([], 'Chicken')).toBeNull();
  });

  it('reads "fat-free" as a qualifier, "chicken fat" as not a main', () => {
    expect(isMealSizedFood('Chicken breast, oven-roasted, fat-free, sliced')).toBe(true);
    expect(isMealSizedFood('Chicken fat')).toBe(false);
    expect(isMealSizedFood('Beef jerky')).toBe(false);
    expect(isMealSizedFood('Almonds')).toBe(false);
  });
});
