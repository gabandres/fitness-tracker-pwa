import { describe, expect, it } from 'vitest';
import { AGE_MIN, isAllowedAgeEntry, isPlausibleAge } from './profile-bounds';

describe('minimum age (16 since 2026-12-18, 13 before)', () => {
  it('a form saves 16 or more', () => {
    expect(AGE_MIN).toBe(16);
    expect(isAllowedAgeEntry(16)).toBe(true);
    expect(isAllowedAgeEntry(15)).toBe(false);
    expect(isAllowedAgeEntry(121)).toBe(false);
    expect(isAllowedAgeEntry(null)).toBe(false);
  });

  it('an older account keeps the age it already stores, and only that one', () => {
    expect(isAllowedAgeEntry(14, 14)).toBe(true);
    expect(isAllowedAgeEntry(15, 14)).toBe(false);
    expect(isAllowedAgeEntry(16, 14)).toBe(true);
    expect(isAllowedAgeEntry(12, 12)).toBe(false);
  });

  it('the formula still takes a stored 13-15', () => {
    expect(isPlausibleAge(13)).toBe(true);
    expect(isPlausibleAge(12)).toBe(false);
  });
});
