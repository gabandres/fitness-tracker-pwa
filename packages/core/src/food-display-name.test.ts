import { describe, expect, it } from 'vitest';
import { foodDisplayName, foodNameParts } from './food-display-name';

describe('foodDisplayName (S25 r4 ADD-4)', () => {
  it.each([
    ['Chicken, breast, boneless, skinless, raw', 'Chicken breast, boneless, skinless, raw'],
    ['Chicken, breast, raw', 'Chicken breast, raw'],
    ['Rice, white, long-grain, cooked', 'White rice, long-grain, cooked'],
    ['Beef, ground, 85% lean meat / 15% fat, raw', 'Ground beef, 85% lean meat / 15% fat, raw'],
    ['Milk, whole, 3.25% milkfat', 'Whole milk, 3.25% milkfat'],
    ['Egg, white, raw, fresh', 'Egg white, raw, fresh'],
    ['Egg, yolk, raw', 'Egg yolk, raw'],
    ['Cheese, cheddar', 'Cheddar cheese'],
    ['Beans, black, mature seeds, cooked', 'Black beans, mature seeds, cooked'],
  ])('undoes the first USDA inversion: %s', (raw, shown) => {
    expect(foodDisplayName(raw)).toBe(shown);
  });

  it.each([
    'Chicken, broilers or fryers, breast, meat only',
    'Peanut butter, smooth style, with salt',
    'Chicken breast, oven-roasted, fat-free, sliced',
    'Greek yogurt bowl',
    'Bananas, raw',
  ])('leaves anything else exactly as it is: %s', (raw) => {
    expect(foodDisplayName(raw)).toBe(raw);
  });

  it('sentence-cases an ALL-CAPS product name, and raises a lowercase first letter', () => {
    expect(foodDisplayName('CHICKEN BREAST FILLETS')).toBe('Chicken breast fillets');
    expect(foodDisplayName('organic chicken breast')).toBe('Organic chicken breast');
  });

  it('keeps an acronym when it moves the noun behind a kind', () => {
    expect(foodDisplayName('MREs, white')).toBe('White MREs');
  });

  it('collapses whitespace and survives an empty name', () => {
    expect(foodDisplayName('  Chicken,   breast ,raw ')).toBe('Chicken breast, raw');
    expect(foodDisplayName('')).toBe('');
  });
});

describe('foodNameParts (S25 r5 SRCH-1)', () => {
  it.each([
    ['Chicken breast, fried, coated, skin / coating eaten, from raw', 'Chicken breast, fried, coated', 'skin / coating eaten, from raw'],
    ['Chicken, breast, boneless, skinless, raw', 'Chicken breast, boneless', 'skinless, raw'],
    ['Chicken breast, deli, rotisserie seasoned, sliced, prepackaged', 'Chicken breast, deli', 'rotisserie seasoned, sliced, prepackaged'],
    ['Beef, ground, 85% lean meat / 15% fat, raw', 'Ground beef', '85% lean meat / 15% fat, raw'],
  ])('%s -> title + detail', (raw, title, detail) => {
    expect(foodNameParts(raw)).toEqual({ title, detail });
  });

  it('a name with no clauses is all title', () => {
    expect(foodNameParts('Greek yogurt bowl')).toEqual({ title: 'Greek yogurt bowl', detail: null });
    expect(foodNameParts('Cheese, cheddar')).toEqual({ title: 'Cheddar cheese', detail: null });
    // Short enough for one line: whole, even with a clause.
    expect(foodNameParts('Bananas, raw')).toEqual({ title: 'Bananas, raw', detail: null });
  });

  it.each([
    ['Chicken, broiler, rotisserie, BBQ, breast, meat only', 'Chicken breast, meat only', 'broiler, rotisserie, BBQ'],
    ['Chicken, broiler, rotisserie, BBQ, thigh, meat and skin', 'Chicken thigh, meat and skin', 'broiler, rotisserie, BBQ'],
    ['Chicken, broiler, rotisserie, BBQ, back meat only', 'Chicken back, meat only', 'broiler, rotisserie, BBQ'],
    ['Chicken, broiler, rotisserie, BBQ, skin', 'Chicken skin', 'broiler, rotisserie, BBQ'],
    ['Chicken, broilers or fryers, drumstick, meat only, cooked, fried', 'Chicken drumstick, meat only', 'broilers or fryers, cooked, fried'],
  ])('the cut leads the title: %s (S25 r15 SRCH-1)', (raw, title, detail) => {
    expect(foodNameParts(raw)).toEqual({ title, detail });
  });

  it('never splits inside parentheses, and loses no text', () => {
    const raw = 'Bread, whole-wheat, commercially prepared (includes toasted), sliced';
    const { title, detail } = foodNameParts(raw);
    expect([title, detail].filter(Boolean).join(', ')).toBe(foodDisplayName(raw));
    expect(detail).toContain('(includes toasted)');
  });
});
