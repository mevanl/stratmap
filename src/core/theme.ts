/**
 * Color-scheme controller following Modern Web Guidance dark-mode-toggle rules:
 * - Source of truth is <meta name="color-scheme"> ("light dark" | "light" | "dark")
 * - Stored in localStorage only when explicitly overriding system preference
 * - Never retroactively deletes stored preference when OS scheme changes to match
 * - Keeps cross-tab changes (including localStorage.clear()) and matchMedia in sync
 */

export type ThemePreference = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

const STORAGE_KEY = 'stratmap-color-scheme';

type ThemeListener = (resolved: ResolvedTheme, pref: ThemePreference) => void;
const listeners = new Set<ThemeListener>();

const darkMedia =
  typeof globalThis.matchMedia === 'function'
    ? globalThis.matchMedia('(prefers-color-scheme: dark)')
    : null;

function getMeta(): HTMLMetaElement | null {
  if (typeof document === 'undefined') return null;
  return document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
}

export function getSystemTheme(): ResolvedTheme {
  return darkMedia?.matches ? 'dark' : 'light';
}

export function getThemePreference(): ThemePreference {
  const content = getMeta()?.content;
  if (content === 'light' || content === 'dark') return content;
  try {
    const saved =
      typeof localStorage === 'undefined' ? null : localStorage.getItem(STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Storage blocked; fall back to meta / system
  }
  return 'system';
}

export function getResolvedTheme(): ResolvedTheme {
  const pref = getThemePreference();
  return pref === 'system' ? getSystemTheme() : pref;
}

function applyMetaAndNotify(pref: ThemePreference): void {
  const meta = getMeta();
  if (meta) {
    meta.content = pref === 'system' ? 'light dark' : pref;
  }
  const resolved = pref === 'system' ? getSystemTheme() : pref;
  for (const listener of listeners) {
    listener(resolved, pref);
  }
}

export function setThemePreference(pref: ThemePreference): void {
  try {
    if (typeof localStorage !== 'undefined') {
      if (pref === 'system') {
        localStorage.removeItem(STORAGE_KEY);
      } else {
        localStorage.setItem(STORAGE_KEY, pref);
      }
    }
  } catch {
    // Still apply visually even if storage fails
  }
  applyMetaAndNotify(pref);
}

/**
 * Two-state quick toggle:
 * Switches to the opposite of the currently rendered scheme.
 * If the target matches the current system preference, removes the override
 * so the site returns to following the OS setting.
 */
export function toggleLightDarkTheme(): ResolvedTheme {
  const current = getResolvedTheme();
  const target: ResolvedTheme = current === 'dark' ? 'light' : 'dark';
  const system = getSystemTheme();
  if (target === system) {
    setThemePreference('system');
  } else {
    setThemePreference(target);
  }
  return target;
}

export function subscribeTheme(listener: ThemeListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

if (typeof globalThis.addEventListener === 'function') {
  darkMedia?.addEventListener('change', () => {
    if (getThemePreference() === 'system') {
      applyMetaAndNotify('system');
    }
  });

  globalThis.addEventListener('storage', (event) => {
    if (event.key !== STORAGE_KEY && event.key !== null) return;
    const next =
      event.newValue === 'light' || event.newValue === 'dark' ? event.newValue : 'system';
    applyMetaAndNotify(next);
  });
}
