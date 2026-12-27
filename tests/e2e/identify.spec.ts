import { expect, test } from '@playwright/test';
import { byId } from './helpers';

const crane = byId('grus-japonensis');

// 需要真实的识图服务（.env.local 中的 VISION_*），默认跳过；设置 E2E_SLOW=1 时运行
test.describe('拍照识鸟', () => {
  test.skip(!process.env.E2E_SLOW, '慢测试：设置 E2E_SLOW=1 运行');
  test.setTimeout(2 * 60_000);

  test('示例照片识别为丹顶鹤，结果可跳到详情页', async ({ page }) => {
    await page.goto('/zh/identify');
    // 示例照片是一排缩略图按钮，按钮的名字是鸟名（中文名 + 拉丁学名）
    await page.getByRole('button', { name: crane.names.zh + ' ' + crane.names.la }).click();
    await page.getByTestId('photo-confirm').click();
    const first = page.getByTestId('identify-results').locator('li').first();
    await expect(first).toBeVisible({ timeout: 90_000 });
    await expect(first.locator('.bird-name').first()).toContainText(crane.names.zh);
    await expect(first.locator('i.bird-latin').first()).toHaveText(crane.names.la);
    await first.locator('a[href$="/species/' + crane.id + '"]').first().click();
    await expect(page).toHaveURL(new RegExp('/zh/species/' + crane.id + '$'));
  });
});
