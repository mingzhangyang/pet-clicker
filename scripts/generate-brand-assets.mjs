import {readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import sharp from 'sharp';

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const rootDirectory = path.resolve(scriptDirectory, '..');
const publicDirectory = path.join(rootDirectory, 'public');
const sourceMark = path.join(
  publicDirectory,
  'brand',
  'pet-clicker-mark.svg',
);
const sourceOg = path.join(
  rootDirectory,
  'assets',
  'brand',
  'og-background.png',
);

const markSvg = await readFile(sourceMark);

async function renderIcon(
  filename,
  size,
  {background = '#020617', inset = 0.12} = {},
) {
  const markSize = Math.round(size * (1 - inset * 2));
  const mark = await sharp(markSvg)
    .resize(markSize, markSize, {fit: 'contain'})
    .png()
    .toBuffer();

  await sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background,
    },
  })
    .composite([
      {
        input: mark,
        left: Math.round((size - markSize) / 2),
        top: Math.round((size - markSize) / 2),
      },
    ])
    .png({compressionLevel: 9, palette: true})
    .toFile(path.join(publicDirectory, filename));
}

await Promise.all([
  renderIcon('favicon-16.png', 16, {inset: 0.02}),
  renderIcon('favicon-32.png', 32, {inset: 0.02}),
  renderIcon('favicon-48.png', 48, {inset: 0.02}),
  renderIcon('apple-touch-icon.png', 180),
  renderIcon('icon-192.png', 192),
  renderIcon('icon-512.png', 512),
  renderIcon('icon-maskable-512.png', 512, {inset: 0.2}),
]);

function createIco(images) {
  const headerSize = 6 + images.length * 16;
  let offset = headerSize;
  const header = Buffer.alloc(headerSize);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);

  images.forEach(({size, data}, index) => {
    const entry = 6 + index * 16;
    header.writeUInt8(size === 256 ? 0 : size, entry);
    header.writeUInt8(size === 256 ? 0 : size, entry + 1);
    header.writeUInt8(0, entry + 2);
    header.writeUInt8(0, entry + 3);
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(data.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += data.length;
  });

  return Buffer.concat([header, ...images.map(({data}) => data)]);
}

const icoImages = await Promise.all(
  [16, 32, 48].map(async (size) => ({
    size,
    data: await readFile(
      path.join(publicDirectory, `favicon-${size}.png`),
    ),
  })),
);
await writeFile(
  path.join(publicDirectory, 'favicon.ico'),
  createIco(icoImages),
);

const ogOverlay = Buffer.from(`
  <svg width="1200" height="630" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="shade" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#020617" stop-opacity=".92"/>
        <stop offset=".52" stop-color="#020617" stop-opacity=".36"/>
        <stop offset="1" stop-color="#020617" stop-opacity=".04"/>
      </linearGradient>
      <linearGradient id="text" x1="96" y1="0" x2="500" y2="0">
        <stop stop-color="#fb7185"/>
        <stop offset=".48" stop-color="#ec4899"/>
        <stop offset="1" stop-color="#38bdf8"/>
      </linearGradient>
    </defs>
    <rect width="1200" height="630" fill="url(#shade)"/>
    <g transform="translate(92 82)">
      <circle cx="38" cy="38" r="38" fill="#ec4899" fill-opacity=".18"/>
      <path fill="url(#text)" d="M38 69.2 14.1 47.2C1.4 35.6 7.4 14 25 11.2c5.2-.8 9.8 1 13 4.8 3.2-3.8 7.8-5.6 13-4.8C68.6 14 74.6 35.6 61.9 47.2L38 69.2Z"/>
      <g fill="#fff" transform="translate(6 5) scale(1)">
        <ellipse cx="23" cy="28" rx="4.2" ry="5.2" transform="rotate(-24 23 28)"/>
        <ellipse cx="32" cy="24.5" rx="4.2" ry="5.2"/>
        <ellipse cx="41" cy="28" rx="4.2" ry="5.2" transform="rotate(24 41 28)"/>
        <path d="M32 31.2c-7.1 0-12.1 5.3-11.4 11 .5 4.1 4.6 5.8 8.1 3.9 2-1.1 4.6-1.1 6.6 0 3.5 1.9 7.6.2 8.1-3.9.7-5.7-4.3-11-11.4-11Z"/>
      </g>
    </g>
    <text x="94" y="255" fill="#f8fafc" font-family="Arial, Helvetica, sans-serif" font-size="80" font-weight="800" letter-spacing="-3">Pet Clicker</text>
    <text x="98" y="319" fill="#cbd5e1" font-family="Arial, Helvetica, sans-serif" font-size="30" font-weight="600">A global petting game</text>
    <rect x="96" y="368" width="330" height="2" fill="url(#text)"/>
    <text x="98" y="421" fill="#f8fafc" font-family="Arial, Helvetica, sans-serif" font-size="25" font-weight="600">Pet a cat. Join the global counter.</text>
    <text x="98" y="540" fill="#94a3b8" font-family="Arial, Helvetica, sans-serif" font-size="22">petclicker.app</text>
  </svg>
`);

await sharp(sourceOg)
  .resize(1200, 630, {fit: 'cover', position: 'centre'})
  .composite([{input: ogOverlay}])
  .png({compressionLevel: 9, palette: true, quality: 92})
  .toFile(path.join(publicDirectory, 'og-card.png'));

console.log('Generated Pet Clicker favicon, app icon, and OG assets.');
