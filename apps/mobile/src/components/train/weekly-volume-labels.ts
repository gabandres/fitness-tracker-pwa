// Labels the weekly volume sheet adds (train audit 2026-12-14, A5). Pure, so
// they test without the sheet's Firebase imports.

/** A session with both clusters and straight working sets: there each
 *  straight set counts as one unit on the Clusters face. */
export function mixesStructures(s: { exercises: readonly { sets: readonly { kind: string; reps?: number }[] }[] }): boolean {
  const has = (kind: string) => s.exercises.some((e) => e.sets.some((x) => x.kind === kind && x.reps != null));
  return has('activation') && has('working');
}

/** The program versions a rotation's sessions ran, when more than one
 *  ("v2.4, v2.5"); null when they agree or none is recorded. */
export function mixedVersions(sessions: readonly { templateVersion?: string }[]): string | null {
  const versions = [...new Set(sessions.map((s) => s.templateVersion).filter((v): v is string => !!v))].sort();
  return versions.length > 1 ? versions.join(', ') : null;
}
