// Renderizado y formato de la interfaz.

import { DIFFICULTY_KEYS, winRate, totals, formatTime } from '../stats.js';

export const DIFFICULTY_LABELS = {
  beginner: 'Principiante',
  intermediate: 'Intermedio',
  expert: 'Experto',
  custom: 'Personalizado',
  daily: 'Reto diario',
};

export function padMines(value) {
  if (value < 0) return `-${String(Math.abs(value)).padStart(2, '0')}`;
  return String(value).padStart(3, '0');
}

export function clock(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0));
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function renderStatsHTML(stats) {
  const t = totals(stats);
  const rows = DIFFICULTY_KEYS.map((key) => {
    const s = stats[key];
    return `<tr>
      <td>${DIFFICULTY_LABELS[key]}</td>
      <td>${s.played}</td>
      <td>${s.wins}</td>
      <td>${winRate(s)}%</td>
      <td>${formatTime(s.bestTime)}</td>
      <td>${s.bestStreak}</td>
      <td>${s.bestCombo}×</td>
    </tr>`;
  }).join('');

  return `
    <div class="stats-summary">
      <div><span>Partidas</span><strong>${t.played}</strong></div>
      <div><span>Victorias</span><strong>${t.wins}</strong></div>
      <div><span>% victorias</span><strong>${t.played ? Math.round((t.wins / t.played) * 100) : 0}%</strong></div>
      <div><span>Mejor tiempo</span><strong>${formatTime(t.bestTime)}</strong></div>
      <div><span>Mejor racha</span><strong>${t.bestStreak}</strong></div>
      <div><span>Mejor combo</span><strong>${t.bestCombo}×</strong></div>
    </div>
    <div class="stats-table-wrap">
      <table class="stats-table">
        <thead>
          <tr><th>Dificultad</th><th>Jugadas</th><th>Ganadas</th><th>%</th><th>Mejor</th><th>Racha</th><th>Combo</th></tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
    ${t.played === 0 ? '<p class="stats-empty">Aún no hay partidas. ¡Estrena el marcador!</p>' : ''}
  `;
}
