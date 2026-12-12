import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  await page.reload();
  await page.waitForFunction(() => Boolean(window.minamix));
});

test('carga, consentimiento y primer clic seguro', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await expect(page.locator('#cookieBanner')).toBeVisible();
  await page.getByRole('button', { name: 'Aceptar', exact: true }).click();
  await expect(page.locator('#cookieBanner')).toBeHidden();

  await page.locator('.cell[data-idx="40"]').click();
  await expect.poll(() => page.evaluate(() => window.minamix.game.status)).toBe('playing');

  const revealed = await page.evaluate(
    () => Array.from(window.minamix.game.board.revealed).filter(Boolean).length,
  );
  expect(revealed).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('el reto diario usa semilla fija y se restaura al recargar', async ({ page }) => {
  await page.getByRole('button', { name: /Reto diario/ }).click();
  await expect.poll(() => page.evaluate(() => window.minamix.config.difficulty)).toBe('daily');

  const seed = await page.evaluate(() => window.minamix.game.seed);
  await page.waitForTimeout(1100);
  await page.reload();

  await expect.poll(() => page.evaluate(() => window.minamix.game?.seed)).toBe(seed);
  expect(await page.evaluate(() => window.minamix.game.status)).toBe('playing');
});

test('las cuatro temáticas cambian data-theme', async ({ page }) => {
  for (const theme of ['retro', 'sonar', 'zen', 'neon']) {
    await page.locator(`.theme-chip[data-theme-id="${theme}"]`).click();
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(theme);
  }
});

test('la mina pisada se marca como explosionada', async ({ page }) => {
  await page.locator('.cell[data-idx="40"]').click();
  await expect.poll(() => page.evaluate(() => window.minamix.game.status)).toBe('playing');

  const mine = await page.evaluate(() => {
    const board = window.minamix.game.board;
    for (let i = 0; i < board.total; i++) if (!board.revealed[i] && board.mines[i]) return i;
    return -1;
  });
  expect(mine).toBeGreaterThanOrEqual(0);

  await page.evaluate((idx) => window.minamix.game.open(idx), mine);
  await expect.poll(() => page.evaluate(() => window.minamix.game.status)).toBe('lost');
  await expect(page.locator('.cell.exploded')).toHaveCount(1);
});

test('el contador de minas se pone a cero al ganar', async ({ page }) => {
  await page.locator('.cell[data-idx="40"]').click();
  await expect.poll(() => page.evaluate(() => window.minamix.game.status)).toBe('playing');

  await page.evaluate(() => {
    const game = window.minamix.game;
    const board = game.board;
    const safe = [];
    for (let i = 0; i < board.total; i++) if (!board.revealed[i] && !board.mines[i]) safe.push(i);
    const last = safe.pop();
    for (const idx of safe) board.revealCell(idx, []);
    game.open(last);
  });

  await expect.poll(() => page.evaluate(() => window.minamix.game.status)).toBe('won');
  await expect(page.locator('#mineCounter')).toHaveText('000');
});

test('el modo lógica pura se conserva al recargar', async ({ page }) => {
  const checkbox = page.locator('#logicMode');
  await checkbox.check();
  await page.reload();
  await page.waitForFunction(() => Boolean(window.minamix));
  await expect(checkbox).toBeChecked();
});

test('el tablero responde al teclado con delegación', async ({ page }) => {
  await page.locator('.cell[data-idx="40"]').focus();
  await page.keyboard.press('ArrowRight');
  expect(await page.evaluate(() => document.activeElement?.dataset?.idx)).toBe('41');
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => window.minamix.game.status)).toBe('playing');
});

test('el resultado atrapa el foco y lo devuelve al cerrar', async ({ page }) => {
  await page.locator('.cell[data-idx="40"]').click();
  await expect.poll(() => page.evaluate(() => window.minamix.game.status)).toBe('playing');

  await page.evaluate(() => {
    const board = window.minamix.game.board;
    for (let i = 0; i < board.total; i++) {
      if (!board.revealed[i] && board.mines[i]) {
        window.minamix.game.open(i);
        return;
      }
    }
  });

  await expect(page.locator('#resultOverlay')).toBeVisible();
  await expect(page.locator('#playAgainBtn')).toBeFocused();

  await page.locator('#showStatsBtn').focus();
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.activeElement?.id)).toBe('closeResultBtn');
  await page.keyboard.press('Shift+Tab');
  expect(await page.evaluate(() => document.activeElement?.id)).toBe('showStatsBtn');

  await page.keyboard.press('Escape');
  await expect(page.locator('#resultOverlay')).toBeHidden();
  expect(await page.evaluate(() => document.activeElement?.classList.contains('cell'))).toBe(true);
});
