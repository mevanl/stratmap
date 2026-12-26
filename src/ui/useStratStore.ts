import { useSyncExternalStore } from 'react';
import { useStore } from 'zustand';
import { stratMapStore, type StratMapState } from '../core/store';
import {
  getResolvedTheme,
  getThemePreference,
  subscribeTheme,
  type ResolvedTheme,
  type ThemePreference,
} from '../core/theme';

export function useStratStore<T>(selector: (state: StratMapState) => T): T {
  return useStore(stratMapStore, selector);
}

interface ThemeSnapshot {
  resolved: ResolvedTheme;
  preference: ThemePreference;
}

let cachedSnapshot: ThemeSnapshot = {
  resolved: getResolvedTheme(),
  preference: getThemePreference(),
};

function getThemeSnapshot(): ThemeSnapshot {
  const resolved = getResolvedTheme();
  const preference = getThemePreference();
  if (cachedSnapshot.resolved !== resolved || cachedSnapshot.preference !== preference) {
    cachedSnapshot = { resolved, preference };
  }
  return cachedSnapshot;
}

function subscribeThemeStore(onStoreChange: () => void): () => void {
  return subscribeTheme(() => onStoreChange());
}

export function useThemeState(): ThemeSnapshot {
  return useSyncExternalStore(subscribeThemeStore, getThemeSnapshot, getThemeSnapshot);
}
