/** UX round 3, group 3: es-PR wording (W-TERM, X-ignia-03). */
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ profile: null }) }));
import { esPR } from '@/i18n/es-PR';

describe('es-PR says "registrar" for log, never "anotar" (W-TERM)', () => {
  it('no string uses anotar', () => {
    for (const [key, value] of Object.entries(esPR)) {
      expect([key, /\banot|\bAnot|\banót/.test(value)]).toEqual([key, false]);
    }
  });
  it('the tour names Body’s real button', () => {
    expect(esPR['tour.body.body']).toContain(esPR['body.logWeight']);
  });
});

describe('es-PR: a plan lasts, it does not "run" (X-ignia-03)', () => {
  it('no "esté corriendo"', () => {
    for (const value of Object.values(esPR)) expect(value).not.toMatch(/esté corriendo/);
    expect(esPR['targets.planUsualBelow']).toMatch(/mientras dure el plan/);
  });
  it('the tour’s maintenance line says "about that much"', () => {
    expect(esPR['tour.numbers.maintenanceSub']).toMatch(/alrededor de esa cantidad/);
  });
});
