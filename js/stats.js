// Estadísticas locales por dificultad, persistentes en localStorage.

const STORAGE_KEY = 'minamix.stats.v1';
export const DIFFICULTY_KEYS = ['beginner', 'intermediate', 'expert', 'custom', 'daily'];

function emptyStats() {
  return {
    played: 0,
    wins: 0,
    bestTime: null,
    currentStreak: 0,
    bestStreak: 0,
    bestCombo: 0,
    bestScore: 0,
  };
}

function emptyAll() {
  const all = {};
  for (const key of DIFFICULTY_KEYS) all[key] = emptyStats();
  return all;
}

export function loadStats() {
  const fallback = emptyAll();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return fallback;
    for (const key of DIFFICULTY_KEYS) {
      const s = parsed[key];
      if (!s || typeof s !== 'object') continue;
      fallback[key] = {
        played: Number(s.played) || 0,
        wins: Number(s.wins) || 0,
        bestTime: Number.isFinite(s.bestTime) ? s.bestTime : null,
        currentStreak: Number(s.currentStreak) || 0,
        bestStreak: Number(s.bestStreak) || 0,
        bestCombo: Number(s.bestCombo) || 0,
        bestScore: Number(s.bestScore) || 0,
      };
    }
    return fallback;
  } catch {
    return fallback;
  }
}

function saveStats(stats) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // Sin persistencia disponible: la partida sigue funcionando.
  }
}

export function recordGame({ difficulty, won, time = null, score = 0, combo = 0 }) {
  const stats = loadStats();
  const key = DIFFICULTY_KEYS.includes(difficulty) ? difficulty : 'custom';
  const s = stats[key] || emptyStats();
  s.played++;
  if (won) {
    s.wins++;
    s.currentStreak++;
    s.bestStreak = Math.max(s.bestStreak, s.currentStreak);
    if (Number.isFinite(time) && (s.bestTime === null || time < s.bestTime)) s.bestTime = time;
    s.bestCombo = Math.max(s.bestCombo, combo);
    s.bestScore = Math.max(s.bestScore, score);
  } else {
    s.currentStreak = 0;
  }
  stats[key] = s;
  saveStats(stats);
  return stats;
}

export function resetStats() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nada que hacer.
  }
  return loadStats();
}

export function winRate(s) {
  if (!s || !s.played) return 0;
  return Math.round((s.wins / s.played) * 100);
}

export function totals(stats = loadStats()) {
  const out = { played: 0, wins: 0, bestTime: null, bestStreak: 0, bestCombo: 0, bestScore: 0 };
  for (const key of DIFFICULTY_KEYS) {
    const s = stats[key];
    if (!s) continue;
    out.played += s.played;
    out.wins += s.wins;
    if (s.bestTime !== null && (out.bestTime === null || s.bestTime < out.bestTime))
      out.bestTime = s.bestTime;
    out.bestStreak = Math.max(out.bestStreak, s.bestStreak);
    out.bestCombo = Math.max(out.bestCombo, s.bestCombo);
    out.bestScore = Math.max(out.bestScore, s.bestScore);
  }
  return out;
}

export function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds === null) return '—';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}
