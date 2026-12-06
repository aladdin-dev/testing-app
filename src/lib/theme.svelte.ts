export type ThemeName = 'light' | 'dark';

const STORAGE_KEY = 'testclass.v1.theme';

function preferredTheme(): ThemeName {
  if (typeof window === 'undefined') return 'light';
  const saved = window.localStorage.getItem(STORAGE_KEY);
  if (saved === 'light' || saved === 'dark') return saved;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

class ThemeStore {
  theme = $state<ThemeName>('light');

  constructor() {
    if (typeof window === 'undefined') return;
    this.theme = preferredTheme();
    this.apply();
  }

  toggle(): void {
    this.set(this.theme === 'dark' ? 'light' : 'dark');
  }

  set(theme: ThemeName): void {
    this.theme = theme;
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(STORAGE_KEY, theme);
    this.apply();
  }

  apply(): void {
    if (typeof document === 'undefined') return;
    document.documentElement.dataset.theme = this.theme;
    document.documentElement.style.colorScheme = this.theme;
  }
}

export const theme = new ThemeStore();
