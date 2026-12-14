import {expect, test} from '@playwright/test';

/**
 * The production Content-Security-Policy lives in `public/_headers`, which the
 * dev server hands out as a plain file -- so every other test in this suite
 * runs against a page with no policy at all. `vite preview` serves the built
 * worker and does apply the header, which makes it the only place a violation
 * is observable before production.
 *
 * canvas-confetti reaching for a `blob:` worker shipped through exactly that
 * gap: `script-src` admits no `blob:`, `worker-src` was never set to override
 * it, and every level-up was blocked in the browser while the whole suite
 * stayed green.
 */
interface Violation {
  directive: string;
  blockedURI: string;
}

declare global {
  interface Window {
    __cspViolations?: Violation[];
  }
}

const collectViolations = () => {
  window.__cspViolations = [];
  document.addEventListener('securitypolicyviolation', (event) => {
    window.__cspViolations?.push({
      directive: event.effectiveDirective || event.violatedDirective,
      blockedURI: event.blockedURI,
    });
  });
};

const readViolations = () => window.__cspViolations ?? [];

test('the production policy admits everything the game does', async ({
  page,
}) => {
  // Twenty round trips to reach the level-up burst, plus the confetti chunk to
  // fetch once it lands.
  test.slow();
  await page.addInitScript(collectViolations);

  // The header is the point of this test, so prove it arrived rather than
  // passing quietly against an unprotected page.
  const response = await page.goto('/');
  expect(response?.headers()['content-security-policy']).toContain(
    "script-src 'self'",
  );

  const petButton = page.getByRole('button', {name: 'Pet the animal'});
  for (let interaction = 0; interaction < 20; interaction += 1) {
    await petButton.click({force: true});
  }
  await expect(page.getByText('Level 2', {exact: true})).toBeVisible();

  // The burst is loaded and drawn a frame or two after the level lands.
  await expect.poll(() => page.evaluate(readViolations)).toEqual([]);

  await page.getByRole('button', {name: 'Publish my pet'}).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect.poll(() => page.evaluate(readViolations)).toEqual([]);
});

// Journal pages are generated HTML rather than a React entry, so they are the
// one place on the site where a hand-written `<script>` could appear. The
// policy admits no inline script, which would fail silently in the browser and
// nowhere else -- `shared/journal.js` refuses to emit one, and this proves the
// pages it does emit stay inside the policy.
test('the production policy admits the journal', async ({page}) => {
  await page.addInitScript(collectViolations);

  const response = await page.goto('/journal/');
  expect(response?.headers()['content-security-policy']).toContain(
    "script-src 'self'",
  );

  await expect(page.getByRole('heading', {level: 1})).toBeVisible();
  await expect.poll(() => page.evaluate(readViolations)).toEqual([]);
});
