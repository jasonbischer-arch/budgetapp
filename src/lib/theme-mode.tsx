// Light / dark mode: follow the phone (System), or always Light or Dark.
// The choice is remembered on this device.
import * as SecureStore from 'expo-secure-store';
import { createContext, ReactNode, useContext, useEffect, useState } from 'react';
import { Platform, useColorScheme as useSystemScheme } from 'react-native';

export type ThemeMode = 'system' | 'light' | 'dark';
const KEY = 'theme_mode';

const store = {
  async get(): Promise<string | null> {
    try {
      if (Platform.OS === 'web') return globalThis.localStorage?.getItem(KEY) ?? null;
      return await SecureStore.getItemAsync(KEY);
    } catch {
      return null;
    }
  },
  async set(v: string) {
    try {
      if (Platform.OS === 'web') globalThis.localStorage?.setItem(KEY, v);
      else await SecureStore.setItemAsync(KEY, v);
    } catch {
      // Not remembered this time; the choice still applies until the app closes.
    }
  },
};

interface ThemeModeState {
  mode: ThemeMode;
  setMode: (m: ThemeMode) => void;
  /** What's showing now. */
  scheme: 'light' | 'dark';
}

const Ctx = createContext<ThemeModeState | null>(null);

export function ThemeModeProvider({ children }: { children: ReactNode }) {
  const system = useSystemScheme();
  const [mode, setModeState] = useState<ThemeMode>('system');
  useEffect(() => {
    store.get().then((v) => {
      if (v === 'light' || v === 'dark' || v === 'system') setModeState(v);
    });
  }, []);
  const setMode = (m: ThemeMode) => {
    setModeState(m);
    store.set(m);
  };
  const scheme = mode === 'system' ? (system === 'dark' ? 'dark' : 'light') : mode;
  return <Ctx.Provider value={{ mode, setMode, scheme }}>{children}</Ctx.Provider>;
}

export function useThemeMode(): ThemeModeState {
  const ctx = useContext(Ctx);
  const system = useSystemScheme();
  return ctx ?? { mode: 'system', setMode: () => {}, scheme: system === 'dark' ? 'dark' : 'light' };
}
