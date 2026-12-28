export type Theme = 'system' | 'light' | 'dark';

const STORAGE_KEY = 'theme';

/** index.html aplica el tema guardado antes de pintar; aquí solo se lee y se cambia. */
export function currentTheme(): Theme {
  const theme = document.documentElement.dataset.theme;
  return theme === 'light' || theme === 'dark' ? theme : 'system';
}

export function applyTheme(theme: Theme): void {
  if (theme === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Sin almacenamiento, el tema dura hasta recargar.
  }
}
