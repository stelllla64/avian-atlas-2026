import { test, expect } from '@playwright/test';

test('展翼版：晨景、夜听、月湖均加载本地绘图，不阻挡听音和回到晨景', async ({ page }) => {
  await page.goto('/zh');
  expect(await page.locator('.flight-art').evaluate((e) => getComputedStyle(e).backgroundImage)).toContain('/ink/dawn.webp');
  const scenes = await page.evaluate(async () => {
    const names = ['dawn', 'night', 'lark', 'lake', 'river'];
    return Promise.all(
      names.map(async (name) => {
        const img = new Image();
        img.src = '/ink/' + name + '.png';
        await img.decode();
        return [img.naturalWidth, img.naturalHeight];
      }),
    );
  });
  for (const [width, height] of scenes) {
    expect(width).toBeGreaterThan(1400);
    expect(height).toBeGreaterThan(800);
  }
  await page.getByTestId('day-listen').click();
  await expect(page.locator('.hero-frame')).toHaveClass(/is-night/);
  await expect(page.locator('.hero-frame')).toHaveAttribute('data-sample', 'alcedo-atthis');
  await page.locator('.call-samples button').last().click();
  await expect(page.locator('.evening-moon')).toHaveAttribute('href', '/zh/species/alauda-arvensis');
  await expect(page.locator('.hero-frame')).toHaveAttribute('data-sample', 'alauda-arvensis');
  await page.locator('.day-back').click();
  await expect(page.getByTestId('day-listen')).toBeVisible();
  await expect(page.locator('audio')).toHaveJSProperty('paused', true);
  await expect(page.locator('body')).toHaveAttribute('data-edition', 'avian-wing');
});

test('云雀示例在模型等待阶段沿用云雀画面，避免画面和录音不一致', async ({ page }) => {
  await page.route('**/models/birdnet/**', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1600));
    await route.continue().catch(() => undefined);
  });
  await page.goto('/zh');
  await page.getByTestId('day-listen').click();
  await page.locator('.call-samples button').last().click();
  await page.getByTestId('analyse-preview').click();
  const pending = page.locator('.listen-rest[data-example="alauda-arvensis"]');
  await expect(pending).toBeVisible();
  expect(await pending.evaluate((e) => getComputedStyle(e).backgroundImage)).toContain('/ink/lark.png');
});

test('减少动态效果：无大幅过场；移动菜单、图鉴、月历、抽屉仍可操作', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/zh');
  await page.getByTestId('day-listen').click();
  await expect(page.locator('.call-track')).toBeVisible();
  const duration = await page.locator('.hero-ink-wash').evaluate((e) => getComputedStyle(e).transitionDuration);
  expect(duration.split(',').every((v) => parseFloat(v) === 0)).toBe(true);
  await page.locator('.call-samples button').last().click();
  await page.locator('.evening-moon').click();
  await expect(page.locator('.profile-art:visible')).toBeVisible();
  await page.locator('.profile-months .range-open').nth(3).click();
  await expect(page.getByTestId('calendar-label')).toHaveText('四月');
  await expect(page.locator('.travelling-month')).toHaveCount(0);
  await page.getByTestId('atlas-focus').getByTestId('ask-current').click();
  await expect(page.locator('.ask-sheet[open]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.ask-sheet[open]')).toHaveCount(0);
  await page.locator('.nav-more').click();
  await page.locator('.nav-fly .nav-quiz').click();
  await expect(page.getByTestId('quiz-menu')).toBeVisible();
  await expect(page.locator('body')).toHaveCSS('overflow-x', 'clip');
  expect(errors).toEqual([]);
});

test('图鉴内多种屏宽下切换图版、缩放与语言，保持无横向滚动', async ({ page }) => {
  for (const lang of ['zh', 'en']) {
    await page.goto('/' + lang + '/atlas?bird=alauda-arvensis&month=4');
    await expect(page.getByTestId('month-4')).toHaveAttribute('aria-pressed', 'true');
    for (const [width, height] of [
      [360, 720],
      [390, 844],
      [820, 1050],
      [1024, 768],
      [1366, 768],
      [1920, 1080],
    ]) {
      await page.setViewportSize({ width, height });
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth))
        .toBeLessThanOrEqual(0);
    }
    await page.getByRole('tab').first().click();
    const entry = page.locator('.gallery-entry').first();
    await entry.locator('a').first().click();
    await expect(page.locator('.natural-page:visible')).toBeVisible();
    await page.locator('.journey-back:visible').click();
    await expect(page.getByRole('tab').first()).toHaveAttribute('aria-selected', 'true');
  }
});
