import { VS_PROFILES, localizeVs } from './vs-data';

describe('vs-data Spanish copy', () => {
  it('has a Spanish row for every English row, in the same order', () => {
    for (const p of VS_PROFILES) {
      expect(p.es.rows.length, p.slug).toBe(p.rows.length);
      for (const r of p.es.rows) {
        expect(r.feature && r.us && r.them, p.slug).toBeTruthy();
      }
    }
  });

  it('localizes text but keeps each row\'s winner', () => {
    for (const p of VS_PROFILES) {
      const es = localizeVs(p, 'es-PR');
      expect(es.tagline).toBe(p.es.tagline);
      expect(es.rows.map((r) => r.winner)).toEqual(p.rows.map((r) => r.winner));
      expect(localizeVs(p, 'en')).toBe(p);
    }
  });
});
