import { useEffect, useState, useSyncExternalStore } from 'react';

/**
 * What Settings' "Connected apps" row says under its label (S25 r12 SET-5):
 * which apps ARE connected, or none — it named "Apple Health and Oura" to a
 * user with neither connected.
 *
 * ONE read per visit, not a listener: Settings holding an Oura listener for a
 * line of text is what ADR-0016 rules out. The Connected apps screen bumps the
 * version when it closes, so a connect made there is on the row on the way
 * back. `null` until both reads land (or when either fails): the caller then
 * shows the row's plain description.
 */
let version = 0;
const listeners = new Set<() => void>();

/** Called by the Connected apps screen as it closes. */
export function bumpConnectedSummary() {
  version += 1;
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export interface ConnectedSummary {
  health: boolean;
  oura: boolean;
}

/**
 * Both reads, loaded on use: Settings does not otherwise pull in the Oura and
 * health modules (and the Firebase SDK under them) at import. A module-level
 * function, not inline in the hook: React Compiler cannot lower an `import()`
 * expression and skipped the whole hook (the release script's skip budget).
 */
async function readConnectedSummary(uid: string): Promise<ConnectedSummary | null> {
  const [health, oura] = await Promise.all([
    import('./health-sync').then((m) => m.isHealthConnected()),
    import('./oura').then((m) => m.readOuraConnected(uid)),
  ]);
  return oura == null ? null : { health, oura };
}

export function useConnectedSummary(uid: string | undefined): ConnectedSummary | null {
  const v = useSyncExternalStore(subscribe, () => version);
  const [summary, setSummary] = useState<ConnectedSummary | null>(null);
  useEffect(() => {
    if (!uid) return;
    let alive = true;
    readConnectedSummary(uid)
      .then((s) => {
        if (alive) setSummary(s);
      })
      .catch(() => {
        if (alive) setSummary(null);
      });
    return () => {
      alive = false;
    };
  }, [uid, v]);
  return summary;
}
