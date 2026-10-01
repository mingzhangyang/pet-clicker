import {expect, test, type Page, type WebSocketRoute} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

async function mockDiscovery(page: Page) {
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
  await page.route('**/api/metrics', (route) => route.fulfill({status: 204}));
}

async function openMap(page: Page) {
  const button = page.getByRole('button', {name: 'Explore the pet map'});
  if (await button.isVisible()) await button.click();
  await expect(page.locator('#pet-map-panel')).toBeVisible();
}

async function openUploadDetails(page: Page) {
  await page.goto('/');
  await page.getByRole('button', {name: 'Publish my pet'}).click();
  const dialog = page.getByRole('dialog', {name: 'Share your pet'});
  await dialog.locator('input[type="file"]').setInputFiles({
    name: 'pet.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAABAAAAAICAYAAADwdn+XAAAAGUlEQVR4nGP4z8DwHx8mIP2foIpRA4aCAQCNpv8BMqhbfwAAAABJRU5ErkJggg==',
      'base64',
    ),
  });
  await expect(
    dialog.getByRole('group', {name: 'Actual display preview'}),
  ).toBeVisible();
  const next = dialog.getByRole('button', {name: 'Continue', exact: true});
  if (await next.isVisible()) await next.click();
  return dialog;
}

test.beforeEach(async ({page}) => {
  await mockDiscovery(page);
});

test('50 and 100 taps celebrate without motion and disappear after the announcement', async ({
  page,
}) => {
  await page.emulateMedia({reducedMotion: 'reduce'});
  await page.route('**/api/click', (route) =>
    route.fulfill({json: {success: true, globalClicks: 10}}),
  );
  await page.clock.install();
  await page.goto('/');
  const tap = async (count: number) =>
    page
      .getByRole('button', {name: 'Pet the cat'})
      .evaluate((button, clicks) => {
        for (let i = 0; i < clicks; i += 1)
          (button as HTMLButtonElement).click();
      }, count);
  await tap(50);
  await expect(
    page.getByText('50 taps in a row — a little extra love!', {exact: true}),
  ).toBeVisible();
  await expect(page.locator('.pet-combo-spark')).toHaveCount(0);
  await page.clock.runFor(451);
  await tap(100);
  await expect(
    page.getByText('100 taps in a row — a little extra love!', {exact: true}),
  ).toBeVisible();
  await page.clock.runFor(4_000);
  await expect(
    page.getByText('100 taps in a row — a little extra love!', {exact: true}),
  ).toHaveCount(0);
});

test('milestone and reward controls fit 320px and remain accessible in both themes and languages', async ({
  page,
}, testInfo) => {
  if ((page.viewportSize()?.width ?? 0) < 640)
    await page.setViewportSize({width: 320, height: 844});
  await page.routeWebSocket(/\/api\/stream/, (route) =>
    route.send(
      JSON.stringify({type: 'init', globalClicks: 1_000_000, presence: 2}),
    ),
  );
  await page.goto('/');
  await page.getByRole('button', {name: 'Settings'}).click();
  for (const theme of ['light', 'dark'] as const) {
    await page.emulateMedia({colorScheme: theme});
    await expect(page.getByRole('button', {name: /Language:/})).toHaveCSS(
      'color',
      theme === 'light' ? 'rgb(51, 65, 85)' : 'rgb(226, 232, 240)',
    );
    expect(
      (await new AxeBuilder({page}).analyze()).violations.filter(
        (v) => v.impact === 'serious' || v.impact === 'critical',
      ),
    ).toEqual([]);
  }
  await page.getByRole('button', {name: /Language:/}).click();
  await page.keyboard.press('Escape');
  await expect(page.getByText('下一张知识卡在等级 2 解锁。')).toBeVisible();
  await expect(
    page.getByRole('button', {name: '分享这个里程碑'}),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath('rewards-zh-dark.png'),
    fullPage: true,
  });
});

test('a real click in an independent browser reaches the other browser map', async ({
  page,
  browser,
}) => {
  const other = await browser.newContext({viewport: page.viewportSize()!});
  try {
    const sender = await other.newPage();
    await mockDiscovery(sender);
    await page.goto('/');
    await sender.goto('/');
    await openMap(page);
    await expect(
      page.getByText('Live activity connected', {exact: true}),
    ).toBeVisible();
    // The click endpoint and both WebSockets use the real local Worker/DO.
    await sender
      .getByRole('button', {name: 'Pet the cat'})
      .click({force: true});
    const pulse = page.locator('.map-click-pulse.fill-amber-300').last();
    await expect(pulse).toBeAttached();
    expect(
      await pulse.evaluate((el) => Number(getComputedStyle(el).opacity)),
    ).toBeGreaterThan(0);
    await expect(page.locator('.map-click-pulse.fill-pink-500')).toHaveCount(0);
    await expect(
      page.getByText(
        'City totals refresh about once a minute; live taps update the affection number right away.',
      ),
    ).toBeVisible();
  } finally {
    await other.close();
  }
});

test('city marker shows live affection and uses singular pet copy', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.clear();
  });
  await page.unroute('**/api/pets/random**');
  await page.unroute('**/api/pets/map');
  const location = {
    id: 'test-city',
    label: 'Test City, Test Region, Test Country',
    city: 'Test City',
    region: 'Test Region',
    countryCode: 'TC',
    lat: 12.5,
    lng: -45.5,
  };
  await page.route('**/api/pets/random**', (route) =>
    route.fulfill({
      json: {
        pet: {
          id: '11111111-1111-4111-8111-111111111111',
          nickname: 'Mochi',
          bio: '',
          imageUrl: '/avatars/avatar-cat.webp',
          petCount: 83,
          expiresAt: null,
          location,
        },
      },
    }),
  );
  await page.route('**/api/pets/map**', (route) =>
    route.fulfill({
      json: {
        locations: [{...location, petCount: 1, totalAffection: 83}],
        truncated: false,
      },
    }),
  );
  await page.route('**/api/click', (route) =>
    route.fulfill({
      json: {
        success: true,
        globalClicks: 1,
        petClicks: 84,
        mapSequence: 1,
      },
    }),
  );
  await page.goto('/');
  await openMap(page);
  await expect(
    page.locator('[data-map-marker-value="test-city"]'),
  ).toHaveText('83');
  await expect(
    page.getByRole('button', {
      name: /Test City, Test Region, Test Country: 1 pet, 83 affection/,
    }),
  ).toBeVisible();

  await page.getByRole('button', {name: 'Pet Mochi'}).click();
  await expect(
    page.locator('[data-map-marker-value="test-city"]'),
  ).toHaveText('84');
  await expect(
    page.getByRole('button', {
      name: /Test City, Test Region, Test Country: 1 pet, 84 affection/,
    }),
  ).toBeVisible();
});

test('accepted local click survives an in-flight initial map snapshot', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.clear();
  });
  await page.unroute('**/api/pets/random**');
  await page.unroute('**/api/pets/map');
  const location = {
    id: 'test-city',
    label: 'Test City, Test Region, Test Country',
    city: 'Test City',
    region: 'Test Region',
    countryCode: 'TC',
    lat: 12.5,
    lng: -45.5,
  };
  await page.route('**/api/pets/random**', (route) =>
    route.fulfill({
      json: {
        pet: {
          id: '11111111-1111-4111-8111-111111111111',
          nickname: 'Mochi',
          bio: '',
          imageUrl: '/avatars/avatar-cat.webp',
          petCount: 83,
          expiresAt: null,
          location,
        },
      },
    }),
  );

  let releaseMapSnapshot = () => {};
  const mapSnapshotGate = new Promise<void>((resolve) => {
    releaseMapSnapshot = resolve;
  });
  await page.route('**/api/pets/map**', async (route) => {
    await mapSnapshotGate;
    await route.fulfill({
      json: {
        locations: [{...location, petCount: 1, totalAffection: 83}],
        truncated: false,
      },
    });
  });
  await page.route('**/api/click', (route) =>
    route.fulfill({
      json: {
        success: true,
        globalClicks: 1,
        petClicks: 84,
        mapSequence: 1,
      },
    }),
  );

  await page.goto('/');
  await openMap(page);
  const clickResponse = page.waitForResponse('**/api/click');
  await page.getByRole('button', {name: 'Pet Mochi'}).click();
  await clickResponse;
  await expect(
    page.getByText('Global affection: 1', {exact: true}),
  ).toBeAttached();
  releaseMapSnapshot();

  await expect(
    page.locator('[data-map-marker-value="test-city"]'),
  ).toHaveText('84');
});

test('map watermark prevents an included live click from being counted twice', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.clear();
  });
  await page.unroute('**/api/pets/random**');
  await page.unroute('**/api/pets/map');
  const location = {
    id: 'test-city',
    label: 'Test City, Test Region, Test Country',
    city: 'Test City',
    region: 'Test Region',
    countryCode: 'TC',
    lat: 12.5,
    lng: -45.5,
  };
  await page.route('**/api/pets/random**', (route) =>
    route.fulfill({
      json: {
        pet: {
          id: '11111111-1111-4111-8111-111111111111',
          nickname: 'Mochi',
          bio: '',
          imageUrl: '/avatars/avatar-cat.webp',
          petCount: 83,
          expiresAt: null,
          location,
        },
      },
    }),
  );

  let releaseMapSnapshot = () => {};
  const mapSnapshotGate = new Promise<void>((resolve) => {
    releaseMapSnapshot = resolve;
  });
  await page.route('**/api/pets/map**', async (route) => {
    await mapSnapshotGate;
    await route.fulfill({
      json: {
        locations: [{...location, petCount: 1, totalAffection: 84}],
        truncated: false,
        mapWatermark: 1,
      },
    });
  });
  await page.route('**/api/click', (route) =>
    route.fulfill({
      json: {
        success: true,
        globalClicks: 1,
        petClicks: 84,
        mapSequence: 1,
      },
    }),
  );

  await page.goto('/');
  await openMap(page);
  const clickResponse = page.waitForResponse('**/api/click');
  await page.getByRole('button', {name: 'Pet Mochi'}).click();
  await clickResponse;
  releaseMapSnapshot();

  await expect(
    page.locator('[data-map-marker-value="test-city"]'),
  ).toHaveText('84');
});

test('socket echo commits a local city click when the HTTP response is lost', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.clear();
  });
  await page.unroute('**/api/pets/random**');
  await page.unroute('**/api/pets/map');
  const location = {
    id: 'test-city',
    label: 'Test City, Test Region, Test Country',
    city: 'Test City',
    region: 'Test Region',
    countryCode: 'TC',
    lat: 12.5,
    lng: -45.5,
  };
  await page.route('**/api/pets/random**', (route) =>
    route.fulfill({
      json: {
        pet: {
          id: '11111111-1111-4111-8111-111111111111',
          nickname: 'Mochi',
          bio: '',
          imageUrl: '/avatars/avatar-cat.webp',
          petCount: 83,
          expiresAt: null,
          location,
        },
      },
    }),
  );
  await page.route('**/api/pets/map**', (route) =>
    route.fulfill({
      json: {
        locations: [{...location, petCount: 1, totalAffection: 83}],
        truncated: false,
      },
    }),
  );

  let socket: WebSocketRoute;
  await page.routeWebSocket(/\/api\/stream/, (route) => {
    socket = route;
    route.send(JSON.stringify({type: 'init', globalClicks: 0, presence: 1}));
  });
  await page.route('**/api/click', async (route) => {
    const request = route.request().postDataJSON() as {
      eventId: string;
      lat: number;
      lng: number;
    };
    socket!.send(
      JSON.stringify({
        type: 'clicks',
        globalClicks: 1,
        presence: 1,
        clicks: [
          {
            eventId: request.eventId,
            lat: location.lat,
            lng: location.lng,
            locationId: location.id,
            mapSequence: 1,
          },
        ],
      }),
    );
    await route.abort('connectionreset');
  });

  await page.goto('/');
  await openMap(page);
  await expect(
    page.locator('[data-map-marker-value="test-city"]'),
  ).toHaveText('83');

  await page.getByRole('button', {name: 'Pet Mochi'}).click();
  await expect(
    page.locator('[data-map-marker-value="test-city"]'),
  ).toHaveText('84');
});

test('map failure is not presented as an empty community, and reconnecting is explicit', async ({
  page,
}) => {
  let socket: WebSocketRoute;
  await page.routeWebSocket(/\/api\/stream/, (route) => {
    socket = route;
    route.send(JSON.stringify({type: 'init', globalClicks: 10, presence: 1}));
  });
  await page.route('**/api/pets/map', (route) =>
    route.fulfill({status: 503, json: {error: 'Unavailable'}}),
  );
  await page.goto('/');
  await openMap(page);
  await expect(
    page.getByText(/City totals could not be refreshed/),
  ).toBeVisible();
  await expect(page.getByText('No pets have shared a city yet.')).toHaveCount(
    0,
  );
  socket!.close({code: 1012});
  await expect(page.getByText('Live activity reconnecting…')).toBeVisible();
});

test('earned return rewards remain earned and locked cards explain both paths', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'pet-clicker-game-progress',
      JSON.stringify({version: 1, level: 1, affection: 0}),
    );
    localStorage.setItem(
      'pet-clicker-fact-card-collection',
      JSON.stringify({
        version: 1,
        unlockedIds: ['rabbit-gentle-hands'],
        announcedIds: ['rabbit-gentle-hands'],
      }),
    );
  });
  await page.goto('/');
  await expect(page.getByText('Next knowledge card at Level 2.')).toBeVisible();
  await expect(
    page.getByText(/A return reward unlocks at 14 visit-streak days/),
  ).toBeVisible();
  await page.getByRole('button', {name: '1/24 fact cards'}).click();
  await expect(
    page.getByRole('img', {
      name: /Undiscovered card.*Reach Level 45 or 14 visit-streak days/,
    }),
  ).toBeVisible();
  // An earned card states when it was earned, not a requirement still to meet.
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Unlocked at Level 40')).toBeVisible();
  await expect(
    dialog.getByText('Reach Level 40 or 7 visit-streak days'),
  ).toHaveCount(0);
});

test('milestone sharing uses a confirmed total and preserves its text on copy fallback', async ({
  page,
}) => {
  let socket: WebSocketRoute;
  const metrics: string[] = [];
  await page.route('**/api/metrics', async (route) => {
    metrics.push(route.request().postDataJSON().event);
    await route.fulfill({status: 204});
  });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', {value: undefined});
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text: string) => {
          sessionStorage.setItem('copied', text);
        },
      },
    });
  });
  await page.routeWebSocket(/\/api\/stream/, (route) => {
    socket = route;
    route.send(JSON.stringify({type: 'init', globalClicks: 999, presence: 1}));
  });
  await page.goto('/?milestone=1000000');
  await expect(
    page.getByRole('button', {name: 'Share this milestone'}),
  ).toHaveCount(0);
  socket!.send(
    JSON.stringify({type: 'clicks', globalClicks: 1000, clicks: []}),
  );
  await expect(
    page
      .getByText('Together, players have reached 1,000 shared interactions.', {
        exact: true,
      })
      .first(),
  ).toBeVisible();
  await page.getByRole('button', {name: 'Share this milestone'}).click();
  await expect
    .poll(() => page.evaluate(() => sessionStorage.getItem('copied')))
    .toContain('1,000 shared pet interactions');
  await expect
    .poll(
      () =>
        metrics.filter((event) => event === 'global_milestone_share_completed')
          .length,
    )
    .toBe(1);
  await page.getByRole('button', {name: 'Dismiss global milestone'}).click();
  await expect(
    page.getByRole('button', {name: 'Share this milestone'}),
  ).toHaveCount(0);
  // Dismissal survives a reload, and the milestone is counted as viewed once.
  await page.reload();
  // Re-sent until the reloaded page's live socket (not a stale one) has it.
  await expect(async () => {
    socket!.send(
      JSON.stringify({type: 'clicks', globalClicks: 1001, clicks: []}),
    );
    await expect(page.getByText(/: 1,001$/)).toBeAttached({timeout: 500});
  }).toPass();
  await expect(
    page.getByRole('button', {name: 'Share this milestone'}),
  ).toHaveCount(0);
  expect(
    metrics.filter((event) => event === 'global_milestone_viewed').length,
  ).toBe(1);
  // The next milestone is new, so it shows again.
  await expect(async () => {
    socket!.send(
      JSON.stringify({type: 'clicks', globalClicks: 10_000, clicks: []}),
    );
    await expect(
      page.getByRole('button', {name: 'Share this milestone'}),
    ).toBeVisible({timeout: 500});
  }).toPass();
});

test('a failed milestone copy offers the message, labelled as a message', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', {value: undefined});
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async () => {
          throw new DOMException('Denied', 'NotAllowedError');
        },
      },
    });
  });
  await page.routeWebSocket(/\/api\/stream/, (route) =>
    route.send(JSON.stringify({type: 'init', globalClicks: 1_000, presence: 1})),
  );
  await page.goto('/');
  await page.getByRole('button', {name: 'Share this milestone'}).click();
  const dialog = page.getByRole('dialog', {name: 'Copy share message'});
  await expect(dialog.getByRole('textbox', {name: 'Share message'})).toHaveValue(
    /1,000 shared pet interactions.*http/,
  );
});

test('reduced motion still shows a visible map pulse', async ({page}) => {
  await page.emulateMedia({reducedMotion: 'reduce'});
  let socket: WebSocketRoute;
  await page.routeWebSocket(/\/api\/stream/, (route) => {
    socket = route;
    route.send(JSON.stringify({type: 'init', globalClicks: 10, presence: 1}));
  });
  await page.goto('/');
  await openMap(page);
  await expect(
    page.getByText(
      'Markers show public city-level locations, never exact addresses.',
    ),
  ).toBeVisible();
  socket!.send(
    JSON.stringify({
      type: 'clicks',
      globalClicks: 11,
      clicks: [{eventId: 'remote-1', lat: 35.7, lng: 139.7}],
    }),
  );
  const pulse = page.locator('.map-click-pulse.fill-amber-300');
  await expect(pulse).toBeAttached();
  expect(
    await pulse.evaluate((el) => Number(getComputedStyle(el).opacity)),
  ).toBeGreaterThan(0);
});

test('permission denial explains recovery and skipping ignores a late location callback', async ({
  page,
}) => {
  await page.addInitScript(() => {
    let attempts = 0;
    Object.defineProperty(navigator, 'geolocation', {
      value: {
        getCurrentPosition(
          success: PositionCallback,
          failure: PositionErrorCallback,
        ) {
          attempts += 1;
          if (attempts === 1) failure({code: 1} as GeolocationPositionError);
          else
            (window as unknown as {finishLocation: () => void}).finishLocation =
              () =>
                success({
                  coords: {latitude: 35.7, longitude: 139.7, accuracy: 50},
                } as GeolocationPosition);
        },
      },
    });
  });
  let resolutions = 0;
  await page.route('**/api/locations/resolve', (route) => {
    resolutions += 1;
    return route.fulfill({status: 503});
  });
  const dialog = await openUploadDetails(page);
  await dialog.getByRole('button', {name: 'Add approximate location'}).click();
  await expect(
    dialog.getByRole('button', {name: 'Use approximate location'}),
  ).toBeVisible();
  expect(resolutions).toBe(0);
  await dialog.getByRole('button', {name: 'Use approximate location'}).click();
  await expect(
    dialog.getByText(/Location permission was denied/),
  ).toBeVisible();
  await dialog.getByRole('button', {name: 'Use approximate location'}).click();
  await expect(
    dialog.getByRole('button', {name: 'Finding nearby city…'}),
  ).toBeDisabled();
  await dialog
    .getByRole('button', {name: 'Continue without a location'})
    .click();
  await page.evaluate(() =>
    (window as unknown as {finishLocation: () => void}).finishLocation(),
  );
  await expect(
    dialog.getByRole('button', {name: 'Add approximate location'}),
  ).toBeVisible();
  expect(resolutions).toBe(0);
});

test('blocked storage still records a milestone view once per page', async ({
  page,
}) => {
  let socket: WebSocketRoute;
  const metrics: string[] = [];
  await page.route('**/api/metrics', async (route) => {
    metrics.push(route.request().postDataJSON().event);
    await route.fulfill({status: 204});
  });
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('Blocked', 'SecurityError');
    };
  });
  await page.routeWebSocket(/\/api\/stream/, (route) => {
    socket = route;
    route.send(JSON.stringify({type: 'init', globalClicks: 1_000, presence: 1}));
  });
  await page.goto('/');
  await expect(
    page.getByRole('button', {name: 'Share this milestone'}),
  ).toBeVisible();
  for (const globalClicks of [1_001, 1_002, 1_003]) {
    socket!.send(JSON.stringify({type: 'clicks', globalClicks, clicks: []}));
    await expect(page.getByText(`: 1,00${globalClicks % 10}`)).toBeAttached();
  }
  expect(
    metrics.filter((event) => event === 'global_milestone_viewed').length,
  ).toBe(1);
});
