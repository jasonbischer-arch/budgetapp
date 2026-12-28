import { useThemeMode } from '@/lib/theme-mode';

/** The scheme showing now: your Light/Dark choice, or the phone's when set to System. */
export function useColorScheme(): 'light' | 'dark' {
  return useThemeMode().scheme;
}
