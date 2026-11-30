import { describe, expect, it } from 'vitest';
import { normalizeClockTime } from './daily-scalars';

describe('normalizeClockTime', () => {
  it('reads 24-hour input as before', () => {
    expect(normalizeClockTime('7:05')).toBe('07:05');
    expect(normalizeClockTime('0705')).toBe('07:05');
    expect(normalizeClockTime('23:05')).toBe('23:05');
  });

  // S25 LOG-2: the sleep sheet shows the locale's own clock, so it must read
  // back what it shows — en-US and es-PR are 12-hour.
  it('reads the 12-hour forms the app prints', () => {
    expect(normalizeClockTime('11:30 PM')).toBe('23:30');
    expect(normalizeClockTime('11:30pm')).toBe('23:30');
    expect(normalizeClockTime('11 pm')).toBe('23:00');
    expect(normalizeClockTime('6:45 AM')).toBe('06:45');
    expect(normalizeClockTime('11:30 p. m.')).toBe('23:30');
    expect(normalizeClockTime('11:30 p. m.')).toBe('23:30');
    expect(normalizeClockTime('6:45 AM')).toBe('06:45');
    expect(normalizeClockTime('12:15 a.m.')).toBe('00:15');
    expect(normalizeClockTime('12:00 pm')).toBe('12:00');
  });

  it('refuses what is not a time', () => {
    expect(normalizeClockTime('13:00 pm')).toBeUndefined();
    expect(normalizeClockTime('0:30 am')).toBeUndefined();
    expect(normalizeClockTime('24:00')).toBeUndefined();
    expect(normalizeClockTime('7:5')).toBeUndefined();
    expect(normalizeClockTime('bed')).toBeUndefined();
  });
});
