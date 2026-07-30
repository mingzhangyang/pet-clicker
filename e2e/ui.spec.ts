import AxeBuilder from '@axe-core/playwright';
import {expect, test, type Page} from '@playwright/test';

async function mockHomeApis(page: Page) {
  let globalClicks = 10;
  await page.route('**/api/config', (route) =>
    route.fulfill({
      json: {
        communityEnabled: true,
        petLocationsEnabled: true,
        turnstileSiteKey: '1x00000000000000000000AA',
      },
    }),
  );
  await page.route('**/api/pets/random**', (route) =>
    route.fulfill({status: 204}),
  );
  await page.route('**/api/pets/map', (route) =>
    route.fulfill({json: {locations: [], truncated: false}}),
  );
  await page.route('**/api/metrics', (route) =>
    route.fulfill({status: 204}),
  );
  await page.route('**/api/click', async (route) => {
    globalClicks += 1;
    await route.fulfill({
      json: {success: true, globalClicks},
    });
  });
}

test.beforeEach(async ({page}) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('pet-clicker-test-cleaned')) {
      localStorage.clear();
      sessionStorage.setItem('pet-clicker-test-cleaned', 'true');
    }
  });
  await mockHomeApis(page);
});

test('empty state prioritizes publishing and supports bilingual UI', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByRole('heading', {level: 1})).toHaveText(
    'Pet an animal. Make their day.',
  );
  await expect(page.getByText('No community pets are available yet.')).toBeVisible();
  await expect(page.getByRole('button', {name: 'Meet another'})).toHaveCount(0);
  await expect(page.getByRole('button', {name: 'Publish my pet'})).toBeVisible();

  await page.getByRole('button', {name: /Language:/}).click();
  await expect(page.getByRole('heading', {level: 1})).toHaveText(
    '摸摸它，让今天更开心。',
  );
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
});

test('twenty interactions complete one persistent level', async ({page}) => {
  await page.goto('/');
  const petButton = page.getByRole('button', {name: 'Pet the cat'});
  for (let interaction = 0; interaction < 20; interaction += 1) {
    await petButton.click({force: true});
  }
  await expect(page.getByText('Level 2', {exact: true})).toBeVisible();
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
  await page.reload();
  await expect(page.getByText('Level 2', {exact: true})).toBeVisible();
});

test('upload dialog manages focus, Escape, and background scroll lock', async ({
  page,
}) => {
  await page.goto('/');
  const trigger = page.getByRole('button', {name: 'Publish my pet'});
  await trigger.click();
  const dialog = page.getByRole('dialog', {name: 'Share your pet'});
  await expect(dialog).toBeVisible();
  await expect(page.locator('body')).toHaveClass(/dialog-open/);
  await expect
    .poll(() =>
      page.evaluate(() => {
        const dialogElement = document.querySelector('dialog');
        return Boolean(
          dialogElement &&
            document.activeElement &&
            dialogElement.contains(document.activeElement),
        );
      }),
    )
    .toBe(true);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(page.locator('body')).not.toHaveClass(/dialog-open/);
});

test('home page has no serious or critical axe violations', async ({page}) => {
  await page.goto('/');
  await expect(page.getByRole('button', {name: 'Publish my pet'})).toBeVisible();
  const results = await new AxeBuilder({page})
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const blocking = results.violations.filter(
    (violation) =>
      violation.impact === 'serious' || violation.impact === 'critical',
  );
  expect(blocking).toEqual([]);
});
