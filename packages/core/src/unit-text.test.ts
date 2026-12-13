import { afterEach, describe, expect, it } from 'vitest';
import { bindUnits, formatDisplayNumber, NBSP, setNumberLocale, withUnit } from './unit-text';
import { formatBodyWeight } from './body-weight-units';
import { formatMeasure } from './body-measure-units';
import { formatLoad } from './load-units';
import { formatDistance, formatSpeed } from './cardio-view';

/** S25 AX-13: at AX5 "179.1" and "lb" landed on two lines. */
describe('unit text', () => {
  it('joins a value and its unit with a no-break space', () => {
    expect(withUnit('179.1', 'lb')).toBe(`179.1${NBSP}lb`);
    expect(withUnit(42, 'g')).toBe(`42${NBSP}g`);
  });

  it('every core formatter that prints a unit binds it', () => {
    expect(formatBodyWeight(179.1, 'us')).toBe(`179.1${NBSP}lb`);
    expect(formatMeasure(33.3, 'us')).toBe(`33.3${NBSP}in`);
    expect(formatLoad(225, 'us')).toBe(`225${NBSP}lb`);
    expect(formatDistance(1609.344, 'us')).toBe(`1${NBSP}mi`);
    expect(formatSpeed(18.4, 'us')).toBe(`18.4${NBSP}mph`);
    expect(formatSpeed(29.6, 'metric')).toBe(`29.6${NBSP}km/h`);
  });

  it('binds a known unit after a number in assembled text', () => {
    expect(bindUnits('145 g protein')).toBe(`145${NBSP}g protein`);
    expect(bindUnits('2,137 of 2,332 kcal')).toBe(`2,137 of 2,332${NBSP}kcal`);
    expect(bindUnits('quedan 1.200 kcal y 40 g')).toBe(`quedan 1.200${NBSP}kcal y 40${NBSP}g`);
    expect(bindUnits('7 h 9 min')).toBe(`7${NBSP}h 9${NBSP}min`);
    expect(bindUnits('5 in.')).toBe(`5${NBSP}in.`);
    expect(bindUnits('12 km/h')).toBe(`12${NBSP}km/h`);
  });

  it('leaves words that only start like a unit, and text with no number', () => {
    expect(bindUnits('3 sets')).toBe('3 sets');
    expect(bindUnits('5 inches')).toBe('5 inches');
    expect(bindUnits('log in kg')).toBe('log in kg');
    expect(bindUnits('3 de 5 días')).toBe('3 de 5 días');
    expect(bindUnits('5 gramos')).toBe('5 gramos');
  });

  it('is idempotent', () => {
    const once = bindUnits('145 g protein');
    expect(bindUnits(once)).toBe(once);
  });
});

describe('display numbers follow the app locale (UX round 2, X-ignia-04)', () => {
  afterEach(() => setNumberLocale('en-US'));

  it('writes weights and loads the pt-BR way once the app sets pt-BR', () => {
    setNumberLocale('pt-BR');
    expect(formatBodyWeight(179.8, 'us')).toBe(`179,8${NBSP}lb`);
    expect(formatLoad(30735, 'us', 0)).toBe(`30.735${NBSP}lb`);
    expect(formatDisplayNumber(2731, 0)).toBe('2.731');
  });

  it('keeps the US form by default, and es-PR uses the decimal point', () => {
    expect(formatBodyWeight(179.8, 'us')).toBe(`179.8${NBSP}lb`);
    expect(formatLoad(30735, 'us', 0)).toBe(`30,735${NBSP}lb`);
    setNumberLocale('es-PR');
    expect(formatBodyWeight(179.8, 'us')).toBe(`179.8${NBSP}lb`);
  });

  it('never shows a trailing zero decimal', () => {
    expect(formatBodyWeight(180, 'us')).toBe(`180${NBSP}lb`);
  });
});
