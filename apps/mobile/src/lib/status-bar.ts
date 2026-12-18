import { useEffect } from 'react';
import { Appearance, AppState } from 'react-native';
import { setStatusBarStyle } from 'expo-status-bar';

/**
 * Android re-applies the WINDOW's own bar style when its night mode changes,
 * and `Appearance.setColorScheme` (the saved Light/Dark choice, read at start)
 * changes it a beat after `<StatusBar>` set ours: on a phone in Light with
 * Ignia in Dark the clock was drawn dark on the near-black page for the whole
 * session (UX round 7, t-today-P-AND-01-1, half the frames). So the style is
 * said again once that switch has settled, when the scheme is reported changed
 * and when the app comes back to the foreground. Setting the same style twice
 * draws nothing.
 */
export const REAPPLY_MS = [150, 700] as const;

export function useStatusBarStyle(style: 'light' | 'dark', preference: string): void {
  useEffect(() => {
    const apply = () => setStatusBarStyle(style);
    const timers = REAPPLY_MS.map((ms) => setTimeout(apply, ms));
    const scheme = Appearance.addChangeListener(apply);
    const app = AppState.addEventListener('change', (next) => {
      if (next === 'active') apply();
    });
    return () => {
      timers.forEach(clearTimeout);
      scheme.remove();
      app.remove();
    };
    // `preference` too: System → Dark on a dark phone keeps the style and
    // still switches the window's night mode.
  }, [style, preference]);
}
