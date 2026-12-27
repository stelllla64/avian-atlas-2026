import { test, expect } from '@playwright/test';

test('实测：从首页试听到本地 BirdNET、详情、四月地图、对比、撤销，保留原结果', async ({ page }) => {
  test.setTimeout(120_000);
  const back = page.locator('.journey-back:visible');
  const month = page.locator('[data-testid=calendar-label]:visible');
  const external: string[] = [];
  await page.route(/^https?:\/\/(?!127\.0\.0\.1:|localhost:)/, (route) => {
    external.push(new URL(route.request().url()).hostname);
    return route.abort();
  });
  await page.goto('/zh');
  await page.getByTestId('day-listen').click();
  await page.locator('.call-samples button').nth(1).click();
  await page.getByTestId('analyse-preview').click();
  const results = page.locator('[data-testid=listen-results]:visible');
  await expect(results.locator('li').first()).toContainText('云雀', { timeout: 75_000 });
  await page.locator('.call-marks button').first().click();
  await expect
    .poll(() => page.locator('.review-call audio').evaluate((e) => (e as HTMLAudioElement).currentTime))
    .toBeGreaterThan(0);
  await results.locator('a[href$="/species/alauda-arvensis"]').first().click();
  await expect(back).toContainText('返回听音识别');
  await page.locator('.profile-months .range-open').nth(3).click();
  await expect(month).toHaveText('四月');
  await page.locator('[data-testid=atlas-focus]:visible [data-testid=ask-current]').click();
  const sheet = page.locator('dialog[open]');
  await expect(sheet.locator('#chat-input')).toHaveValue(/云雀在4月和8月/);
  await sheet.locator('form button[type=submit]').click();
  await expect(sheet).toContainText('608,116');
  await expect(sheet).toContainText('99,151');
  await sheet.getByTestId('answer-month-8').click();
  await expect(month).toHaveText('八月');
  await expect(page).toHaveURL(/month=8$/);
  await page.getByTestId('undo-map').click();
  await expect(month).toHaveText('四月');
  await expect(page).toHaveURL(/month=4$/);
  await back.click();
  await expect(back).toContainText('返回听音识别');
  await back.click();
  await expect(back).toContainText('返回首页');
  await expect(results.locator('li').first()).toContainText('云雀');
  expect(external).toEqual([]);
});

test('缺失数据不展示虚假的逐月网格或录音', async ({ page }) => {
  await page.goto('/zh/atlas?bird=alcedo-atthis&month=4');
  await expect(page.locator('.annual-only')).toBeVisible();
  await expect(page.getByTestId('calendar-label')).toHaveCount(0);
  await expect(page).toHaveURL(/bird=alcedo-atthis$/);
  await page.goto('/zh/species/grus-japonensis');
  await expect(page.locator('.profile-art')).toBeVisible();
  await expect(page.getByTestId('bird-call')).toHaveCount(0);
});

test('题目反馈进入物种详情再返回，原题不会重复计分', async ({ page }) => {
  await page.goto('/zh/quiz');
  await page.getByTestId('quiz-start').click();
  await page.locator('[data-testid^="quiz-option-"]').first().click();
  const feedback = page.getByTestId('quiz-feedback');
  await expect(feedback).toBeVisible();
  const answer = await feedback.innerText();
  await feedback.locator('a').first().click();
  const back = page.locator('.journey-back:visible');
  await expect(back).toContainText('第 1 题');
  await back.click();
  await expect(feedback).toBeVisible();
  expect(await feedback.innerText()).toBe(answer);
  await expect(page.locator('[data-testid^="quiz-option-"]').first()).toBeDisabled();
  await page.getByTestId('quiz-next').click();
  await expect(feedback).toBeHidden();
});

test('模拟视觉接口：预览不上传，确认才发送一次，返回不重传', async ({ page }) => {
  let calls = 0;
  await page.route('**/api/settings/status', (r) => r.fulfill({ json: { vision: true } }));
  await page.route('**/api/identify', (r) => {
    calls++;
    return r.fulfill({ json: { isBird: true, results: [{ id: 'grus-japonensis', score: 0.96 }] } });
  });
  await page.goto('/zh/identify');
  await page
    .getByRole('button', { name: /丹顶鹤/ })
    .first()
    .click();
  const confirm = page.getByTestId('photo-confirm');
  await expect(confirm).toBeEnabled();
  expect(calls).toBe(0);
  await confirm.click();
  const result = page.getByTestId('identify-results');
  await expect(result).toContainText('丹顶鹤');
  await result.locator('a[href$="/species/grus-japonensis"]').first().click();
  await page.locator('.profile-art:visible').waitFor();
  await page.locator('.journey-back:visible').click();
  await expect(result).toBeVisible();
  expect(calls).toBe(1);
});

test('手机：筛选抽屉可操作，图鉴和地图不产生横向溢出', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/zh/atlas?bird=alauda-arvensis&month=4');
  await expect(page.getByTestId('calendar-label')).toHaveText('四月');
  await page.locator('.small-filters > button').click();
  await expect(page.locator('dialog[open]')).toBeVisible();
  await page.getByRole('searchbox').fill('云雀');
  await page.getByRole('button', { name: '查看结果' }).click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await page.getByRole('tab', { name: '图鉴' }).click();
  await expect(page.locator('section .bird-name:visible').first()).toContainText('云雀');
  await page.getByRole('tab', { name: '平面地图' }).click();
  await expect(page.getByTestId('calendar-label')).toHaveText('四月');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
