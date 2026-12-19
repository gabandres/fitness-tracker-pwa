import { freshStartSeason } from './season';

describe('freshStartSeason', () => {
  const at = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12);

  it('is off until 25 December', () => {
    expect(freshStartSeason(at(2026, 12, 25))).toBeNull();
    expect(freshStartSeason(at(2026, 11, 30))).toBeNull();
  });

  it('opens on 26 December and names the coming year', () => {
    expect(freshStartSeason(at(2026, 12, 26))).toEqual({ year: 2027 });
    expect(freshStartSeason(at(2026, 12, 31))).toEqual({ year: 2027 });
  });

  it('runs through January with the current year', () => {
    expect(freshStartSeason(at(2027, 1, 1))).toEqual({ year: 2027 });
    expect(freshStartSeason(at(2027, 1, 31))).toEqual({ year: 2027 });
  });

  it('is off from 1 February', () => {
    expect(freshStartSeason(at(2027, 2, 1))).toBeNull();
    expect(freshStartSeason(at(2027, 2, 15))).toBeNull();
  });
});
