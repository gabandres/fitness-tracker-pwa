/**
 * S25 round 19, Train and its vacation cards.
 */
import React from 'react';

const mockProfile: { current: Record<string, unknown> | null } = { current: null };
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { uid: 'u1' }, profile: mockProfile.current, isAdmin: false }) }));
jest.mock('@/components/BottomSheet', () => {
  const actual = jest.requireActual('@/components/BottomSheet');
  return { ...actual, NATIVE_SHEETS: false, BottomSheet: (p: object) => actual.BottomSheet({ ...p, native: false }) };
});
import { fireEvent, renderWithProviders as render } from '@/test-utils';
import { HomePlanWeekCard, TripTrainNote } from '@/components/train/VacationTrainCards';
import { en } from '@/i18n/en';
import { esPR } from '@/i18n/es-PR';
import { ptBR } from '@/i18n/pt-BR';
import { SessionDetailSheet } from '@/components/train/SessionDetailSheet';
import type { WorkoutSession } from '@/lib/workout';

const plan = {
  label: 'No-gym week',
  trainingDays: [1, 3, 5],
  notes: [{ from: '2026-11-30', to: '2026-12-06', label: 'No-gym week', note: 'Bodyweight sessions at home' }],
};
const at = (day: string) => new Date(`${day}T15:00:00`).getTime();

describe('V16-3: a no-gym week offers a bodyweight start of its own', () => {
  beforeEach(() => {
    mockProfile.current = { homePlan: plan };
  });
  it('while the week note is active, the card starts an empty workout', async () => {
    const onStartEmpty = jest.fn();
    const ui = await render(<HomePlanWeekCard now={at('2026-12-04')} onStartEmpty={onStartEmpty} />);
    expect(ui.getByTestId('home-plan-start-empty')).toHaveTextContent('Start a bodyweight workout');
    expect(ui.getByTestId('home-plan-start-empty-hint', { includeHiddenElements: true })).toHaveTextContent(
      'Starts an empty workout. Add the moves you do at home.',
    );
    await fireEvent.press(ui.getByTestId('home-plan-start-empty'));
    expect(onStartEmpty).toHaveBeenCalledTimes(1);
  });
  it('outside the note there is nothing to start here: the template card is the primary again', async () => {
    const ui = await render(<HomePlanWeekCard now={at('2026-12-08')} onStartEmpty={jest.fn()} />);
    expect(ui.getByTestId('home-plan')).toBeTruthy();
    expect(ui.queryByTestId('home-plan-start-empty')).toBeNull();
  });
  it('is wired to an empty session in StartView', () => {
    const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'components/train/StartView.tsx'), 'utf8') as string;
    expect(src).toMatch(/<HomePlanWeekCard now=\{now\} onStartEmpty=\{\(\) => \{ haptics\.tap\(\); void train\.startWorkout\(\); \}\} \/>/);
  });
  it('is said in all three locales', () => {
    for (const k of ['train.homePlan.startBodyweight', 'train.homePlan.startBodyweightHint'] as const) {
      expect(esPR[k]).toBeTruthy();
      expect(ptBR[k]).toBeTruthy();
      expect(en[k]).toBeTruthy();
    }
  });
});

describe('V16-1b: an altitude-rest day offers the walk it asks for', () => {
  const trip = { start: '2026-12-04', end: '2026-12-20', label: 'Bolivia' };
  it('a filled "Log a walk" under the altitude line, and none on an ordinary trip day', async () => {
    const onLogWalk = jest.fn();
    const ui = await render(<TripTrainNote trip={trip} altitude={{ place: 'Cochabamba', day: 2 }} onLogWalk={onLogWalk} />);
    await fireEvent.press(ui.getByTestId('train-trip-log-walk'));
    expect(onLogWalk).toHaveBeenCalledTimes(1);
    expect(ui.getByTestId('train-trip-log-walk')).toHaveTextContent('Log a walk');
    const plain = await render(<TripTrainNote trip={trip} altitude={null} onLogWalk={jest.fn()} />);
    expect(plain.queryByTestId('train-trip-log-walk')).toBeNull();
  });
  it('is wired to a walk session in StartView', () => {
    const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'components/train/StartView.tsx'), 'utf8') as string;
    expect(src).toContain("onLogWalk={() => { haptics.tap(); void train.startCardioWorkout('walk'); }}");
  });
});

describe('TRN-31: the RIR sheet\'s first chip is one line like the rest', () => {
  it('says "0 · failure", as short as "1 left"', () => {
    expect(en['train.rirScale.0']).toBe('0 · failure');
    expect(esPR['train.rirScale.0']).toBe('0 · fallo');
    expect(ptBR['train.rirScale.0']).toBe('0 · falha');
  });
});

describe('TRN-24b: Zone 2 says the band is the default, and the heading is plain', () => {
  it('names the band as Ignia\'s default and the heading "Cardio type"', () => {
    // S25 r21 TRN-24d: a rough guide, not "the same for everyone".
    expect(en['train.glossary.zone2Body']).toMatch(/120–130 bpm \(a rough guide: your own zone may differ\)/);
    expect(en['train.glossary.modality']).toBe('Cardio type');
  });
});

describe('TRN-29: a past session\'s Share is a full row, Delete at the foot under a rule', () => {
  it('Share carries an icon in an outlined row; Delete sits after a hairline', async () => {
    const session = { id: 's1', status: 'completed', date: new Date('2026-11-30T12:00:00Z'), templateName: 'Upper A', exercises: [] } as unknown as WorkoutSession;
    const ui = await render(
      <SessionDetailSheet visible session={session} history={[session]} onClose={() => {}} onEdit={() => {}} onShare={() => {}} onDelete={() => {}} />,
    );
    expect(ui.getByTestId('session-detail-share')).toHaveTextContent(/Share$/);
    const ids: string[] = [];
    const walk = (n: { props?: { testID?: string }; children?: unknown[] } | string) => {
      if (typeof n === 'string') return;
      if (n.props?.testID) ids.push(n.props.testID);
      (n.children ?? []).forEach((c) => walk(c as never));
    };
    walk(ui.toJSON() as never);
    expect(ids.indexOf('session-detail-share')).toBeLessThan(ids.indexOf('session-detail-delete-row'));
    // r20 TRN-32: one rule only, the row's own top border; no separate rule View.
    expect(ids).not.toContain('session-detail-delete-rule');
    expect(ui.getByTestId('session-detail-delete-row')).toHaveStyle({ borderTopWidth: 1 });
    // r20 TRN-34: the editor's destructive row, icon and object named.
    expect(ui.getByTestId('session-detail-delete')).toHaveTextContent(/Delete workout$/);
  });
});

describe('Starters: the PPL card says it is the 3 days below', () => {
  it('so Add all 3 and the single-day cards do not read as duplicates', () => {
    expect(en['train.bundle.pplBody']).toMatch(/^Adds the 3 days below as one plan\./);
  });
});
