// Temáticas visuales. El CSS consume data-theme en <html>.

export const THEMES = [
  {
    id: 'neon',
    name: 'Neón Arcade',
    short: 'Neón',
    description: 'Cian y magenta sobre azul profundo',
    colors: ['#22d3ee', '#f472b6'],
    metaColor: '#060914',
  },
  {
    id: 'retro',
    name: 'Retro 95',
    short: 'Retro',
    description: 'Gris clásico con biseles 3D',
    colors: ['#c0c0c0', '#000080'],
    metaColor: '#008080',
  },
  {
    id: 'sonar',
    name: 'Sonar Submarino',
    short: 'Sonar',
    description: 'Verde radar y ecos submarinos',
    colors: ['#34d399', '#052e1b'],
    metaColor: '#04120c',
  },
  {
    id: 'zen',
    name: 'Zen Minimalista',
    short: 'Zen',
    description: 'Pasteles suaves y calma',
    colors: ['#e8b4a0', '#9db8a1'],
    metaColor: '#f6f1ea',
  },
];

export const DEFAULT_THEME = 'neon';
const STORAGE_KEY = 'minamix.theme';

export function isTheme(id) {
  return THEMES.some((t) => t.id === id);
}

export function getStoredTheme() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (isTheme(saved)) return saved;
  } catch {
    // localStorage puede estar deshabilitado.
  }
  return DEFAULT_THEME;
}

export function applyTheme(id, { persist = true } = {}) {
  const theme = isTheme(id) ? id : DEFAULT_THEME;
  document.documentElement.dataset.theme = theme;

  const meta = document.querySelector('meta[name="theme-color"]');
  const info = THEMES.find((t) => t.id === theme);
  if (meta && info) meta.setAttribute('content', info.metaColor);

  if (persist) {
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // Silencioso: el tema funciona igual sin persistencia.
    }
  }
  return theme;
}

export function cycleTheme(current) {
  const index = THEMES.findIndex((t) => t.id === current);
  return THEMES[(index + 1) % THEMES.length].id;
}
