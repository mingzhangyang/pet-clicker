import path from 'node:path';
import {fileURLToPath} from 'node:url';
import sharp from 'sharp';

/**
 * One-off conversion of the user-supplied placeholder-avatar illustrations
 * (`assets/{cat,dog,hedgehog,bird,rabbit}.png`) into the small, square,
 * pre-trimmed WebP files the app actually ships. These replace the bare
 * "🐱" emoji shown in the pet button when no photo has loaded yet (no owned
 * pet uploaded, and no community pet available).
 *
 * The source PNGs are already real alpha-channel cutouts (verified: alpha
 * ranges 0-255, composites cleanly on both light and dark card surfaces --
 * no color-keying needed here, unlike scripts/extract-motif-assets.mjs).
 * They just come in mismatched, oversized canvases (portrait/landscape,
 * 1-2.3MB PNGs), so this script center-pads each onto a transparent square
 * canvas (contain-fit, never cropping the character) and re-encodes at a
 * size that comfortably covers the pet button at 2x DPR.
 *
 * Usage: `node scripts/extract-avatar-assets.mjs`
 * Output: `public/avatars/avatar-*.webp`
 */

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const rootDirectory = path.resolve(scriptDirectory, '..');
const sourceDirectory = path.join(rootDirectory, 'assets');
const outputDirectory = path.join(rootDirectory, 'public', 'avatars');

/** 2x the pet button's largest CSS size (sm:h-64 w-64 = 256px). */
const CANVAS_SIZE = 512;

const AVATARS = ['cat', 'dog', 'hedgehog', 'bird', 'rabbit'];

async function extractAvatar(name) {
  const sourcePath = path.join(sourceDirectory, `${name}.png`);
  await sharp(sourcePath)
    .resize(CANVAS_SIZE, CANVAS_SIZE, {
      fit: 'contain',
      background: {r: 0, g: 0, b: 0, alpha: 0},
    })
    .webp({quality: 92})
    .toFile(path.join(outputDirectory, `avatar-${name}.webp`));
  console.log(`  avatar-${name}.webp`);
}

console.log(`Extracting placeholder avatars from ${path.relative(rootDirectory, sourceDirectory)}/...`);
for (const name of AVATARS) {
  await extractAvatar(name);
}
console.log(
  `Done. Check each file in public/avatars/ against both a light and a dark\n` +
    `pet-button background before using it.`,
);
