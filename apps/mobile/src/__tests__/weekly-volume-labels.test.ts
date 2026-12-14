import { mixedVersions, mixesStructures } from '@/components/train/weekly-volume-labels';

// Train audit 2026-12-14, A5: the volume sheet's labels for a rotation that
// spans two program versions, and for straight sets counted beside clusters.
describe('weekly volume labels', () => {
  it('names the versions a rotation mixes, and nothing when they agree', () => {
    expect(mixedVersions([{ templateVersion: 'v2.4' }, { templateVersion: 'v2.5' }, { templateVersion: 'v2.4' }])).toBe('v2.4, v2.5');
    expect(mixedVersions([{ templateVersion: 'v2.5' }, {}])).toBeNull();
  });
  it('a session with clusters and straight sets mixes structures (v2.5 Leg Day: squat clusters + RDL 2 × 8-12)', () => {
    const leg = { exercises: [{ sets: [{ kind: 'activation', reps: 12 }] }, { sets: [{ kind: 'working', reps: 10 }] }] };
    expect(mixesStructures(leg)).toBe(true);
    expect(mixesStructures({ exercises: [{ sets: [{ kind: 'working', reps: 10 }] }] })).toBe(false);
  });
});
