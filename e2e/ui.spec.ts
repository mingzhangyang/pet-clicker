import AxeBuilder from '@axe-core/playwright';
import {expect, test, type Locator, type Page} from '@playwright/test';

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

// A one-pixel PNG, so a mocked pet resolves its image without a network round
// trip. Layout only depends on the frame the image is drawn into.
const PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

/**
 * Serves one community pet. Registered after `mockHomeApis`, so it wins over
 * the 204 empty state that the shared mock installs.
 */
async function mockCommunityPet(page: Page, nickname: string, bio = '') {
  const petId = '11111111-2222-4333-8444-555555555555';
  await page.route('**/api/pets/random**', (route) =>
    route.fulfill({
      json: {
        pet: {
          id: petId,
          nickname,
          bio,
          imageUrl: `/api/pets/${petId}/image`,
          petCount: 7,
          expiresAt: null,
          location: null,
        },
      },
    }),
  );
  await page.route(`**/api/pets/${petId}/image`, (route) =>
    route.fulfill({contentType: 'image/png', body: PIXEL_PNG}),
  );
}


async function mockDedicatedPet(page: Page) {
  const petId = '11111111-2222-4333-8444-555555555555';
  await page.route(`**/api/pets/${petId}`, (route) =>
    route.fulfill({
      json: {
        pet: {
          id: petId,
          nickname: 'Cocoa',
          bio: 'Professional blanket inspector and champion afternoon napper.',
          imageUrl: `/api/pets/${petId}/image`,
          petCount: 127,
          expiresAt: null,
          location: {
            id: 'shanghai',
            label: 'Shanghai, China',
            city: 'Shanghai',
            region: null,
            countryCode: 'CN',
            lat: 31.2,
            lng: 121.5,
          },
        },
      },
    }),
  );
  await page.route(`**/api/pets/${petId}/image`, (route) =>
    route.fulfill({contentType: 'image/png', body: PIXEL_PNG}),
  );
  return petId;
}

test.beforeEach(async ({page}) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('pet-clicker-test-cleaned')) {
      localStorage.clear();
      sessionStorage.setItem('pet-clicker-test-cleaned', 'true');
    }
    window.turnstile = {
      render: (_container, options) => {
        queueMicrotask(() => options.callback('test-turnstile-token'));
        return 'test-widget';
      },
      remove: () => undefined,
    };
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
  await expect(page.getByText('Tap the pet to send +5 affection.')).toBeVisible();
  await expect(page.getByText('Your affection', {exact: true})).toBeVisible();
  await expect(page.getByRole('button', {name: 'Meet another'})).toHaveCount(0);
  await expect(page.getByRole('button', {name: 'Publish my pet'})).toBeVisible();

  await page.getByRole('button', {name: 'Settings'}).click();
  await page.getByRole('button', {name: /Language:/}).click();
  await expect(page.getByRole('heading', {level: 1})).toHaveText(
    '摸摸它，让今天更开心。',
  );
  // The empty-state notice was written before the switch, so it proves the
  // status line follows the language instead of keeping the sentence it was
  // first given.
  await expect(
    page.getByText('社区里还没有公开宠物。 来发布第一只吧。'),
  ).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
});

test('a public pet exposes a dedicated-page link separate from petting', async ({
  page,
}) => {
  await mockCommunityPet(page, 'Cocoa');
  await page.goto('/');

  const petButton = page.getByRole('button', {name: 'Pet Cocoa'});
  const petPageLink = page.getByRole('link', {name: 'Open pet page'});
  await expect(petButton).toBeVisible();
  await expect(petPageLink).toBeVisible();
  await expect(petPageLink).toHaveAttribute(
    'href',
    '/pet/11111111-2222-4333-8444-555555555555/',
  );
});

test('dedicated pet page is an identity-first profile on mobile and desktop', async ({
  page,
}) => {
  const petId = await mockDedicatedPet(page);
  await page.goto(`/pet/${petId}/`);

  const profile = page.getByTestId('pet-profile');
  await expect(profile).toBeVisible();
  await expect(page.getByRole('heading', {level: 1, name: 'Cocoa'})).toBeVisible();
  await expect(
    page.getByText("This is Cocoa's own little corner of Pet Clicker."),
  ).toBeVisible();
  await expect(
    page.getByText('Professional blanket inspector and champion afternoon napper.'),
  ).toBeVisible();
  await expect(page.getByText('Shanghai, China', {exact: true})).toBeVisible();
  await expect(page.getByText('127 times petted', {exact: true})).toBeVisible();
  await expect(
    page.getByRole('heading', {level: 2, name: 'A little time with Cocoa'}),
  ).toBeVisible();

  const portrait = page.getByTestId('pet-profile-portrait');
  const identity = page.getByTestId('pet-profile-identity');
  const story = page.getByTestId('pet-profile-story');
  await expect(portrait).toBeVisible();
  await expect(identity).toBeVisible();
  await expect(story).toBeVisible();

  const [portraitBox, identityBox, storyBox] = await Promise.all([
    portrait.boundingBox(),
    identity.boundingBox(),
    story.boundingBox(),
  ]);
  expect(portraitBox).not.toBeNull();
  expect(identityBox).not.toBeNull();
  expect(storyBox).not.toBeNull();

  if ((page.viewportSize()?.width ?? 0) < 640) {
    expect(portraitBox?.width).toBeGreaterThan(300);
    expect(identityBox?.y).toBeLessThan(portraitBox?.y ?? 0);
    expect(storyBox?.y).toBeGreaterThan(
      (portraitBox?.y ?? 0) + (portraitBox?.height ?? 0),
    );
  } else {
    expect(portraitBox?.width).toBeGreaterThan(420);
    expect(portraitBox?.x).toBeLessThan(identityBox?.x ?? 0);
    expect(storyBox?.x).toBeGreaterThan(portraitBox?.x ?? 0);
  }

  await expect(page.getByRole('button', {name: 'Share this pet'})).toBeVisible();
  await portrait.click({force: true});
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '5');

  const accessibility = await new AxeBuilder({page})
    .include('[data-testid="pet-profile"]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(
    accessibility.violations.filter(
      (violation) =>
        violation.impact === 'serious' || violation.impact === 'critical',
    ),
  ).toEqual([]);
});

test('mobile keeps the map secondary until it is requested', async ({page}) => {
  test.skip(
    (page.viewportSize()?.width ?? 0) >= 640,
    'The collapsed map is a mobile-only hierarchy treatment.',
  );
  await page.goto('/');
  const mapToggle = page.getByRole('button', {name: 'Explore the pet map'});
  await expect(mapToggle).toBeVisible();
  await expect(page.locator('#pet-map-panel')).toHaveCount(0);

  await mapToggle.click();
  await expect(
    page.getByRole('button', {name: 'Hide the pet map'}),
  ).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#pet-map-panel')).toBeVisible();
});

test('twenty interactions complete one persistent level', async ({page}) => {
  // Twenty sequential real clicks are the point of this test -- one level is
  // exactly twenty interactions -- and each is a full round trip under mobile
  // emulation. It runs ~20s alone and longer when workers compete, which puts
  // it over the default budget through no fault of the code under test.
  test.slow();
  await page.goto('/');
  const petButton = page.getByRole('button', {name: 'Pet the animal'});
  for (let interaction = 0; interaction < 20; interaction += 1) {
    await petButton.click({force: true});
  }
  await expect(page.getByText('Level 2', {exact: true})).toBeVisible();
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
  await page.reload();
  await expect(page.getByText('Level 2', {exact: true})).toBeVisible();
});

test('a level unlocks a persistent, sourced fact card without blocking petting', async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('pet-clicker-fact-progress-seeded')) {
      localStorage.setItem(
        'pet-clicker-game-progress',
        JSON.stringify({version: 1, level: 1, affection: 95}),
      );
      sessionStorage.setItem('pet-clicker-fact-progress-seeded', 'true');
    }
  });
  await page.goto('/');

  const petButton = page.getByRole('button', {name: 'Pet the animal'});
  await petButton.click({force: true});
  await expect(
    page.getByText('New field note', {exact: true}),
  ).toBeVisible();
  await expect(page.getByRole('heading', {name: 'Slow-Blink Hello'})).toBeVisible();
  await expect(page.getByRole('button', {name: '1/24 fact cards'})).toBeVisible();

  // The inline reward never covers the core action.
  await petButton.click({force: true});
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '5');

  await page.getByRole('button', {name: 'Open field note'}).click();
  const dialog = page.getByRole('dialog', {name: 'Your fact cards'});
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', {name: 'Slow-Blink Hello'})).toBeVisible();
  await expect(dialog.getByRole('heading', {name: 'Your fact cards'})).toHaveCount(0);
  await expect(dialog.getByText('Volume two')).toHaveCount(0);
  await expect(dialog.getByText(/In two experiments/)).toBeInViewport({ratio: 1});
  await expect(dialog.getByText('Research source', {exact: true})).toBeVisible();
  const source = dialog.getByRole('link', {name: 'Read the study'});
  await expect(source).toHaveAttribute('target', '_blank');
  await expect(source).toHaveAttribute('rel', 'noopener noreferrer');
  expect(await blockingAxeViolations(page)).toEqual([]);

  await dialog.getByRole('button', {name: 'Close fact cards'}).click();
  await page.reload();
  await expect(page.getByText('New field note')).toHaveCount(0);
  await expect(page.getByRole('button', {name: '1/24 fact cards'})).toBeVisible();
});

test('existing levels backfill once and the collection follows the language', async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('pet-clicker-fact-backfill-seeded')) {
      localStorage.setItem(
        'pet-clicker-game-progress',
        JSON.stringify({version: 1, level: 5, affection: 0}),
      );
      localStorage.removeItem('pet-clicker-fact-card-collection');
      sessionStorage.setItem('pet-clicker-fact-backfill-seeded', 'true');
    }
  });
  await page.goto('/');

  await expect(page.getByRole('heading', {name: 'Who Said That?'})).toBeVisible();
  await expect(page.getByRole('button', {name: '4/24 fact cards'})).toBeVisible();
  await page.reload();
  await expect(page.getByText('New field note')).toHaveCount(0);

  await page.getByRole('button', {name: 'Settings'}).click();
  await page.getByRole('button', {name: /Language:/}).click();
  await page.getByRole('button', {name: '知识卡 4/24'}).click();
  const dialog = page.getByRole('dialog', {name: '我的知识卡'});
  const firstCard = dialog.getByRole('button', {name: '慢眨眼问候'});
  await firstCard.click();
  const back = dialog.getByRole('button', {name: '返回卡册'});
  await expect(back).toBeFocused();
  await expect(dialog.getByRole('heading', {name: '慢眨眼问候'})).toBeVisible();
  await back.click();
  await expect(firstCard).toBeFocused();
  await expect(
    dialog.getByRole('img', {name: '第一辑 待发现卡片 5'}),
  ).toBeVisible();
});

/**
 * A photo the browser already holds finishes loading before React can attach
 * its `onLoad`, and `load` never fires a second time -- so the placeholder went
 * on pulsing over a picture that was already on screen. Arriving at the game
 * from a share page did it in production, that page having just cached the very
 * photo the home page then asked for. A `data:` URL is the deterministic form
 * of the same timing.
 */
test('a photo the browser already holds still clears the placeholder', async ({
  page,
}) => {
  const petId = '11111111-2222-4333-8444-555555555555';
  await page.route('**/api/pets/random**', (route) =>
    route.fulfill({
      json: {
        pet: {
          id: petId,
          nickname: 'Cocoa',
          bio: '',
          imageUrl: `data:image/png;base64,${PIXEL_PNG.toString('base64')}`,
          petCount: 7,
          expiresAt: null,
          location: null,
        },
      },
    }),
  );
  await page.goto('/');

  await expect(page.getByRole('heading', {name: 'Cocoa'})).toBeVisible();
  await expect(page.locator('.pet-button img')).toHaveCSS('opacity', '1');
  await expect(page.locator('.pet-button .animate-pulse')).toHaveCount(0);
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

  await trigger.click();
  await page
    .getByRole('dialog', {name: 'Share your pet'})
    .getByRole('button', {name: 'Close upload dialog'})
    .click();
  await expect(trigger).toBeFocused();
});

interface UploadedImageInfo {
  name: string;
  type: string;
  width: number;
  height: number;
}

type UploadCaptureWindow = typeof window & {
  __petClickerUploadedImage?: UploadedImageInfo;
};

const WIDE_PET = {
  name: 'wide-pet.png',
  mimeType: 'image/png',
  buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAABAAAAAICAYAAADwdn+XAAAAGUlEQVR4nGP4z8DwHx8mIP2foIpRA4aCAQCNpv8BMqhbfwAAAABJRU5ErkJggg==',
    'base64',
  ),
};

const TALL_PET = {
  name: 'tall-pet.png',
  mimeType: 'image/png',
  buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAQCAYAAAArij59AAAAF0lEQVR4nGP4z8DwHx9mGCEKCMiPFAUAier/AaSa6I4AAAAASUVORK5CYII=',
    'base64',
  ),
};

async function captureUploadedImage(page: Page) {
  await page.addInitScript(() => {
    const nativeFetch = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = new URL(
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.href
            : input.url,
        window.location.href,
      );
      if (
        url.pathname === '/api/pets' &&
        init?.method === 'POST' &&
        init.body instanceof FormData
      ) {
        const image = init.body.get('image');
        if (!(image instanceof File)) {
          throw new Error('Missing uploaded image');
        }
        const bitmap = await createImageBitmap(image);
        (window as UploadCaptureWindow).__petClickerUploadedImage = {
          name: image.name,
          type: image.type,
          width: bitmap.width,
          height: bitmap.height,
        };
        bitmap.close();
        return new Response(
          JSON.stringify({
            pet: {
              id: '11111111-1111-4111-8111-111111111111',
              nickname: String(init.body.get('nickname')),
              bio: '',
              imageUrl: '/api/mock-uploaded-image',
              petCount: 0,
              expiresAt: null,
              location: null,
              status: 'pending',
              moderationMessage: null,
            },
            ownerToken: 'test-owner-token',
          }),
          {status: 200, headers: {'Content-Type': 'application/json'}},
        );
      }
      return nativeFetch(input, init);
    };
  });
}

function readUploadedImage(page: Page) {
  return page.evaluate(
    () => (window as UploadCaptureWindow).__petClickerUploadedImage,
  );
}

async function submitPetForm(dialog: Locator) {
  const continueButton = dialog.getByRole('button', {name: 'Continue'});
  if (await continueButton.isVisible()) {
    await continueButton.click();
  }
  await dialog.getByPlaceholder('Mochi').fill('Pixel');
  await dialog
    .getByRole('checkbox', {
      name: /I have permission to share this photo/,
    })
    .check();
  await dialog.getByRole('button', {name: 'Submit for review'}).click();
  await expect(dialog).toHaveCount(0);
}

test('upload preview matches the circular display and submits the positioned square', async ({
  page,
}) => {
  // Decodes, re-crops and re-encodes a real photo in the page under mobile
  // emulation. That work is genuinely slow and gets slower as the suite fills
  // every worker, so it needs a budget above the default.
  test.slow();
  await captureUploadedImage(page);

  await page.goto('/');
  await page.getByRole('button', {name: 'Publish my pet'}).click();
  const dialog = page.getByRole('dialog', {name: 'Share your pet'});
  await dialog.locator('input[type="file"]').setInputFiles(WIDE_PET);

  const preview = dialog.getByRole('group', {
    name: 'Actual display preview',
  });
  // The canvas' parent is the round drag surface sized like the real avatar.
  const circle = preview.locator('canvas').locator('xpath=..');
  const positionX = dialog.getByRole('slider', {name: 'Horizontal position'});
  const positionY = dialog.getByRole('slider', {name: 'Vertical position'});
  const zoom = dialog.getByRole('slider', {name: 'Photo size'});

  await expect(preview).toBeVisible();
  await expect(preview).toHaveAttribute('data-crop-x', '50');
  // The dialog enters at scale(0.97) and animates to scale(1). Visibility
  // alone doesn't wait for that transform, and a single boundingBox() can
  // measure the opening frame rather than the actual crop surface.
  const expectedDiameter = page.viewportSize()!.width >= 640 ? 256 : 208;
  await expect(circle).toHaveCSS('width', `${expectedDiameter}px`);
  await expect(circle).toHaveCSS('height', `${expectedDiameter}px`);
  await expect.poll(async () => {
    const bounds = await circle.boundingBox();
    return bounds ? [bounds.width, bounds.height] : null;
  }).toEqual([expectedDiameter, expectedDiameter]);

  // A landscape photo can only move horizontally, so the other slider is off.
  await expect(positionX).toBeEnabled();
  await expect(positionY).toBeDisabled();
  await positionX.fill('60');
  await expect(preview).toHaveAttribute('data-crop-x', '60');
  await positionX.press('ArrowRight');
  await expect(preview).toHaveAttribute('data-crop-x', '61');
  await dialog.getByRole('button', {name: 'Reset photo'}).click();
  await expect(preview).toHaveAttribute('data-crop-x', '50');

  // Interacting with the sliders can scroll the panel on small viewports.
  await circle.scrollIntoViewIfNeeded();
  const box = await circle.boundingBox();
  expect(box).not.toBeNull();
  if (box) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.75, box.y + box.height / 2, {
      steps: 5,
    });
    await page.mouse.up();
  }
  await expect
    .poll(async () => Number(await preview.getAttribute('data-crop-x')))
    .toBeLessThan(50);

  await dialog.locator('input[type="file"]').setInputFiles(TALL_PET);
  await expect(preview).toHaveAttribute('data-crop-x', '50');
  await expect(preview).toHaveAttribute('data-crop-y', '50');
  // The movable axis swaps with the aspect ratio.
  await expect(positionX).toBeDisabled();
  await expect(positionY).toBeEnabled();
  await positionY.fill('48');
  await expect(preview).toHaveAttribute('data-crop-y', '48');
  await zoom.fill('2');
  await expect(preview).toHaveAttribute('data-crop-zoom', '2');
  await expect(positionX).toBeEnabled();
  await positionX.fill('52');
  await expect(preview).toHaveAttribute('data-crop-x', '52');
  await dialog.getByRole('button', {name: 'Reset photo'}).click();
  await expect(preview).toHaveAttribute('data-crop-x', '50');
  await expect(preview).toHaveAttribute('data-crop-y', '50');
  await expect(preview).toHaveAttribute('data-crop-zoom', '1');

  // The buttons flanking the slider step it; at 1x there is nothing to zoom
  // out of, so that one is off until the photo has been enlarged.
  const zoomIn = dialog.getByRole('button', {name: 'Zoom in'});
  const zoomOut = dialog.getByRole('button', {name: 'Zoom out'});
  await expect(zoomOut).toBeDisabled();
  await zoomIn.click();
  await expect(preview).toHaveAttribute('data-crop-zoom', '1.25');
  await expect(zoomOut).toBeEnabled();
  await zoomOut.click();
  await expect(preview).toHaveAttribute('data-crop-zoom', '1');
  await expect(zoomOut).toBeDisabled();
  // A step that would overshoot the top clamps to it instead of exceeding it.
  await zoom.fill('2.9');
  await zoomIn.click();
  await expect(preview).toHaveAttribute('data-crop-zoom', '3');
  await expect(zoomIn).toBeDisabled();

  await zoom.fill('2');

  const accessibility = await new AxeBuilder({page})
    .include('dialog')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(
    accessibility.violations.filter(
      (violation) =>
        violation.impact === 'serious' || violation.impact === 'critical',
    ),
  ).toEqual([]);

  await submitPetForm(dialog);

  await expect.poll(() => readUploadedImage(page)).toEqual({
    name: 'pet-cropped.webp',
    type: 'image/webp',
    width: 4,
    height: 4,
  });
});

test('rotating the upload turns the photo and takes the framing with it', async ({
  page,
}) => {
  // Decodes, re-crops and re-encodes a real photo in the page under mobile
  // emulation. That work is genuinely slow and gets slower as the suite fills
  // every worker, so it needs a budget above the default.
  test.slow();
  await captureUploadedImage(page);

  await page.goto('/');
  await page.getByRole('button', {name: 'Publish my pet'}).click();
  const dialog = page.getByRole('dialog', {name: 'Share your pet'});
  await dialog.locator('input[type="file"]').setInputFiles(WIDE_PET);

  const preview = dialog.getByRole('group', {name: 'Actual display preview'});
  const positionX = dialog.getByRole('slider', {name: 'Horizontal position'});
  const positionY = dialog.getByRole('slider', {name: 'Vertical position'});
  const rotateRight = dialog.getByRole('button', {name: 'Rotate clockwise'});
  const rotateLeft = dialog.getByRole('button', {
    name: 'Rotate counter-clockwise',
  });

  // The 16x8 fixture starts landscape, so only the horizontal axis has slack.
  await expect(preview).toHaveAttribute('data-rotation', '0');
  await expect(positionX).toBeEnabled();
  await expect(positionY).toBeDisabled();
  await positionX.fill('70');

  await rotateRight.click();
  await expect(preview).toHaveAttribute('data-rotation', '1');
  // Now 8x16: the movable axis swaps, which only happens if the pixels moved.
  await expect(positionX).toBeDisabled();
  await expect(positionY).toBeEnabled();
  // The framing followed the photo: the old vertical centre became horizontal.
  await expect(preview).toHaveAttribute('data-crop-x', '50');
  await expect(preview).toHaveAttribute('data-crop-y', '70');

  await rotateLeft.click();
  await expect(preview).toHaveAttribute('data-rotation', '0');
  await expect(preview).toHaveAttribute('data-crop-x', '70');
  await expect(positionX).toBeEnabled();
  await expect(positionY).toBeDisabled();

  // Half a turn leaves the aspect ratio alone but mirrors the framing.
  await rotateRight.click();
  await rotateRight.click();
  await expect(preview).toHaveAttribute('data-rotation', '2');
  await expect(preview).toHaveAttribute('data-crop-x', '30');
  await expect(positionX).toBeEnabled();
  await expect(positionY).toBeDisabled();

  await dialog.getByRole('button', {name: 'Reset photo'}).click();
  await expect(preview).toHaveAttribute('data-rotation', '0');
  await expect(preview).toHaveAttribute('data-crop-x', '50');
  await expect(preview).toHaveAttribute('data-crop-y', '50');
  await expect(preview).toHaveAttribute('data-crop-zoom', '1');
  await expect(positionX).toBeEnabled();
  await expect(positionY).toBeDisabled();

  // A quarter turn puts the short side on the other axis, so the square that
  // comes out is still the 8px short side of the now upright photo.
  await rotateRight.click();
  await submitPetForm(dialog);

  await expect.poll(() => readUploadedImage(page)).toEqual({
    name: 'pet-cropped.webp',
    type: 'image/webp',
    width: 8,
    height: 8,
  });
});

test('upload falls back to another format when WebP cannot be encoded', async ({
  page,
}) => {
  // Decodes, re-crops and re-encodes a real photo in the page under mobile
  // emulation. That work is genuinely slow and gets slower as the suite fills
  // every worker, so it needs a budget above the default.
  test.slow();
  await captureUploadedImage(page);
  await page.addInitScript(() => {
    const nativeToBlob = HTMLCanvasElement.prototype.toBlob;
    // Browsers without a canvas WebP encoder silently hand back another format.
    HTMLCanvasElement.prototype.toBlob = function toBlob(
      callback,
      type,
      quality,
    ) {
      return type === 'image/webp'
        ? nativeToBlob.call(this, callback, 'image/png')
        : nativeToBlob.call(this, callback, type, quality);
    };
  });

  await page.goto('/');
  await page.getByRole('button', {name: 'Publish my pet'}).click();
  const dialog = page.getByRole('dialog', {name: 'Share your pet'});
  await dialog.locator('input[type="file"]').setInputFiles(WIDE_PET);
  await expect(
    dialog.getByRole('group', {name: 'Actual display preview'}),
  ).toBeVisible();

  await submitPetForm(dialog);

  await expect.poll(() => readUploadedImage(page)).toEqual({
    name: 'pet-cropped.jpg',
    type: 'image/jpeg',
    width: 8,
    height: 8,
  });
});

test('choosing a photo keeps keyboard focus inside the dialog', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', {name: 'Publish my pet'}).click();
  const dialog = page.getByRole('dialog', {name: 'Share your pet'});
  await expect(
    dialog.getByRole('heading', {name: 'Share your pet'}),
  ).toBeFocused();
  // The visible buttons drive the file input, so it must not be a tab stop.
  await expect(dialog.locator('input[type="file"]')).toHaveAttribute(
    'tabindex',
    '-1',
  );

  const chooser = page.waitForEvent('filechooser');
  await dialog.getByRole('button', {name: /JPEG, PNG, or WebP/}).click();
  await (await chooser).setFiles(WIDE_PET);

  await expect(
    dialog.getByRole('group', {name: 'Actual display preview'}),
  ).toBeFocused();
});

test('mobile upload separates photo editing from pet details and routes validation focus', async ({
  page,
}) => {
  test.skip(
    (page.viewportSize()?.width ?? 0) >= 768,
    'The two-step workflow is a mobile layout promise.',
  );
  await page.goto('/');
  await page.getByRole('button', {name: 'Publish my pet'}).click();
  const dialog = page.getByRole('dialog', {name: 'Share your pet'});

  await expect(dialog.getByText('Step 1 of 2 · Adjust photo')).toBeVisible();
  await expect(dialog.getByPlaceholder('Mochi')).toBeHidden();
  const continueButton = dialog.getByRole('button', {name: 'Continue'});
  await expect(continueButton).toBeDisabled();

  await dialog.locator('input[type="file"]').setInputFiles(WIDE_PET);
  await expect(continueButton).toBeEnabled();
  await continueButton.click();
  await expect(dialog.getByText('Step 2 of 2 · Pet details')).toBeFocused();
  await expect(dialog.getByText('Photo ready')).toBeVisible();

  await dialog.getByRole('button', {name: 'Submit for review'}).click();
  const nickname = dialog.getByPlaceholder('Mochi');
  await expect(nickname).toBeFocused();
  await expect(nickname).toHaveAttribute('aria-invalid', 'true');

  await dialog.getByRole('button', {name: 'Edit photo'}).click();
  await expect(dialog.getByText('Step 1 of 2 · Adjust photo')).toBeVisible();
  await expect(
    dialog.getByRole('group', {name: 'Actual display preview'}),
  ).toBeFocused();
});

test('the upload target accepts a dropped photo', async ({page}) => {
  await page.goto('/');
  await page.getByRole('button', {name: 'Publish my pet'}).click();
  const dialog = page.getByRole('dialog', {name: 'Share your pet'});
  const target = dialog.getByRole('button', {name: /JPEG, PNG, or WebP/});

  await target.evaluate((element, fixture) => {
    const bytes = Uint8Array.from(atob(fixture.base64), (value) =>
      value.charCodeAt(0),
    );
    const transfer = new DataTransfer();
    transfer.items.add(
      new File([bytes], fixture.name, {type: fixture.mimeType}),
    );
    element.dispatchEvent(
      new DragEvent('drop', {bubbles: true, cancelable: true, dataTransfer: transfer}),
    );
  }, {
    base64: WIDE_PET.buffer.toString('base64'),
    name: WIDE_PET.name,
    mimeType: WIDE_PET.mimeType,
  });

  await expect(
    dialog.getByRole('group', {name: 'Actual display preview'}),
  ).toBeVisible();

  const preview = dialog.getByRole('group', {name: 'Actual display preview'});
  await preview.evaluate((element) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File(['first'], 'first.png', {type: 'image/png'}));
    transfer.items.add(new File(['second'], 'second.png', {type: 'image/png'}));
    element.dispatchEvent(
      new DragEvent('drop', {bubbles: true, cancelable: true, dataTransfer: transfer}),
    );
  });
  await expect(dialog.getByText('Choose one pet photo at a time.')).toBeVisible();
  await expect(preview).toBeVisible();
});

test('a rejected replacement photo preserves the one it replaces', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', {name: 'Publish my pet'}).click();
  const dialog = page.getByRole('dialog', {name: 'Share your pet'});
  const fileInput = dialog.locator('input[type="file"]');
  const preview = dialog.getByRole('group', {
    name: 'Actual display preview',
  });

  await fileInput.setInputFiles(WIDE_PET);
  await expect(preview).toBeVisible();

  await fileInput.setInputFiles({
    name: 'notes.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('not a photo'),
  });

  await expect(preview).toBeVisible();
  await expect(
    dialog.getByText('Choose a supported pet photo under 10 MB.'),
  ).toBeVisible();
  await expect(dialog.getByRole('button', {name: 'Choose another photo'})).toBeVisible();
});

// `.app-dialog` used to set `max-width` while unlayered, which beats Tailwind's
// utilities layer no matter the specificity — so every dialog's `max-w-*` was
// silently dead and the panel filled the window.
test('the upload dialog stays a dialog instead of filling the window', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', {name: 'Publish my pet'}).click();
  const dialog = page.getByRole('dialog', {name: 'Share your pet'});
  await expect(dialog).toBeVisible();

  const box = await dialog.boundingBox();
  const viewportWidth = page.viewportSize()?.width ?? 0;
  expect(box).not.toBeNull();
  // 56rem is the desktop cap; the mobile viewport is narrower than that anyway.
  expect(box?.width ?? 0).toBeLessThanOrEqual(896);
  expect(box?.width ?? 0).toBeLessThanOrEqual(viewportWidth - 32);
});

test('the photo sits beside the text fields on a desktop viewport', async ({
  page,
}) => {
  test.skip(
    (page.viewportSize()?.width ?? 0) < 1024,
    'The two-column split is a desktop layout promise.',
  );
  await page.goto('/');
  await page.getByRole('button', {name: 'Publish my pet'}).click();
  const dialog = page.getByRole('dialog', {name: 'Share your pet'});
  await dialog.locator('input[type="file"]').setInputFiles(WIDE_PET);

  const preview = dialog.getByRole('group', {name: 'Actual display preview'});
  await expect(preview).toBeVisible();
  const photo = await preview.boundingBox();
  const nickname = await dialog.getByPlaceholder('Mochi').boundingBox();
  expect(photo).not.toBeNull();
  expect(nickname).not.toBeNull();
  if (!photo || !nickname) return;

  // Side by side means the nickname starts to the right of the photo panel and
  // the two share vertical space rather than stacking.
  expect(nickname.x).toBeGreaterThan(photo.x + photo.width);
  expect(nickname.y).toBeLessThan(photo.y + photo.height);
});

// The server caps a nickname at 30 characters and collapses whitespace, but it
// accepts an unbroken run of them, so this is a publishable name.
const LONGEST_UNBROKEN_NICKNAME = 'W'.repeat(30);

// The home page root carries overflow-x-hidden, so an over-wide name is clipped
// rather than scrolled. Measuring the heading itself catches both shapes of the
// bug; measuring scrollWidth here would not.
test('an unbroken 30-character nickname stays inside the viewport', async ({
  page,
}) => {
  await mockCommunityPet(
    page,
    LONGEST_UNBROKEN_NICKNAME,
    'B'.repeat(160),
  );
  await page.goto('/');
  const heading = page.getByRole('heading', {
    name: LONGEST_UNBROKEN_NICKNAME,
    exact: true,
    level: 1,
  });
  await expect(heading).toBeVisible();

  const box = await heading.boundingBox();
  const viewport = page.viewportSize();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(viewport!.width);
});

test('an unbroken 30-character nickname stays readable on the share page', async ({
  page,
}) => {
  const petId = '11111111-2222-4333-8444-555555555555';
  await page.route(`**/api/pets/${petId}`, (route) =>
    route.fulfill({
      json: {
        pet: {
          id: petId,
          nickname: LONGEST_UNBROKEN_NICKNAME,
          bio: 'B'.repeat(160),
          imageUrl: `/api/pets/${petId}/image`,
          petCount: 7,
          expiresAt: null,
          location: null,
        },
      },
    }),
  );
  await page.route(`**/api/pets/${petId}/image`, (route) =>
    route.fulfill({contentType: 'image/png', body: PIXEL_PNG}),
  );

  await page.goto(`/pet/${petId}/`);
  const heading = page.getByRole('heading', {
    name: LONGEST_UNBROKEN_NICKNAME,
    exact: true,
    level: 1,
  });
  const profile = page.getByTestId('pet-profile');
  await expect(profile).toBeVisible();
  // The portrait's decorative blur intentionally extends beyond its box.
  // Check the actual text, including the intro and second heading.
  expect(await profile.locator('p, h1, h2').evaluateAll((nodes) =>
    nodes.every((el) => el.scrollWidth <= el.clientWidth &&
      el.getBoundingClientRect().right <= window.innerWidth),
  )).toBe(true);
  await expect(heading).toBeVisible();

  const box = await heading.boundingBox();
  const viewport = page.viewportSize();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(viewport!.width);
});

test('keyboard petting shows its feedback inside the viewport', async ({
  page,
}) => {
  await page.goto('/');

  // The feedback element is removed again after about a second, so its position
  // is recorded the moment it is inserted. Reading it afterwards would race that
  // cleanup and turn this into a flaky test under load.
  await page.evaluate(() => {
    const store = window as unknown as {__petFeedbackRect?: DOMRect | null};
    store.__petFeedbackRect = null;
    new MutationObserver(() => {
      const element = document.querySelector('.pet-feedback');
      if (element && !store.__petFeedbackRect) {
        store.__petFeedbackRect = element.getBoundingClientRect().toJSON();
      }
    }).observe(document.body, {childList: true, subtree: true});
  });

  await page.getByRole('button', {name: 'Pet the animal'}).focus();
  await page.keyboard.press('Enter');

  const handle = await page.waitForFunction(
    () =>
      (window as unknown as {__petFeedbackRect?: DOMRect | null})
        .__petFeedbackRect ?? null,
  );
  const box: DOMRect = await handle.jsonValue();
  const viewport = page.viewportSize();
  expect(viewport).not.toBeNull();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport!.width);
  expect(box.y + box.height).toBeLessThanOrEqual(viewport!.height);
});

test('sustained petting does not pile up feedback elements', async ({page}) => {
  // Forty real clicks at a rate a thumb can hold, so this exercises the case
  // the old cleanup could not: it restarted its timer on every new label, so
  // under a steady click it never fired and the finished animations stayed in
  // the document for as long as the tab was open.
  test.slow();
  await page.goto('/');
  const petButton = page.getByRole('button', {name: 'Pet the animal'});
  const feedback = page.locator('.pet-feedback');

  for (let interaction = 0; interaction < 40; interaction += 1) {
    await petButton.click({force: true});
    await page.waitForTimeout(100);
    // A label lives 700ms, so a 100ms cadence keeps at most a handful on
    // screen. Anything beyond that is an element nobody can see.
    expect(await feedback.count()).toBeLessThanOrEqual(12);
  }

  // And the last of them leaves once the clicking stops.
  await expect(feedback).toHaveCount(0);
});

/**
 * The sweep used to stop for good if one of its timers ran early.
 *
 * A timeout can fire a hair before the deadline it was handed, because the
 * clock the scheduler works from is not the one `Date.now()` reads. The filter
 * then dropped nothing, which left the head entry -- and so the effect's
 * dependency -- unchanged, so no further timer was ever scheduled and every
 * later label stayed in the document for the life of the tab.
 *
 * It surfaced as a rare failure of the test above: roughly one run in three,
 * the count climbed by one per click from some point onward and never came
 * back down. Shaving a few milliseconds off every timer reproduces it on
 * demand instead of waiting for the machine to be unlucky.
 */
test('feedback still drains when a sweep timer runs early', async ({page}) => {
  test.slow();
  await page.addInitScript(() => {
    const nativeSetTimeout = window.setTimeout.bind(window);
    window.setTimeout = ((
      handler: TimerHandler,
      delay?: number,
      ...args: unknown[]
    ) =>
      nativeSetTimeout(
        handler,
        typeof delay === 'number' && delay > 20 ? delay - 5 : delay,
        ...args,
      )) as typeof window.setTimeout;
  });

  await page.goto('/');
  const petButton = page.getByRole('button', {name: 'Pet the animal'});
  const feedback = page.locator('.pet-feedback');

  for (let interaction = 0; interaction < 30; interaction += 1) {
    await petButton.click({force: true});
    await page.waitForTimeout(100);
    expect(await feedback.count()).toBeLessThanOrEqual(12);
  }
  await expect(feedback).toHaveCount(0);
});

const OWNED_PET_ID = '99999999-8888-4777-8666-555555555555';

/** Signs the browser in as an owner whose pet is in the given review state. */
async function mockOwnedPet(page: Page, status: 'approved' | 'pending') {
  await page.addInitScript(() => {
    localStorage.setItem('pet-clicker-owner-token', 'f'.repeat(64));
  });
  await page.route('**/api/my-pet', (route) =>
    route.fulfill({
      json: {
        pet: {
          id: OWNED_PET_ID,
          nickname: 'Mochi',
          bio: '',
          imageUrl: '/api/my-pet/image',
          petCount: 3,
          expiresAt: null,
          location: null,
          status,
          moderationMessage: null,
        },
      },
    }),
  );
  await page.route('**/api/my-pet/image', (route) =>
    route.fulfill({contentType: 'image/png', body: PIXEL_PNG}),
  );
}

test('an approved pet raises a notification dot until it is opened', async ({
  page,
}) => {
  await mockOwnedPet(page, 'approved');
  await page.goto('/');

  const bell = page.getByRole('button', {
    name: 'Your pet: a new review result is waiting',
  });
  await expect(bell).toBeVisible();

  await bell.click();

  // The verdict has to arrive where the click was. It used to be written into
  // the status line at the foot of the game section, about 1,100px below a bell
  // that sits in the header, so `toBeVisible` passed while the owner saw
  // nothing at all -- hence `toBeInViewport`.
  const notice = page.getByRole('dialog');
  await expect(notice).toBeInViewport();
  await expect(
    notice.getByText('Your pet passed review and is public now.'),
  ).toBeVisible();
  expect(await blockingAxeViolations(page)).toEqual([]);

  await notice.getByRole('button', {name: 'Got it'}).click();
  await expect(notice).toBeHidden();

  // Dismissing lands on the pet the news was about.
  await expect(page.getByRole('heading', {name: 'Mochi'})).toBeVisible();
  await expect(
    page.getByRole('button', {name: 'Your pet: no new review result'}),
  ).toBeVisible();

  // The acknowledgement is what survives a reload, not the dot.
  await page.reload();
  await expect(
    page.getByRole('button', {name: 'Your pet: no new review result'}),
  ).toBeVisible();
});

test('a pet still awaiting review raises no notification', async ({page}) => {
  await mockOwnedPet(page, 'pending');
  await page.goto('/');
  const bell = page.getByRole('button', {
    name: 'Your pet: no new review result',
  });
  await expect(bell).toBeVisible();

  // No dot is not the same as nothing to say: opening the bell still has to
  // answer "where is my pet up to?".
  await bell.click();
  const notice = page.getByRole('dialog');
  await expect(notice).toBeInViewport();
  await expect(
    notice.getByText('Waiting for a reviewer to take a look.'),
  ).toBeVisible();
});

async function blockingAxeViolations(page: Page) {
  const results = await new AxeBuilder({page})
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  return results.violations.filter(
    (violation) =>
      violation.impact === 'serious' || violation.impact === 'critical',
  );
}

test('home page has no serious or critical axe violations', async ({page}) => {
  await page.goto('/');
  await expect(page.getByRole('button', {name: 'Publish my pet'})).toBeVisible();
  expect(await blockingAxeViolations(page)).toEqual([]);
});

// The pages nobody plays on but everybody can reach. They were unchecked long
// enough for their shared eyebrow to sit at 4.39:1 on the light canvas, so both
// schemes are checked: the palette flips per scheme, and only one side of it
// was ever wrong.
test('the standing pages have no serious or critical axe violations', async ({
  page,
}) => {
  test.slow();
  for (const path of [
    '/privacy/',
    '/terms/',
    '/about/',
    '/journal/',
    '/404.html',
  ]) {
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({colorScheme});
      await page.goto(path);
      await expect(page.getByRole('heading', {level: 1})).toBeVisible();
      expect(
        await blockingAxeViolations(page),
        `${path} in ${colorScheme} mode`,
      ).toEqual([]);
    }
  }
});

// One client rect per line box, so this counts the rendered lines rather than
// inferring them from a height.
async function renderedLineCount(page: Page, selector: string) {
  return page.evaluate((target) => {
    const element = document.querySelector(target);
    if (!element) return -1;
    const range = document.createRange();
    range.selectNodeContents(element);
    return range.getClientRects().length;
  }, selector);
}

test('the headline holds one line on a desktop viewport', async ({page}) => {
  // Guards against the container narrowing again. It cannot reproduce the
  // original report: that browser renders Segoe UI, which is wider than the
  // font this runner falls back to, and is why the title wrapped there while
  // fitting in these captures. The real protection is the container's headroom.
  test.skip(
    (page.viewportSize()?.width ?? 0) < 1024,
    'The single-line title is a desktop layout promise.',
  );
  await page.goto('/');
  await expect(page.getByRole('heading', {level: 1})).toBeVisible();
  expect(await renderedLineCount(page, 'h1#game-title')).toBe(1);
});

test('both headers name the global counter for assistive technology', async ({
  page,
}) => {
  const petId = '11111111-2222-4333-8444-555555555555';
  // Attached rather than visible: the name is carried by screen-reader-only
  // text, which is deliberately clipped out of sight.
  const counterName = /Global affection: \d/;
  await page.goto('/');
  await expect(
    page.locator('header').getByText(counterName),
  ).toBeAttached();

  await page.route(`**/api/pets/${petId}`, (route) =>
    route.fulfill({
      json: {
        pet: {
          id: petId,
          nickname: 'Mochi',
          bio: '',
          imageUrl: `/api/pets/${petId}/image`,
          petCount: 1,
          expiresAt: null,
          location: null,
        },
      },
    }),
  );
  await page.route(`**/api/pets/${petId}/image`, (route) =>
    route.fulfill({contentType: 'image/png', body: PIXEL_PNG}),
  );
  await page.goto(`/pet/${petId}/`);
  await expect(page.locator('header').getByText(counterName)).toBeAttached();
});

test('a growing counter never moves the header controls', async ({page}) => {
  await page.route('**/api/click', (route) =>
    route.fulfill({json: {success: true, globalClicks: 1_234_567}}),
  );
  await page.goto('/');
  const settings = page.getByRole('button', {name: 'Settings'});
  await expect(settings).toBeVisible();
  const before = await settings.boundingBox();

  await page.getByRole('button', {name: 'Pet the animal'}).click({force: true});
  // The screen-reader copy, which is the one occurrence carrying the label.
  await expect(
    page.locator('header').getByText(/Global affection: 1,234,567/),
  ).toBeAttached();

  const after = await settings.boundingBox();
  expect(after!.x).toBe(before!.x);
});

test('a total too wide for a phone header is shortened, not wrapped', async ({
  page,
}) => {
  test.skip(
    (page.viewportSize()?.width ?? 0) >= 640,
    'Wide screens spell the total out; only the narrow layout shortens it.',
  );
  await page.route('**/api/click', (route) =>
    route.fulfill({json: {success: true, globalClicks: 123_456_789}}),
  );
  await page.goto('/');
  const header = page.locator('header > div');
  const oneLine = (await header.boundingBox())!.height;

  await page.getByRole('button', {name: 'Pet the animal'}).click({force: true});
  await expect(page.locator('header').getByText('Global', {exact: true})).toBeVisible();
  await expect(header.getByText('123M')).toBeVisible();
  // A total that had to wrap would push the brand onto a second line and take
  // the header down with it.
  expect((await header.boundingBox())!.height).toBe(oneLine);
  // Shortened for the eye only; the exact figure still reaches a screen reader.
  await expect(header.getByText(/Global affection: 123,456,789/)).toBeAttached();
});

/**
 * True only when two boxes actually cover shared pixels. A plain
 * `brand.right <= cluster.left` comparison used to stand in for this, but it
 * assumes the two are on the same line -- once the cluster is allowed to wrap
 * onto its own row, that comparison can misfire on rows that never touch. A
 * real rectangle intersection stays correct however the two are laid out.
 */
function boxesOverlap(
  a: {x: number; y: number; width: number; height: number},
  b: {x: number; y: number; width: number; height: number},
) {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

test('the brand name never overlaps the pill cluster on a phone header', async ({
  page,
}) => {
  test.skip(
    (page.viewportSize()?.width ?? 0) >= 640,
    'Only a narrow header has to fight the pill cluster for space.',
  );
  await page.goto('/');

  // Gate on the presence pill actually having rendered its first frame --
  // both pills need to be on screen for this to be a meaningful check. The
  // sr-only copy and the `sm:inline` copy share the same string, so pick
  // the first match rather than asserting on a locator that resolves to two.
  await expect(
    page.locator('header').getByText(/right now/).first(),
  ).toBeAttached();

  const brandBox = (await page
    .locator('header')
    .getByText('Pet Clicker', {exact: true})
    .boundingBox())!;
  const affectionBox = (await page
    .locator('header')
    .getByText('Global', {exact: true})
    .boundingBox())!;

  // If the pill cluster ever outgrows the header again, this catches it
  // colliding with (rather than gracefully truncating or wrapping clear of)
  // the brand name.
  expect(boxesOverlap(brandBox, affectionBox)).toBe(false);
});

test('the brand name never overlaps the cluster once the moderation bell joins it', async ({
  page,
}) => {
  test.skip(
    (page.viewportSize()?.width ?? 0) >= 640,
    'Only a narrow header has to fight the full pill-and-icon cluster for space.',
  );
  // A signed-in owner's header carries a fourth control -- the bell -- on top
  // of the two pills. That extra width is what actually crushed the brand
  // name down to nothing in production; the anonymous case above never
  // exercised it. Forcing a wide, multi-digit total (rather than trusting
  // whatever the dev counter happens to hold) is what makes the crush
  // reproduce reliably instead of only on a lucky draw.
  //
  // The project's mobile viewport (390px) is roomy enough that a crushed
  // name still clears its neighbour by a few pixels -- WCAG's 320px reflow
  // floor is where a real phone actually drove the two into each other, so
  // that's the width this regression needs to be pinned at.
  await page.setViewportSize({width: 320, height: page.viewportSize()!.height});
  await mockOwnedPet(page, 'approved');
  await page.route('**/api/click', (route) =>
    route.fulfill({json: {success: true, globalClicks: 1_234_567}}),
  );
  await page.goto('/');

  await expect(
    page.locator('header').getByText(/right now/).first(),
  ).toBeAttached();
  await expect(
    page.getByRole('button', {name: 'Your pet: a new review result is waiting'}),
  ).toBeVisible();
  await page.getByRole('button', {name: 'Pet the animal'}).click({force: true});
  await expect(
    page.locator('header').getByText(/Global affection: 1,234,567/),
  ).toBeAttached();

  const brandBox = (await page
    .locator('header')
    .getByText('Pet Clicker', {exact: true})
    .boundingBox())!;
  // The pill cluster wraps (or doesn't) as a single block, so its leading
  // edge -- the "Global" label -- is where a crush first shows up; that's
  // what actually collided with the brand name in production, not the bell
  // trailing behind it.
  const affectionBox = (await page
    .locator('header')
    .getByText('Global', {exact: true})
    .boundingBox())!;

  expect(boxesOverlap(brandBox, affectionBox)).toBe(false);
});

test('the counter shows a placeholder before its first total arrives', async ({
  page,
}) => {
  // Intercepted and never connected upstream, so no initial total is sent.
  await page.routeWebSocket(/\/api\/stream/, () => {});
  await page.goto('/');
  const header = page.locator('header');
  await expect(header.getByText('—')).toBeVisible();
  await expect(header.getByText(/Global affection: Loading/)).toBeAttached();
  // A zero would be a claim about the world rather than an admission of not
  // knowing yet.
  await expect(header.getByText(/Global affection: 0$/)).toHaveCount(0);
});

test('the settings menu opens, closes on Escape, and returns focus', async ({
  page,
}) => {
  await page.goto('/');
  const settings = page.getByRole('button', {name: 'Settings'});
  await expect(settings).toHaveAttribute('aria-expanded', 'false');
  await expect(
    page.getByRole('button', {name: /Language:/}),
  ).toHaveCount(0);

  await settings.click();
  await expect(
    page.getByRole('button', {name: 'Close settings'}),
  ).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('button', {name: /Language:/})).toBeVisible();
  await expect(
    page.getByRole('button', {name: /Switch to (dark|light) mode/}),
  ).toBeVisible();
  await expect(page.getByRole('button', {name: /sound/i})).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', {name: /Language:/})).toHaveCount(0);
  await expect(settings).toBeFocused();
});

test('sound defaults on and remembers an opt-out choice', async ({
  page,
}) => {
  // Playwright gives each test fresh storage. Clearing it on every navigation
  // would also discard the user's explicit choice on the reload below.
  await page.goto('/');
  expect(await page.evaluate(() => localStorage.getItem('pet-clicker-sound-enabled'))).toBeNull();
  await page.getByRole('button', {name: 'Pet the animal'}).click();
  await page.getByRole('button', {name: 'Settings'}).click();
  await expect(
    page.getByRole('button', {name: 'Mute sound'}),
  ).toBeVisible();
  await page.getByRole('button', {name: 'Mute sound'}).click();
  await expect(
    page.getByRole('button', {name: 'Turn on sound'}),
  ).toBeVisible();
  await page.reload();
  await page.getByRole('button', {name: 'Settings'}).click();
  await expect(
    page.getByRole('button', {name: 'Turn on sound'}),
  ).toBeVisible();
});

test('the settings menu reaches the product introduction in both languages', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', {name: 'Settings'}).click();
  await page.getByRole('link', {name: 'About Pet Clicker'}).click();

  await expect(page).toHaveURL(/\/about\/$/);
  await expect(page.getByRole('heading', {level: 1})).toHaveText(
    'Pet an animal on the other side of the world.',
  );
  await expect(page.getByRole('link', {name: 'Start petting'})).toBeVisible();
  expect(await blockingAxeViolations(page)).toEqual([]);

  // The page carries the language the visitor already chose in the game.
  await page.getByRole('button', {name: 'Settings'}).click();
  await page.getByRole('button', {name: /Language:/}).click();
  await expect(page.getByRole('heading', {level: 1})).toHaveText(
    '摸摸世界另一端的宠物。',
  );
  await expect(page).toHaveTitle(/关于 Pet Clicker/);
  expect(await blockingAxeViolations(page)).toEqual([]);
});

test('the settings menu closes when a click lands outside it', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', {name: 'Settings'}).click();
  await expect(page.getByRole('button', {name: /Language:/})).toBeVisible();

  // A raw pointer press well clear of the panel. Clicking a named element would
  // instead assert that element is hittable, which the open panel may cover.
  const viewport = page.viewportSize()!;
  await page.mouse.click(12, viewport.height - 12);
  await expect(page.getByRole('button', {name: /Language:/})).toHaveCount(0);
});

test('the theme toggle switches, persists, and stays accessible', async ({
  page,
}) => {
  // Pinning the system scheme makes the toggle's starting label deterministic.
  await page.emulateMedia({colorScheme: 'light'});
  await page.goto('/');
  await expect(page.getByRole('button', {name: 'Publish my pet'})).toBeVisible();
  const html = page.locator('html');
  await expect(html).not.toHaveAttribute('data-theme');

  const settings = page.getByRole('button', {name: 'Settings'});
  await settings.click();
  await page.getByRole('button', {name: 'Switch to dark mode'}).click();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('meta[name="theme-color"]').first()).toHaveAttribute(
    'content',
    '#211e32',
  );
  await expect(
    page.getByRole('button', {name: 'Language: English'}),
  ).toHaveCSS('color', 'rgb(226, 232, 240)');
  expect(await blockingAxeViolations(page)).toEqual([]);

  await page.getByRole('button', {name: 'Switch to light mode'}).click();
  await expect(html).toHaveAttribute('data-theme', 'light');
  await expect(
    page.getByRole('button', {name: 'Language: English'}),
  ).toHaveCSS('color', 'rgb(98, 67, 56)');
  expect(await blockingAxeViolations(page)).toEqual([]);

  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'light');
});

test('postcard keeps the pet in reach and respects reduced motion', async ({page}) => {
  await page.emulateMedia({reducedMotion: 'reduce'});
  await page.goto('/');
  const pet = page.getByRole('button', {name: 'Pet the animal'});
  await expect(pet).toBeInViewport({ratio: 1});
  await expect(pet.locator('.mascot')).toHaveCSS('animation-name', 'none');
  await pet.press('Space');
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '5');
  await expect(page.locator('.pet-feedback')).toBeHidden();
  await expect(page.locator('.postcard-scene')).toHaveAttribute('aria-hidden', 'true');
});

test('all 24 earned cards have distinct, loadable postage illustrations', async ({page}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'pet-clicker-game-progress',
      JSON.stringify({version: 1, level: 60, affection: 0}),
    );
  });
  await page.goto('/');
  await page.locator('.fact-collection-trigger').click();
  const stamps = page.getByRole('dialog').locator('.fact-stamp-art');
  await expect(stamps).toHaveCount(24);
  const cells = await stamps.evaluateAll((nodes) =>
    nodes.map((node) => getComputedStyle(node).backgroundPosition),
  );
  expect(new Set(cells).size).toBe(24);
  const dimensions = await stamps.first().evaluate(async (node) => {
    const image = new Image();
    image.src = getComputedStyle(node).backgroundImage.slice(5, -2);
    await image.decode();
    return [image.naturalWidth / 6, image.naturalHeight / 4];
  });
  expect(dimensions[0]).toBe(dimensions[1]);
  expect(dimensions[0]).toBeGreaterThanOrEqual(128);
});
