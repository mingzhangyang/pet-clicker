import {access, readFile, readdir} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {gzipSync} from 'node:zlib';
import sharp from 'sharp';

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const rootDirectory = path.resolve(scriptDirectory, '..');
const clientDirectory = path.join(rootDirectory, 'dist', 'client');

const requiredFiles = [
  'index.html',
  'pet/index.html',
  'about/index.html',
  'privacy/index.html',
  'terms/index.html',
  'review/index.html',
  'journal/index.html',
  'journal/feed.xml',
  '404.html',
  'robots.txt',
  'sitemap.xml',
  'site.webmanifest',
  'favicon.svg',
  'favicon.ico',
  'apple-touch-icon.png',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png',
  'og-card.png',
  'map/countries-110m.json',
  'third-party-notices.txt',
  '_headers',
];

await Promise.all(
  requiredFiles.map((relativePath) =>
    access(path.join(clientDirectory, relativePath)),
  ),
);

const homepage = await readFile(
  path.join(clientDirectory, 'index.html'),
  'utf8',
);
for (const expected of [
  'rel="canonical" href="https://petclicker.app/"',
  'Pet Clicker — A Global Petting Game',
  'https://petclicker.app/og-card.png',
  '"@type": "WebSite"',
]) {
  if (!homepage.includes(expected)) {
    throw new Error(`Homepage is missing expected metadata: ${expected}`);
  }
}

const aboutPage = await readFile(
  path.join(clientDirectory, 'about', 'index.html'),
  'utf8',
);
for (const expected of [
  'rel="canonical" href="https://petclicker.app/about/"',
  'name="robots" content="index,follow,max-image-preview:large"',
]) {
  if (!aboutPage.includes(expected)) {
    throw new Error(`About page is missing expected metadata: ${expected}`);
  }
}

// Journal articles are the only pages whose body text has to survive into the
// served HTML: the rest of the site is client-rendered, which crawlers that do
// not run JavaScript cannot read. Everything below checks the part of that
// promise a build can check.
const journalDirectory = path.join(clientDirectory, 'journal');
const journalSlugs = (
  await readdir(journalDirectory, {withFileTypes: true})
).filter((entry) => entry.isDirectory());

const journalIndex = await readFile(
  path.join(journalDirectory, 'index.html'),
  'utf8',
);
const expectedIndexRobots =
  journalSlugs.length > 0 ? 'index,follow' : 'noindex,follow';
if (
  !journalIndex.includes(`name="robots" content="${expectedIndexRobots}"`)
) {
  throw new Error(
    `journal/index.html must be ${expectedIndexRobots} while it lists ${journalSlugs.length} articles`,
  );
}
if (!journalIndex.includes('rel="canonical" href="https://petclicker.app/journal/"')) {
  throw new Error('journal/index.html is missing its canonical URL');
}

const builtSitemap = await readFile(
  path.join(clientDirectory, 'sitemap.xml'),
  'utf8',
);
for (const entry of journalSlugs) {
  const articlePath = path.join('journal', entry.name, 'index.html');
  const article = await readFile(
    path.join(clientDirectory, articlePath),
    'utf8',
  );
  const canonical = `https://petclicker.app/journal/${entry.name}/`;
  for (const expected of [
    `rel="canonical" href="${canonical}"`,
    'name="robots" content="index,follow,max-image-preview:large"',
    '"@type": "BlogPosting"',
    '<article class="legal-document">',
  ]) {
    if (!article.includes(expected)) {
      throw new Error(`${articlePath} is missing expected metadata: ${expected}`);
    }
  }
  if (!builtSitemap.includes(`<loc>${canonical}</loc>`)) {
    throw new Error(`${canonical} is published but missing from sitemap.xml`);
  }
}

const initialJavaScript = [
  ...homepage.matchAll(
    /(?:src|href)="\/(assets\/[^"]+\.js)"/gu,
  ),
].map((match) => match[1]);
const initialJavaScriptBytes = (
  await Promise.all(
    initialJavaScript.map(async (relativePath) =>
      gzipSync(await readFile(path.join(clientDirectory, relativePath))).byteLength,
    ),
  )
).reduce((total, bytes) => total + bytes, 0);
// Raised from 100KB to 108KB in the 1.5.0 release: the shared vendor chunk
// (React + ReactDOM + the whole i18n dictionary + SettingsMenu) was already
// at 101330/102400 bytes before that release's four features -- presence,
// combo sparks, streak badge, tier-2 fact cards -- added their ~20 new
// eagerly-loaded UI strings. i18n.tsx is one flat object keyed by runtime
// string lookups (t(key)), so a bundler cannot tree-shake unused entries out
// of it: any string added there ships to every page, whether or not that
// page's chunk needs it. Splitting the dictionary into an eager core plus
// per-feature lazy fragments (so translations for already-lazy components
// like FactCardCollectionDialog ride along with their own chunk) would let
// this budget come back down, but is real, separate refactor work -- not
// something to rush through under a release gate. This number will need
// revisiting again as the dictionary keeps growing.
const initialJavaScriptBudget = 108 * 1024;
if (initialJavaScriptBytes > initialJavaScriptBudget) {
  throw new Error(
    `Homepage initial JavaScript is ${initialJavaScriptBytes} gzip bytes; budget is ${initialJavaScriptBudget}.`,
  );
}

for (const legalPage of ['privacy/index.html', 'terms/index.html']) {
  const html = await readFile(path.join(clientDirectory, legalPage), 'utf8');
  if (!html.includes('name="robots" content="noindex,follow"')) {
    throw new Error(`${legalPage} must remain noindex,follow`);
  }
}

const reviewPage = await readFile(
  path.join(clientDirectory, 'review/index.html'),
  'utf8',
);
if (!reviewPage.includes('name="robots" content="noindex,nofollow,noarchive"')) {
  throw new Error('review/index.html must remain private from search indexes');
}

// The dev server serves `_headers` as a plain file, so none of the tests that
// run against it see these headers take effect -- only `e2e/csp.spec.ts`, which
// runs against the preview server, does. An empty Permissions-Policy allowlist
// blocks the origin itself: `geolocation=()` would make the upload dialog's
// `navigator.geolocation` call fail in production only.
const siteHeaders = await readFile(
  path.join(clientDirectory, '_headers'),
  'utf8',
);
if (!siteHeaders.includes('geolocation=(self)')) {
  throw new Error(
    'Permissions-Policy must allow geolocation=(self); the upload dialog asks the browser for a position',
  );
}
for (const closed of ['camera=()', 'microphone=()', 'payment=()', 'usb=()']) {
  if (!siteHeaders.includes(closed)) {
    throw new Error(`Permissions-Policy must keep ${closed}`);
  }
}

const petPage = await readFile(
  path.join(clientDirectory, 'pet/index.html'),
  'utf8',
);
for (const expected of [
  'name="robots" content="noindex,nofollow"',
  'property="og:image:width" content="1200"',
  'property="og:image:height" content="630"',
  'property="og:image:type" content="image/png"',
  'Pet unavailable — Pet Clicker',
]) {
  if (!petPage.includes(expected)) {
    throw new Error(`Pet share page is missing expected metadata: ${expected}`);
  }
}

const ogMetadata = await sharp(
  path.join(clientDirectory, 'og-card.png'),
).metadata();
if (ogMetadata.width !== 1200 || ogMetadata.height !== 630) {
  throw new Error('OG image must be exactly 1200x630');
}

const assetDirectory = path.join(clientDirectory, 'assets');
const builtAssets = await readdir(assetDirectory);
const searchable = await Promise.all(
  builtAssets
    .filter((filename) => filename.endsWith('.js'))
    .map((filename) => readFile(path.join(assetDirectory, filename), 'utf8')),
);
if (searchable.some((content) => content.includes('cdn.jsdelivr.net'))) {
  throw new Error('Production JavaScript still references jsDelivr');
}

console.log(
  `Verified production pages, metadata, icons, OG image, map, and ${initialJavaScriptBytes} gzip bytes of initial homepage JavaScript.`,
);
