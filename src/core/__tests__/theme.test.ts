import { describe, expect, it } from 'vitest';
import {
  getResolvedTheme,
  getThemePreference,
  setThemePreference,
  subscribeTheme,
  toggleLightDarkTheme,
} from '../theme';

describe('theme controller (SSR / Node-safe)', () => {
  it('safely reads and toggles theme preference when document/localStorage are absent', () => {
    expect(getThemePreference()).toBe('system');
    expect(getResolvedTheme()).toBe('light');

    const events: string[] = [];
    const unsub = subscribeTheme((resolved, pref) => events.push(`${pref}:${resolved}`));

    setThemePreference('dark');
    expect(events[0]).toBe('dark:dark');

    const toggled = toggleLightDarkTheme();
    expect(toggled === 'light' || toggled === 'dark').toBe(true);

    unsub();
  });
});
