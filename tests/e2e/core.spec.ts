import { expect, test, type Page } from '@playwright/test';
import { ALL, byId } from './helpers';

const crane = byId('grus-japonensis');
const stork = byId('ciconia-boyciana');

/** 页面上每个鸟名都必须带斜体拉丁名 */
async function expectAllNamesWithLatin(page: Page) {
  const bad = await page.locator('.bird-name').evaluateAll((els) =>
    els
      .filter((el) => {
        const i = el.querySelector('i.bird-latin[lang="la"]');
        return !i || !i.textContent?.trim() || getComputedStyle(i).fontStyle !== 'italic';
      })
      .map((el) => el.textContent),
  );
  expect(bad).toEqual([]);
}

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  return errors;
}

test('切换语言后保留路径，鸟名带斜体拉丁名', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/zh/species/' + crane.id);
  const h1 = page.locator('h1:visible');
  await expect(h1).toContainText(crane.names.zh);
  await expect(h1.locator('i.bird-latin')).toHaveText(crane.names.la);
  await expectAllNamesWithLatin(page);

  await page.getByRole('link', { name: 'English' }).click();
  await expect(page).toHaveURL(new RegExp('/en/species/' + crane.id + '$'));
  await expect(h1).toContainText(crane.names.en);
  await expect(h1.locator('i.bird-latin')).toHaveText(crane.names.la);
  await expectAllNamesWithLatin(page);
  expect(errors).toEqual([]);
});

test('筛选结果与数据一致', async ({ page }) => {
  await page.goto('/zh/atlas');
  const count = page.getByText(/符合条件 \d+ 种/);
  await expect(count).toHaveText('符合条件 ' + ALL.length + ' 种');

  await page.getByRole('button', { name: '极危', exact: true }).click();
  const cr = ALL.filter((s) => s.iucn === 'CR');
  await expect(count).toHaveText('符合条件 ' + cr.length + ' 种');

  await page.getByRole('button', { name: '非洲热带界', exact: true }).click();
  const crAt = cr.filter((s) => s.realms.includes('AT'));
  await expect(count).toHaveText('符合条件 ' + crAt.length + ' 种');
  await expect(page.locator('section .bird-name')).toHaveCount(crAt.length);

  await page.getByRole('button', { name: '清除筛选' }).click();
  await page.getByRole('searchbox').fill('鹤');
  const kw = ALL.filter((s) => s.names.zh.includes('鹤'));
  await expect(count).toHaveText('符合条件 ' + kw.length + ' 种');
  await expectAllNamesWithLatin(page);
});

test('平面与立体切换后保留选中的物种', async ({ page }) => {
  await page.goto('/zh/atlas');
  await page.getByRole('searchbox').fill(crane.names.zh);
  await page.locator('section').getByRole('button', { name: new RegExp(crane.names.zh) }).click();
  const selected = page.getByText('当前物种').locator('..');
  await expect(selected).toContainText(crane.names.la);

  await page.getByRole('tab', { name: '立体地球' }).click();
  await expect(page.getByRole('tab', { name: '立体地球' })).toHaveAttribute('aria-selected', 'true');
  await expect(selected).toContainText(crane.names.la);

  await page.getByRole('tab', { name: '平面地图' }).click();
  await expect(page.getByRole('img', { name: '全球鸟类分布地图' }).first()).toBeVisible();
  await expect(selected).toContainText(crane.names.la);
});

test('问答驱动地图：播放迁徙后在图鉴中选中该物种', async ({ page }) => {
  await page.goto('/zh/chat');
  await page.locator('#chat-input').fill('播放' + stork.names.zh + '的迁徙');
  await page.getByRole('button', { name: '发送' }).click();
  const openMap = page.getByRole('link', { name: /在地图中查看/ }).last();
  await expect(openMap).toBeVisible({ timeout: 30_000 });
  await openMap.click();
  await expect(page).toHaveURL(/\/zh\/atlas$/);
  await expect(page.getByText('当前物种').locator('..')).toContainText(stork.names.la);
});

test('观鸟清单：加入、刷新后保留、移出', async ({ page }) => {
  await page.goto('/zh/favorites');
  await expect(page.getByTestId('favorites-empty')).toBeVisible();

  await page.goto('/zh/species/' + crane.id);
  const toggle = page.getByTestId('favorite-toggle');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('link', { name: '我的清单' }).click();
  await expect(page.getByTestId('favorites-count')).toContainText('1');
  await page.reload();
  await expect(page.getByTestId('favorites-count')).toContainText('1');
  await expect(page.locator('main')).toContainText(crane.names.la);
  await expectAllNamesWithLatin(page);

  await page.getByRole('button', { name: '移出清单' }).first().click();
  await expect(page.getByTestId('favorites-empty')).toBeVisible();
});

test('鸟鸣播放器：显示署名并可播放', async ({ page }) => {
  await page.goto('/zh/species/hirundo-rustica');
  const player = page.getByTestId('bird-call');
  await expect(player).toBeVisible();
  await expect(player).toContainText('CC BY-SA');
  const res = await page.request.get('/audio/hirundo-rustica.mp3');
  expect(res.ok()).toBe(true);
  await player.getByRole('button', { name: '播放鸟鸣' }).click();
  await expect(player.getByRole('button', { name: '暂停' })).toBeVisible();
});
