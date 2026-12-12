// Controlador de interfaz de MinaMix: render del tablero, eventos, temas y diálogos.

import { Game, COMBO_WINDOW_MS } from './game.js';
import { buildConfig, validateCustom, maxMines } from './config.js';
import { THEMES, getStoredTheme, applyTheme, cycleTheme } from './themes.js';
import { sfx, isMuted, toggleMute } from './audio.js';
import { recordGame, loadStats, resetStats, formatTime } from './stats.js';
import { ParticleFX } from './particles.js';
import { initPWA } from './pwa.js';
import { saveGame, loadSavedGame, clearSavedGame } from './persistence.js';
import { hashSeed } from './rng.js';
import { DIFFICULTY_LABELS, padMines, clock, renderStatsHTML } from './ui/render.js';
import { openDialog, bindDialogBehavior } from './ui/dialogs.js';
import { ConsentUI } from './ui/consent.js';

function todayKey(date = new Date()) {
  // Fecha UTC para que el reto diario sea el mismo tablero en todo el mundo.
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
}

function hasPrivacySignal() {
  try {
    if (navigator.globalPrivacyControl === true || navigator.globalPrivacyControl === '1') return true;
    if (navigator.doNotTrack === '1' || window.doNotTrack === '1' || navigator.msDoNotTrack === '1') {
      return true;
    }
  } catch {
    // Navegadores sin estas señales.
  }
  return false;
}

export class App {
  constructor() {
    this.dom = this.collectDom();
    this.theme = applyTheme(getStoredTheme(), { persist: false });
    this.logicMode = false;
    this.resumeAfterDialog = false;
    this.flagMode = false;
    this.game = null;
    this.config = null;
    this.cells = [];
    this.gameToken = 0;
    this.recordedGame = null;
    this.comboTimer = null;
    this.toastTimer = null;
    this.suppressClick = null;
    this.longPress = null;
    this.lastFocused = null;
    this.installPrompt = null;
    this.installMode = null;
    this.armedReset = false;
    this.consentUI = null;
    this.lastResult = null;
    this.hintTimer = null;
    this.updateActivate = null;
    this.updateRequested = false;
    this.privacySignal = hasPrivacySignal();
    this.cellSizeMode = 'auto';
    this.colorblind = false;

    try {
      const size = localStorage.getItem('minamix.cellSize');
      if (['auto', 'compact', 'comfortable'].includes(size)) this.cellSizeMode = size;
      this.colorblind = localStorage.getItem('minamix.colorblind') === '1';
      this.logicMode = localStorage.getItem('minamix.logicMode') === '1';
    } catch {
      // Sin preferencias guardadas.
    }

    this.fx = new ParticleFX(this.dom.fxCanvas);
    this.resizeRaf = null;

    if (typeof ResizeObserver !== 'undefined') {
      this.boardResizeObserver = new ResizeObserver(() => {
        if (this.resizeRaf) cancelAnimationFrame(this.resizeRaf);
        this.resizeRaf = requestAnimationFrame(() => {
          this.resizeRaf = null;
          this.fitBoard();
        });
      });
      this.boardResizeObserver.observe(this.dom.boardShell);
    } else {
      window.addEventListener('resize', () => this.fitBoard());
    }

    this.renderThemes();
    this.bindStaticEvents();
    bindDialogBehavior();
    this.initInstall();
    this.consentUI = new ConsentUI({
      elements: this.dom,
      notify: (message) => this.toast(message),
      openDialog,
      getPrivacySignal: () => this.privacySignal,
      focusBoard: () => this.cells[0]?.focus({ preventScroll: true }),
    });
    this.consentUI.init();
    this.updateSoundButton();

    this.dom.cellSize.value = this.cellSizeMode;
    this.dom.colorblindMode.checked = this.colorblind;
    this.applyColorblind(this.colorblind, { persist: false });
    this.updateDailyLabel();

    const action = new URLSearchParams(location.search).get('action');
    const saved = action ? null : loadSavedGame();
    if (action === 'daily') {
      this.startDaily();
      this.clearActionParam();
    } else if (action === 'new') {
      this.selectDifficulty('beginner');
      this.clearActionParam();
    } else if (saved) {
      this.newGame(saved.config, { restore: saved });
      this.toast('Partida recuperada. Sigue donde lo dejaste.');
    } else {
      this.selectDifficulty('beginner');
    }
  }

  clearActionParam() {
    try {
      history.replaceState(null, '', location.pathname + location.hash);
    } catch {
      // Sin History API no pasa nada.
    }
  }

  updateDailyLabel() {
    if (!this.dom.dailyDate) return;
    const now = new Date();
    this.dom.dailyDate.textContent = `${String(now.getUTCDate()).padStart(2, '0')}/${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  }

  collectDom() {
    const ids = [
      'installBtn',
      'soundBtn',
      'statsBtn',
      'themeOptions',
      'mineCounter',
      'timerValue',
      'scoreValue',
      'comboBadge',
      'comboValue',
      'flagModeBtn',
      'flagModeLabel',
      'hintBtn',
      'hintCount',
      'restartBtn',
      'boardShell',
      'board',
      'fxCanvas',
      'generatingOverlay',
      'generatingText',
      'generatingDetail',
      'resultOverlay',
      'resultKicker',
      'resultTitle',
      'resultSubtitle',
      'resultTime',
      'resultScore',
      'playAgainBtn',
      'showStatsBtn',
      'closeResultBtn',
      'statusMessage',
      'logicNote',
      'difficultyHint',
      'difficultyOptions',
      'customPanel',
      'customRows',
      'customCols',
      'customMines',
      'customError',
      'applyCustomBtn',
      'logicMode',
      'helpBtn',
      'visitCount',
      'helpDialog',
      'statsDialog',
      'statsContent',
      'resetStatsBtn',
      'toast',
      'privacyBtn',
      'termsBtn',
      'cookiesBtn',
      'privacyDialog',
      'termsDialog',
      'cookieBanner',
      'cookieAccept',
      'cookieReject',
      'cookieInfo',
      'manageConsentBtn',
      'deleteDataBtn',
      'deleteDataNote',
      'consentStatus',
      'consentDate',
      'exportDataBtn',
      'updateBtn',
      'dailyBtn',
      'dailyDate',
      'shareResultBtn',
      'cellSize',
      'colorblindMode',
    ];
    const dom = {};
    for (const id of ids) dom[id] = document.getElementById(id);
    return dom;
  }

  /* ------------------------------------------------------------------ temas */

  renderThemes() {
    this.dom.themeOptions.innerHTML = '';
    THEMES.forEach((theme) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'theme-chip';
      button.dataset.themeId = theme.id;
      button.setAttribute('role', 'radio');
      button.setAttribute('aria-checked', String(theme.id === this.theme));
      button.setAttribute('aria-label', `Temática ${theme.name}`);
      button.title = theme.description;
      button.style.setProperty('--sw-a', theme.colors[0]);
      button.style.setProperty('--sw-b', theme.colors[1]);
      button.innerHTML = `<span class="theme-swatch" aria-hidden="true"></span><span>${theme.short}</span>`;
      button.addEventListener('click', () => this.setTheme(theme.id));
      this.dom.themeOptions.append(button);
    });
  }

  setTheme(id, { silent = false } = {}) {
    this.theme = applyTheme(id);
    for (const button of this.dom.themeOptions.querySelectorAll('[data-theme-id]')) {
      button.setAttribute('aria-checked', String(button.dataset.themeId === this.theme));
    }
    if (!silent) {
      const theme = THEMES.find((t) => t.id === this.theme);
      this.toast(`Temática: ${theme?.name ?? this.theme}`);
    }
  }

  /* -------------------------------------------------------------- eventos UI */

  bindStaticEvents() {
    this.dom.soundBtn.addEventListener('click', () => {
      const muted = toggleMute();
      this.updateSoundButton();
      this.toast(muted ? 'Sonido silenciado' : 'Sonido activado');
    });

    this.dom.statsBtn.addEventListener('click', () => this.openStats());
    this.dom.helpBtn.addEventListener('click', () => openDialog(this.dom.helpDialog));

    this.dom.themeOptions.addEventListener('keydown', (event) => {
      const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];
      if (!keys.includes(event.key)) return;
      const buttons = [...this.dom.themeOptions.querySelectorAll('[data-theme-id]')];
      if (!buttons.length) return;
      const current = Math.max(
        0,
        buttons.findIndex((b) => b.dataset.themeId === this.theme),
      );
      let next;
      if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = buttons.length - 1;
      else {
        const dir = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
        next = (current + dir + buttons.length) % buttons.length;
      }
      buttons[next].focus();
      this.setTheme(buttons[next].dataset.themeId);
      event.preventDefault();
    });

    this.dom.restartBtn.addEventListener('click', () => this.restart());
    this.dom.hintBtn.addEventListener('click', () => this.useHint());
    this.dom.flagModeBtn.addEventListener('click', () => this.toggleFlagMode());
    this.dom.dailyBtn.addEventListener('click', () => this.startDaily());
    this.dom.shareResultBtn.addEventListener('click', () => this.shareResult());
    this.dom.cellSize.addEventListener('change', () => this.setCellSize(this.dom.cellSize.value));
    this.dom.colorblindMode.addEventListener('change', () =>
      this.applyColorblind(this.dom.colorblindMode.checked),
    );
    this.dom.updateBtn.addEventListener('click', () => this.activateUpdate());

    this.dom.playAgainBtn.addEventListener('click', () => this.restart());
    this.dom.showStatsBtn.addEventListener('click', () => this.openStats());
    this.dom.resultOverlay.addEventListener('close', () => this.restoreFocusAfterResult());
    this.bindBoardEvents();

    this.dom.difficultyOptions.addEventListener('click', (event) => {
      const button = event.target.closest('[data-difficulty]');
      if (button) this.selectDifficulty(button.dataset.difficulty);
    });

    this.dom.logicMode.addEventListener('change', () => {
      this.logicMode = this.dom.logicMode.checked;
      try {
        localStorage.setItem('minamix.logicMode', this.logicMode ? '1' : '0');
      } catch {
        // Sin persistencia disponible.
      }
      if (this.game && this.game.status === 'idle') {
        this.restart();
      } else {
        this.toast('Lógica pura se aplicará en la próxima partida.');
      }
    });

    for (const input of [this.dom.customRows, this.dom.customCols, this.dom.customMines]) {
      input.addEventListener('input', () => this.validateCustomInputs());
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          this.applyCustom();
        }
      });
    }
    this.dom.applyCustomBtn.addEventListener('click', () => this.applyCustom());

    this.dom.resetStatsBtn.addEventListener('click', () => this.handleResetStats());

    window.addEventListener('orientationchange', () => this.fitBoard());
    document.addEventListener('keydown', (event) => this.onGlobalKeydown(event));
    for (const dialog of document.querySelectorAll('dialog')) {
      dialog.addEventListener('dialog:open', () => this.pauseForDialog());
      dialog.addEventListener('close', () => this.resumeFromDialog());
    }
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.game?.pause();
        this.persistGame();
      } else {
        this.game?.resume();
      }
    });
    window.addEventListener('pagehide', () => {
      this.game?.pause();
      this.persistGame();
    });
    window.addEventListener('pageshow', () => this.game?.resume());
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (this.updateRequested) window.location.reload();
      });
    }
  }

  pauseForDialog() {
    const game = this.game;
    if (!game || game.status !== 'playing' || game.paused) return;
    this.resumeAfterDialog = true;
    game.pause();
  }

  resumeFromDialog() {
    if (!this.resumeAfterDialog) return;
    this.resumeAfterDialog = false;
    const game = this.game;
    if (game && game.status === 'playing' && game.paused) game.resume();
  }

  updateSoundButton() {
    const muted = isMuted();
    this.dom.soundBtn.setAttribute('aria-pressed', String(muted));
    this.dom.soundBtn.setAttribute('aria-label', muted ? 'Activar sonido' : 'Silenciar sonido');
    this.dom.soundBtn.querySelector('use')?.setAttribute('href', muted ? '#i-muted' : '#i-sound');
  }

  isIOS() {
    return (
      /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    );
  }

  initInstall() {
    const standalone =
      window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
    if (standalone) {
      this.dom.installBtn.hidden = true;
    } else if (this.isIOS()) {
      this.installMode = 'ios';
      this.dom.installBtn.hidden = false;
    }

    initPWA({
      onInstallAvailable: (prompt) => {
        this.installPrompt = prompt;
        this.installMode = 'prompt';
        this.dom.installBtn.hidden = false;
      },
      onInstalled: () => {
        this.dom.installBtn.hidden = true;
        this.toast('MinaMix instalado. ¡A jugar sin conexión!');
      },
      onUpdateAvailable: (activate) => this.offerUpdate(activate),
    });

    this.dom.installBtn.addEventListener('click', async () => {
      if (this.installMode === 'ios') {
        openDialog(this.dom.helpDialog);
        this.toast('En iOS: Compartir → Añadir a pantalla de inicio.');
        return;
      }
      if (!this.installPrompt) {
        openDialog(this.dom.helpDialog);
        return;
      }
      const accepted = await this.installPrompt();
      if (accepted) this.dom.installBtn.hidden = true;
    });
  }

  offerUpdate(activate) {
    this.updateActivate = activate;
    this.dom.updateBtn.hidden = false;
    this.dom.updateBtn.disabled = false;
    this.toast('Nueva versión disponible. Pulsa Actualizar.');
  }

  activateUpdate() {
    if (!this.updateActivate) return;
    this.updateRequested = true;
    this.dom.updateBtn.disabled = true;
    this.dom.updateBtn.hidden = true;
    this.updateActivate();
    this.toast('Actualizando MinaMix…');
    setTimeout(() => {
      if (this.updateRequested) window.location.reload();
    }, 2500);
  }

  onGlobalKeydown(event) {
    if (event.defaultPrevented) return;
    const target = event.target;
    if (
      target instanceof HTMLElement &&
      (target.matches('input, textarea, select') || target.isContentEditable)
    ) {
      return;
    }
    if (document.querySelector('dialog[open]')) return;

    switch (event.key.toLowerCase()) {
      case 'r':
        event.preventDefault();
        this.restart();
        break;
      case 't':
        event.preventDefault();
        this.setTheme(cycleTheme(this.theme));
        break;
      case 'f':
        event.preventDefault();
        this.toggleFlagMode();
        break;
      case 'm':
        event.preventDefault();
        this.dom.soundBtn.click();
        break;
      case 'h':
        event.preventDefault();
        this.useHint();
        break;
      case 'escape':
        break;
      default:
        break;
    }
  }

  /* -------------------------------------------------------------- dificultad */

  selectDifficulty(difficulty) {
    if (difficulty === 'custom') {
      this.dom.customPanel.hidden = false;
      this.dom.difficultyOptions.querySelector('[data-difficulty="custom"]')?.classList.add('pending');
      this.validateCustomInputs();
      this.toast('Ajusta el tablero y pulsa Aplicar.');
      return;
    }

    this.difficulty = difficulty;
    for (const button of this.dom.difficultyOptions.querySelectorAll('[data-difficulty]')) {
      button.classList.remove('pending');
      button.setAttribute('aria-pressed', String(button.dataset.difficulty === difficulty));
    }
    this.dom.customPanel.hidden = true;
    this.startPreset(difficulty);
  }

  startPreset(difficulty) {
    const config = buildConfig({ difficulty, logicMode: this.logicMode, theme: this.theme });
    if (difficulty === 'expert' && window.matchMedia('(max-width: 640px)').matches) {
      const rows = config.rows;
      config.rows = config.cols;
      config.cols = rows;
      config.label = 'Experto (vertical)';
      this.toast('Experto en vertical: 16 columnas para jugar cómodo en el móvil.');
    }
    this.newGame(config);
  }

  validateCustomInputs() {
    const rows = Number(this.dom.customRows.value);
    const cols = Number(this.dom.customCols.value);
    const mines = Number(this.dom.customMines.value);
    const check = validateCustom({ rows, cols, mines });

    if (Number.isFinite(rows) && Number.isFinite(cols) && rows >= 5 && cols >= 5) {
      this.dom.customMines.max = String(maxMines(rows, cols));
    }

    this.dom.customError.hidden = check.ok;
    this.dom.customError.textContent = check.ok ? '' : check.errors[0];
    this.dom.applyCustomBtn.disabled = !check.ok;
    return check;
  }

  applyCustom() {
    const check = this.validateCustomInputs();
    if (!check.ok) return;
    const config = buildConfig({
      difficulty: 'custom',
      rows: check.rows,
      cols: check.cols,
      mines: check.mines,
      logicMode: this.logicMode,
      theme: this.theme,
    });
    this.newGame(config);
  }

  /* --------------------------------------------------------------- partidas */

  newGame(config, { restore = null } = {}) {
    if (this.game) this.game.destroy();
    this.clearLongPress();
    this.suppressClick = null;
    this.gameToken++;
    if (!restore) clearSavedGame();
    this.config = { ...config };
    this.difficulty = config.difficulty;
    this.logicMode = Boolean(config.logicMode);
    this.dom.logicMode.checked = this.logicMode;
    this.flagMode = false;
    this.updateFlagMode({ silent: true });
    this.recordedGame = null;
    this.lastResult = null;
    this.fx.clear();
    this.hideResult({ restoreFocus: false });
    this.hideGenerating();
    this.clearHintTarget();
    this.dom.logicNote.hidden = true;
    this.dom.logicNote.textContent = '';
    this.dom.statusMessage.textContent = restore
      ? 'Partida recuperada. Sigue donde lo dejaste.'
      : 'Primer clic siempre seguro. ¡Elige una casilla!';
    this.dom.mineCounter.textContent = padMines(config.mines);
    this.dom.timerValue.textContent = '00:00';
    this.dom.scoreValue.textContent = '0';
    this.hideCombo();
    this.dom.hintCount.textContent = '2';
    this.dom.hintBtn.disabled = false;
    this.dom.flagModeBtn.disabled = false;
    this.dom.shareResultBtn.disabled = true;
    this.dom.difficultyHint.textContent = config.dailyKey
      ? `Reto diario ${config.dailyKey} · ${config.cols}×${config.rows} · ${config.mines} minas`
      : `${config.cols}×${config.rows} · ${config.mines} minas`;

    for (const button of this.dom.difficultyOptions.querySelectorAll('[data-difficulty]')) {
      button.classList.remove('pending');
      button.setAttribute('aria-pressed', String(button.dataset.difficulty === this.difficulty));
    }
    this.dom.dailyBtn.setAttribute('aria-pressed', String(Boolean(config.dailyKey)));
    if (config.dailyKey) {
      const [, month, day] = config.dailyKey.split('-');
      this.dom.dailyDate.textContent = `${day}/${month}`;
    } else {
      this.updateDailyLabel();
    }

    if (config.difficulty === 'custom') {
      this.dom.customPanel.hidden = false;
      this.dom.customRows.value = String(config.rows);
      this.dom.customCols.value = String(config.cols);
      this.dom.customMines.value = String(config.mines);
      this.validateCustomInputs();
    } else {
      this.dom.customPanel.hidden = true;
    }

    this.renderEmptyBoard(config.rows, config.cols);
    this.game = new Game(this.config, this.buildHooks());

    if (restore && this.game.restoreState(restore)) {
      this.dom.mineCounter.textContent = padMines(this.game.board.remainingMines());
      this.dom.hintCount.textContent = String(this.game.hintsLeft);
      this.dom.hintBtn.disabled = this.game.hintsLeft <= 0;
      this.dom.timerValue.textContent = clock(this.game.elapsed);
      this.dom.statusMessage.textContent = 'Partida recuperada. Sigue donde lo dejaste.';
      if (this.game.logicFallback) {
        this.dom.logicNote.hidden = false;
        this.dom.logicNote.textContent = 'Partida restaurada con tablero asistido (pista extra).';
      }
      this.refreshBoard();
    }

    this.fitBoard();
  }

  restart() {
    if (!this.config) return;
    if (this.config.dailyKey) {
      this.startDaily(this.config.dailyKey);
      return;
    }
    const rest = { ...this.config };
    delete rest.seed;
    const config = { ...rest, logicMode: this.logicMode };
    if (config.difficulty === 'expert') {
      const narrow = window.matchMedia('(max-width: 640px)').matches;
      config.rows = narrow ? 30 : 16;
      config.cols = narrow ? 16 : 30;
      config.label = narrow ? 'Experto (vertical)' : 'Experto';
    }
    this.newGame(config);
  }

  startDaily(key = todayKey()) {
    const config = {
      difficulty: 'daily',
      label: 'Reto diario',
      rows: 16,
      cols: 16,
      mines: 40,
      logicMode: false,
      theme: this.theme,
      logicBudget: 0,
      seed: hashSeed(`minamix-daily-${key}`),
      dailyKey: key,
    };
    this.newGame(config);
    const center = Math.floor(config.rows / 2) * config.cols + Math.floor(config.cols / 2);
    this.openCell(center);
    this.toast(
      key === todayKey()
        ? 'Reto diario: mismo tablero para todos. ¡A por tu mejor tiempo!'
        : `Reto diario del ${key}.`,
    );
  }

  shareResult() {
    const result = this.lastResult;
    if (!result) {
      this.toast('Termina una partida para compartir el resultado.');
      return;
    }
    const config = this.config || {};
    const label = config.dailyKey
      ? `Reto diario ${config.dailyKey}`
      : config.difficulty === 'custom'
        ? `Personalizado ${config.cols}×${config.rows}`
        : DIFFICULTY_LABELS[config.difficulty] || 'Partida';
    const outcome = result.won ? '¡Ganado!' : 'Boom';
    const text = `MinaMix · ${label} · ${formatTime(result.time)} · ${outcome} · ${Number(result.score || 0).toLocaleString('es-ES')} pts`;
    const baseUrl = location.origin + location.pathname;
    const url = config.dailyKey === todayKey() ? `${baseUrl}?action=daily` : baseUrl;

    if (navigator.share) {
      navigator.share({ title: 'MinaMix', text, url }).catch(() => {});
      return;
    }
    const payload = `${text}\n${url}`;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(payload).then(
        () => this.toast('Resultado copiado al portapapeles.'),
        () => this.copyFallback(payload),
      );
    } else {
      this.copyFallback(payload);
    }
  }

  setCellSize(mode) {
    this.cellSizeMode = ['auto', 'compact', 'comfortable'].includes(mode) ? mode : 'auto';
    try {
      localStorage.setItem('minamix.cellSize', this.cellSizeMode);
    } catch {
      // Sin persistencia.
    }
    this.dom.cellSize.value = this.cellSizeMode;
    this.fitBoard();
  }

  applyColorblind(enabled, { persist = true } = {}) {
    this.colorblind = Boolean(enabled);
    document.documentElement.classList.toggle('cb', this.colorblind);
    this.dom.colorblindMode.checked = this.colorblind;
    if (persist) {
      try {
        localStorage.setItem('minamix.colorblind', this.colorblind ? '1' : '0');
      } catch {
        // Sin persistencia.
      }
    }
  }

  persistGame() {
    if (!this.game) return;
    const snapshot = this.game.toSnapshot();
    if (snapshot) saveGame(snapshot);
  }

  buildHooks() {
    const token = this.gameToken;
    const guard = (fn) => (payload) => {
      if (this.gameToken !== token) return;
      fn(payload);
    };
    return {
      onStatus: guard((status) => this.onStatus(status)),
      onTick: guard((seconds) => {
        this.dom.timerValue.textContent = clock(seconds);
      }),
      onReveal: guard((payload) => {
        this.onReveal(payload);
        this.persistGame();
      }),
      onFlag: guard((payload) => {
        this.onFlag(payload);
        this.persistGame();
      }),
      onScore: guard((score) => {
        this.dom.scoreValue.textContent = Number(score).toLocaleString('es-ES');
      }),
      onCombo: guard(({ combo }) => this.onCombo(combo)),
      onWin: guard((result) => this.onWin(result)),
      onLose: guard((result) => this.onLose(result)),
      onGenerating: guard((payload) => this.onGenerating(payload)),
      onProgress: guard((progress) => this.onProgress(progress)),
      onLogicResult: guard((result) => this.onLogicResult(result)),
      onHint: guard((payload) => {
        this.onHint(payload);
        this.persistGame();
      }),
      onMismatch: guard(() => {
        sfx.mismatch();
        this.toast('Las banderas no coinciden con el número.');
      }),
    };
  }

  onStatus(status) {
    if (status === 'generating') {
      this.dom.hintBtn.disabled = true;
      this.dom.flagModeBtn.disabled = true;
      this.dom.statusMessage.textContent = 'Preparando el tablero…';
      return;
    }

    if (status === 'playing') {
      this.hideGenerating();
      this.dom.hintBtn.disabled = false;
      this.dom.flagModeBtn.disabled = false;
      this.dom.hintCount.textContent = String(this.game?.hintsLeft ?? 2);
      this.dom.statusMessage.textContent = this.config?.logicMode
        ? 'Tablero de lógica pura. Sin adivinanzas.'
        : 'Cuidado con las minas. Marca las que creas seguras.';
      return;
    }

    if (status === 'won' || status === 'lost') {
      this.hideGenerating();
      this.dom.hintBtn.disabled = true;
      this.dom.flagModeBtn.disabled = true;
      this.dom.statusMessage.textContent =
        status === 'won' ? '¡Victoria! Has despejado todo el tablero.' : '¡Boom! Has pisado una mina.';
    }
  }

  onGenerating({ logic }) {
    if (logic) {
      this.showGenerating();
      this.dom.statusMessage.textContent = 'Generando un tablero verificable…';
      this.dom.generatingDetail.textContent = 'Buscando una partida que se resuelva solo con lógica.';
    }
  }

  onProgress({ attempts, elapsed, budgetMs }) {
    this.dom.generatingDetail.textContent = `Intento ${attempts} · ${(elapsed / 1000).toFixed(1)} s de ${(budgetMs / 1000).toFixed(0)} s`;
  }

  onLogicResult({ verified, attempts, elapsed }) {
    this.dom.logicNote.hidden = false;
    if (verified) {
      this.dom.logicNote.textContent = `Lógica pura verificada (${attempts} intento${attempts === 1 ? '' : 's'} · ${(elapsed / 1000).toFixed(1)} s).`;
    } else {
      this.dom.logicNote.textContent =
        'No se encontró un tablero 100% lógico a tiempo: se añadió una pista extra.';
    }
  }

  onReveal(payload) {
    if (!payload) return;
    if (payload.hitMine) {
      if (payload.exploded >= 0 && this.cells[payload.exploded]) {
        this.updateCell(payload.exploded);
      }
      return;
    }
    for (const idx of payload.cells) this.updateCell(idx, { animate: true });
    if (payload.cells.length > 3) sfx.cascade(payload.cells.length);
    else if (payload.cells.length > 0) sfx.dig();
    if (payload.first) {
      this.dom.statusMessage.textContent = this.config?.logicMode
        ? 'Área inicial despejada. El resto se puede deducir.'
        : 'Área inicial despejada. ¡Buena suerte!';
    }
  }

  onFlag({ idx, flagged, remaining }) {
    this.dom.mineCounter.textContent = padMines(remaining);
    sfx.flag(flagged);
    if (navigator.vibrate) navigator.vibrate(flagged ? 18 : 10);
    this.updateCell(idx);
  }

  onCombo(combo) {
    if (combo >= 2) {
      this.dom.comboBadge.hidden = false;
      this.dom.comboValue.textContent = `×${combo}`;
      this.dom.comboBadge.style.animation = 'none';
      void this.dom.comboBadge.offsetWidth;
      this.dom.comboBadge.style.animation = '';
      clearTimeout(this.comboTimer);
      this.comboTimer = setTimeout(() => this.hideCombo(), COMBO_WINDOW_MS + 400);
    } else if (combo === 0) {
      this.hideCombo();
    }
  }

  hideCombo() {
    clearTimeout(this.comboTimer);
    this.dom.comboBadge.hidden = true;
  }

  onWin(result) {
    sfx.win();
    if (navigator.vibrate) navigator.vibrate([30, 50, 30, 50, 90]);
    clearSavedGame();
    this.clearHintTarget();
    this.refreshBoard();
    this.dom.mineCounter.textContent = padMines(this.game?.board?.remainingMines() ?? 0);
    this.fx.celebrate();
    this.showResult({ won: true, ...result });
    this.recordResult(true, result);
  }

  onLose(result) {
    sfx.explode();
    if (navigator.vibrate) navigator.vibrate([80, 40, 120]);
    clearSavedGame();
    this.clearHintTarget();
    this.refreshBoard();
    if (result.exploded >= 0 && this.cells[result.exploded]) {
      const cellRect = this.cells[result.exploded].getBoundingClientRect();
      const shellRect = this.dom.boardShell.getBoundingClientRect();
      this.fx.explode(
        cellRect.left - shellRect.left + cellRect.width / 2,
        cellRect.top - shellRect.top + cellRect.height / 2,
      );
    }
    this.showResult({ won: false, ...result });
    this.recordResult(false, result);
  }

  recordResult(won, result) {
    if (!this.game || this.recordedGame === this.game) return;
    this.recordedGame = this.game;
    recordGame({
      difficulty: this.config?.difficulty || 'custom',
      won,
      time: result.time,
      score: result.score,
      combo: result.combo ?? this.game.combo ?? 0,
    });
  }

  async useHint() {
    if (!this.game || this.game.status !== 'playing') {
      this.toast('La pista estará disponible durante la partida.');
      return;
    }
    if (this.game.hintsLeft <= 0) {
      this.toast('No quedan pistas en esta partida.');
      return;
    }
    const hint = await this.game.hint();
    if (!hint) this.toast('No se pudo calcular una pista segura ahora mismo.');
  }

  onHint({ idx, remaining, source, risk = null, suggested = false }) {
    this.dom.hintCount.textContent = String(remaining);
    this.dom.hintBtn.disabled = remaining <= 0;
    sfx.hint();
    if (suggested) {
      this.highlightHint(idx);
      const pct = Math.round((Number(risk) || 0) * 100);
      this.toast(`No hay jugada segura demostrable. La casilla marcada tiene ~${pct}% de riesgo.`);
    } else {
      this.toast(
        source === 'probability'
          ? 'Pista: casilla segura despejada.'
          : 'Pista lógica: casilla segura despejada.',
      );
    }
  }

  highlightHint(idx) {
    this.clearHintTarget();
    const cell = this.cells[idx];
    if (!cell) return;
    cell.classList.add('hint-target');
    cell.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    this.hintTimer = setTimeout(() => this.clearHintTarget(), 4200);
  }

  clearHintTarget() {
    clearTimeout(this.hintTimer);
    this.hintTimer = null;
    for (const cell of this.cells) cell?.classList.remove('hint-target');
  }

  toggleFlagMode({ silent = false } = {}) {
    this.flagMode = !this.flagMode;
    this.updateFlagMode({ silent });
    if (navigator.vibrate) navigator.vibrate(12);
  }

  updateFlagMode({ silent = false } = {}) {
    this.dom.flagModeBtn.setAttribute('aria-pressed', String(this.flagMode));
    this.dom.flagModeBtn.setAttribute(
      'aria-label',
      this.flagMode ? 'Modo bandera activo' : 'Modo excavar activo',
    );
    this.dom.flagModeLabel.textContent = this.flagMode ? 'Bandera' : 'Excavar';
    this.dom.flagModeBtn.querySelector('use')?.setAttribute('href', this.flagMode ? '#i-flag' : '#i-shovel');
    if (!silent) this.toast(this.flagMode ? 'Modo bandera activado' : 'Modo excavar activado');
  }

  /* ---------------------------------------------------------------- tablero */

  renderEmptyBoard(rows, cols) {
    this.dom.board.innerHTML = '';
    this.dom.board.style.setProperty('--cols', cols);
    this.dom.board.setAttribute('aria-rowcount', String(rows));
    this.dom.board.setAttribute('aria-colcount', String(cols));
    this.cells = new Array(rows * cols);

    for (let row = 0; row < rows; row++) {
      const rowEl = document.createElement('div');
      rowEl.className = 'board-row';
      rowEl.setAttribute('role', 'row');
      for (let col = 0; col < cols; col++) {
        const idx = row * cols + col;
        const cell = document.createElement('button');
        cell.type = 'button';
        cell.className = 'cell hidden';
        cell.dataset.idx = String(idx);
        cell.setAttribute('role', 'gridcell');
        cell.setAttribute('aria-label', this.cellLabel(idx));
        cell.tabIndex = idx === 0 ? 0 : -1;
        this.cells[idx] = cell;
        rowEl.append(cell);
      }
      this.dom.board.append(rowEl);
    }
  }

  /** Devuelve la casilla del tablero asociada a un evento, si la hay. */
  cellFromEvent(event) {
    const target = event.target;
    if (!(target instanceof Element)) return null;
    const cell = target.closest('.cell[data-idx]');
    return cell instanceof HTMLElement ? cell : null;
  }

  clearLongPress() {
    if (this.longPress?.timer) clearTimeout(this.longPress.timer);
    this.longPress = null;
  }

  /** Delegación: un único conjunto de listeners para todo el tablero. */
  bindBoardEvents() {
    const board = this.dom.board;

    board.addEventListener('click', (event) => {
      const cell = this.cellFromEvent(event);
      if (cell) this.onCellClick(Number(cell.dataset.idx));
    });

    board.addEventListener('contextmenu', (event) => {
      const cell = this.cellFromEvent(event);
      if (!cell) return;
      event.preventDefault();
      this.clearLongPress();
      const idx = Number(cell.dataset.idx);
      if (this.isClickSuppressed(idx)) return;
      this.flagCell(idx);
    });

    board.addEventListener('mousedown', (event) => {
      if (event.button !== 1) return;
      const cell = this.cellFromEvent(event);
      if (!cell) return;
      event.preventDefault();
      this.openCell(Number(cell.dataset.idx));
    });

    board.addEventListener('keydown', (event) => {
      const cell = this.cellFromEvent(event);
      if (cell) this.onCellKeydown(event, Number(cell.dataset.idx));
    });

    board.addEventListener('focusin', (event) => {
      const cell = this.cellFromEvent(event);
      if (!cell) return;
      for (const other of this.cells) {
        if (other && other !== cell && other.tabIndex !== -1) other.tabIndex = -1;
      }
      cell.tabIndex = 0;
    });

    board.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse') return;
      const cell = this.cellFromEvent(event);
      if (!cell) return;
      this.clearLongPress();
      const idx = Number(cell.dataset.idx);
      this.longPress = {
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        idx,
        timer: setTimeout(() => {
          this.longPress = null;
          this.suppressClick = { idx, until: performance.now() + 500 };
          this.flagCell(idx);
        }, 430),
      };
    });

    document.addEventListener('pointermove', (event) => {
      if (!this.longPress || event.pointerId !== this.longPress.pointerId) return;
      if (Math.hypot(event.clientX - this.longPress.x, event.clientY - this.longPress.y) > 12) {
        this.clearLongPress();
      }
    });

    window.addEventListener('pointerup', () => this.clearLongPress());
    window.addEventListener('pointercancel', () => this.clearLongPress());
  }

  isClickSuppressed(idx) {
    return Boolean(
      this.suppressClick && this.suppressClick.idx === idx && performance.now() < this.suppressClick.until,
    );
  }

  onCellClick(idx) {
    if (this.isClickSuppressed(idx)) return;
    if (this.flagMode) this.flagCell(idx);
    else this.openCell(idx);
  }

  openCell(idx) {
    if (!this.game) return;
    this.clearHintTarget();
    const result = this.game.open(idx);
    if (result && typeof result.catch === 'function') {
      result.catch((error) => {
        this.toast(error?.message || 'No se pudo iniciar la partida.');
        this.hideGenerating();
      });
    }
  }

  flagCell(idx) {
    if (!this.game) return;
    this.clearHintTarget();
    this.game.toggleFlag(idx);
  }

  onCellKeydown(event, idx) {
    const cols = this.config?.cols || 1;
    const rows = this.config?.rows || 1;
    const row = Math.floor(idx / cols);
    const col = idx % cols;

    const move = (r, c) => {
      const nr = Math.max(0, Math.min(rows - 1, r));
      const nc = Math.max(0, Math.min(cols - 1, c));
      const target = this.cells[nr * cols + nc];
      if (!target) return;
      this.cells.forEach((cell) => {
        if (cell) cell.tabIndex = -1;
      });
      target.tabIndex = 0;
      target.focus();
      event.preventDefault();
    };

    switch (event.key) {
      case 'ArrowUp':
        move(row - 1, col);
        break;
      case 'ArrowDown':
        move(row + 1, col);
        break;
      case 'ArrowLeft':
        move(row, col - 1);
        break;
      case 'ArrowRight':
        move(row, col + 1);
        break;
      case 'Home':
        move(row, 0);
        break;
      case 'End':
        move(row, cols - 1);
        break;
      case 'Enter':
      case ' ':
        event.preventDefault();
        this.openCell(idx);
        break;
      case 'f':
      case 'F':
        event.preventDefault();
        this.flagCell(idx);
        break;
      default:
        break;
    }
  }

  cellLabel(idx) {
    const board = this.game?.board;
    const cols = this.config?.cols || 1;
    const row = Math.floor(idx / cols) + 1;
    const col = (idx % cols) + 1;
    const prefix = `Fila ${row}, columna ${col}`;
    if (!board) return `${prefix}, oculta`;
    if (board.exploded === idx) return `${prefix}, mina explosionada`;
    if (board.revealed[idx]) {
      if (board.mines[idx]) return `${prefix}, mina`;
      const n = board.adjacent[idx];
      return n > 0 ? `${prefix}, ${n} mina${n === 1 ? '' : 's'} alrededor` : `${prefix}, despejada`;
    }
    if (board.flagged[idx]) {
      if (this.game?.isOver && !board.mines[idx]) return `${prefix}, bandera incorrecta`;
      return `${prefix}, bandera`;
    }
    if (this.game?.isOver && board.mines[idx]) return `${prefix}, mina`;
    return `${prefix}, oculta`;
  }

  updateCell(idx, { animate = false } = {}) {
    const cell = this.cells[idx];
    if (!cell) return;
    const board = this.game?.board;
    const over = this.game?.isOver;

    cell.className = 'cell';
    cell.textContent = '';

    if (board) {
      if (board.exploded === idx) {
        cell.classList.add('revealed', 'mine', 'exploded');
      } else if (board.revealed[idx]) {
        cell.classList.add('revealed');
        if (board.mines[idx]) {
          cell.classList.add('mine');
        } else if (board.adjacent[idx] > 0) {
          cell.classList.add(`number-${board.adjacent[idx]}`);
          cell.textContent = String(board.adjacent[idx]);
        }
      } else if (board.flagged[idx]) {
        cell.classList.add('hidden', 'flagged');
        if (over && !board.mines[idx]) cell.classList.add('wrong-flag');
      } else if (over && board.mines[idx]) {
        cell.classList.add('hidden', 'mine', 'mine-shown');
      } else {
        cell.classList.add('hidden');
      }
    } else {
      cell.classList.add('hidden');
    }

    cell.setAttribute('aria-label', this.cellLabel(idx));

    if (animate) {
      cell.classList.add('just-revealed');
      cell.addEventListener('animationend', () => cell.classList.remove('just-revealed'), { once: true });
    }
  }

  refreshBoard() {
    for (let i = 0; i < this.cells.length; i++) this.updateCell(i);
  }

  fitBoard() {
    if (!this.config) return;
    const shell = this.dom.boardShell;
    const styles = getComputedStyle(shell);
    const padding = parseFloat(styles.paddingLeft) + parseFloat(styles.paddingRight);
    const available = Math.max(160, shell.clientWidth - padding - 6);
    const cols = this.config.cols;
    const narrow = window.innerWidth <= 720;
    const gap = narrow ? (cols >= 16 ? 1 : 2) : 3;
    const ideal = Math.floor((available - (cols - 1) * gap) / cols);
    let cell;
    if (this.cellSizeMode === 'comfortable') cell = Math.max(22, Math.min(40, ideal));
    else if (this.cellSizeMode === 'compact') cell = Math.max(12, Math.min(22, ideal));
    else cell = Math.max(14, Math.min(34, ideal));
    shell.style.setProperty('--cell', `${cell}px`);
    shell.style.setProperty('--gap', `${gap}px`);
    this.dom.board.style.setProperty('--cols', cols);
    this.fx.resize();
  }

  /* ------------------------------------------------------------- overlays */

  showGenerating() {
    this.dom.generatingOverlay.hidden = false;
  }

  hideGenerating() {
    this.dom.generatingOverlay.hidden = true;
  }

  showResult({ won, time, score }) {
    this.lastResult = { won, time, score };
    const active = document.activeElement;
    this.lastFocused =
      active instanceof HTMLElement && !this.dom.resultOverlay.contains(active) ? active : null;
    this.dom.shareResultBtn.disabled = false;
    const card = this.dom.resultOverlay.querySelector('.result-card');
    card?.classList.toggle('win', won);
    card?.classList.toggle('lose', !won);
    this.dom.resultKicker.textContent = won ? '¡Victoria!' : 'Partida terminada';
    this.dom.resultTitle.textContent = won ? '¡Tablero despejado!' : '¡Boom!';
    this.dom.resultSubtitle.textContent = won
      ? this.config?.logicMode
        ? 'Resuelto sin adivinar. Lógica pura de verdad.'
        : 'Has encontrado todas las minas.'
      : 'Has pisado una mina. Otra vez será.';
    this.dom.resultTime.textContent = formatTime(time);
    this.dom.resultScore.textContent = Number(score || 0).toLocaleString('es-ES');
    this._restoreResultFocus = true;
    openDialog(this.dom.resultOverlay);
    setTimeout(() => this.dom.playAgainBtn.focus({ preventScroll: true }), 60);
  }

  hideResult({ restoreFocus = true } = {}) {
    this._restoreResultFocus = restoreFocus;
    const dialog = this.dom.resultOverlay;
    if (dialog instanceof HTMLDialogElement && dialog.open) {
      dialog.close();
      return;
    }
    if (restoreFocus) this.restoreFocusAfterResult();
  }

  restoreFocusAfterResult() {
    if (this._restoreResultFocus === false) {
      this._restoreResultFocus = true;
      this.lastFocused = null;
      return;
    }
    const target = this.lastFocused;
    this.lastFocused = null;
    if (target && target.isConnected && !this.dom.resultOverlay.contains(target)) {
      target.focus({ preventScroll: true });
      return;
    }
    const fallback = this.cells.find((cell) => cell && cell.tabIndex === 0) || this.cells.find(Boolean);
    fallback?.focus({ preventScroll: true });
  }

  /* ------------------------------------------------------------- diálogos */

  openStats() {
    this.renderStatsContent();
    openDialog(this.dom.statsDialog);
  }

  renderStatsContent() {
    this.dom.statsContent.innerHTML = renderStatsHTML(loadStats());
  }

  handleResetStats() {
    if (!this.armedReset) {
      this.armedReset = true;
      this.dom.resetStatsBtn.textContent = '¿Seguro? Pulsa otra vez';
      setTimeout(() => {
        this.armedReset = false;
        this.dom.resetStatsBtn.textContent = 'Borrar récords';
      }, 3200);
      return;
    }
    this.armedReset = false;
    this.dom.resetStatsBtn.textContent = 'Borrar récords';
    resetStats();
    this.renderStatsContent();
    this.toast('Récords borrados.');
  }

  copyFallback(text) {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    let copied = false;
    try {
      copied = document.execCommand('copy');
    } catch {
      copied = false;
    }
    area.remove();
    if (copied) this.toast('Resultado copiado al portapapeles.');
    else this.toast(text, { duration: 5000 });
  }

  toast(message, { duration = 2300 } = {}) {
    const el = this.dom.toast;
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => el.classList.remove('show'), duration);
  }
}
