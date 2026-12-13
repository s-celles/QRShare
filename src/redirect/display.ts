/**
 * Installed-app detection (REQ-MOV-010): the same test as the app's About window,
 * widened to every installed display mode. `fullscreen` is left out on purpose,
 * because a browser tab in F11 full screen matches it too.
 */
export const INSTALLED_DISPLAY_MODES = ["standalone", "window-controls-overlay", "minimal-ui", "tabbed"] as const;

export function isInstalledApp(
  matchMedia: (query: string) => { matches: boolean },
  nav: { standalone?: boolean },
): boolean {
  if (nav.standalone === true) return true; // iOS Home Screen apps
  try {
    return INSTALLED_DISPLAY_MODES.some((mode) => matchMedia(`(display-mode: ${mode})`).matches);
  } catch {
    return false;
  }
}
