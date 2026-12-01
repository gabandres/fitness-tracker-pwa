import { describe, expect, it } from 'vitest';
import { foodDisplayName } from './food-display-name';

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
