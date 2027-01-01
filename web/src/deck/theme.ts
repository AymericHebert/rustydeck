export const themes = { system: 'System', light: 'Light', dark: 'Dark' }
export type Theme = keyof typeof themes

export function savedTheme(): Theme {
  const saved = localStorage.getItem('theme')
  return saved && saved in themes ? (saved as Theme) : 'system'
}

export function useTheme(theme: Theme) {
  localStorage.setItem('theme', theme)
  document.documentElement.dataset.theme = theme
}
