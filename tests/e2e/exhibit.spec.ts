import { test, expect } from '@playwright/test';

test('展馆链接直接定位投屏区域，切换语言保留场景，首页入口使用真实图鉴', async ({ page }) => {
  await page.goto('/zh/partners?scene=venue#exhibit');
  const section = page.locator('#exhibit:visible');
  await expect(section).toBeVisible();
  await expect(section).toBeInViewport({ ratio: 0.85 });
  await expect(page.locator('iframe, #exercise')).toHaveCount(0);
  await page.locator('.nav-lang').click();
  await expect(page).toHaveURL(/\/en\/partners\?scene=venue#exhibit$/);
  await expect(section).toContainText('On the big screen');
  await section.getByRole('link', { name: 'Open AvianAtlas', exact: true }).click();
  await expect(page).toHaveURL(/\/en$/);
  await expect(page.locator('[data-testid=day-listen]:visible')).toBeVisible();
});

test('从场馆查看丹顶鹤，返回链接正确标识商业合作并恢复原场景', async ({ page }) => {
  await page.goto('/zh/partners?scene=venue');
  await page.getByRole('link', { name: '丹顶鹤图鉴' }).click();
  const back = page.locator('.journey-back:visible');
  await expect(back).toContainText('返回商业合作');
  await back.click();
  await expect(page).toHaveURL(/\/zh\/partners\?scene=venue$/);
  await expect(page.getByRole('link', { name: '打开羽迹首页' })).toBeVisible();
});

test('地图切换语言保留已选物种及月份', async ({ page }) => {
  await page.goto('/zh/atlas?bird=alauda-arvensis&month=4');
  await expect(page.getByTestId('month-4')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('.nav-lang').click();
  await expect(page).toHaveURL(/\/en\/atlas\?bird=alauda-arvensis&month=4$/);
  await expect(page.locator('[data-testid=atlas-focus]:visible')).toContainText('Alauda arvensis');
  await expect(page.locator('[data-testid=month-4]:visible')).toHaveAttribute('aria-pressed', 'true');
});

test('替换的录音显示其独立来源与许可，不沿用默认平台', async ({ page }) => {
  for (const [lang, bird, recording] of [
    ['zh', 'passer-montanus', '347806'],
    ['en', 'charadrius-dubius', '588230'],
  ]) {
    await page.goto('/' + lang + '/species/' + bird);
    const link = page.getByTestId('bird-call').getByRole('link');
    await expect(link).toHaveAttribute('href', 'https://xeno-canto.org/' + recording);
    await expect(link).toContainText('CC BY-SA 4.0 · Xeno-canto');
  }
});
