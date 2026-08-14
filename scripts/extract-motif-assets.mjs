import path from 'node:path';
import {fileURLToPath} from 'node:url';
import sharp from 'sharp';

/**
 * One-off extraction of a handful of self-contained badge/decoration motifs
 * out of the user-supplied concept sheet `assets/pets.png` (a single flat
 * 1536x1024 PNG with no layers or transparency). This is NOT a general
 * image pipeline — the crop boxes below were measured by hand against this
 * one source file and will not make sense for any other input.
 *
 * Only motifs that (a) are visually self-contained and (b) map onto a real
 * feature (fact-card tier-2 completion badge, streak milestone decoration)
 * are extracted. Everything else in the concept sheet (illustrated pet
 * characters, environments, currency/shop UI) is intentionally left alone
 * -- see the plan notes in CHANGELOG-adjacent docs for why.
 *
 * Usage: `node scripts/extract-motif-assets.mjs`
 * Output: `public/motifs/*.webp`, each cropped tight and keyed transparent
 * against the sheet's cream page background so it composites cleanly onto
 * both light- and dark-theme card surfaces.
 */

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const rootDirectory = path.resolve(scriptDirectory, '..');
const sourcePath = path.join(rootDirectory, 'assets', 'pets.png');
const outputDirectory = path.join(rootDirectory, 'public', 'motifs');

/** Sampled from a blank patch of the sheet's page background. */
const BACKGROUND_COLOR = [251, 245, 233];

/**
 * Below this color-distance from the background, a pixel is fully
 * transparent; above it, fully opaque; linear ramp in between so cutout
 * edges keep some antialiasing instead of going jagged.
 */
const KEY_LOW = 18;
const KEY_HIGH = 55;

/** Hand-measured crop boxes against the 1536x1024 source. */
const MOTIFS = {
  'badge-paw': {left: 0, top: 915, width: 112, height: 108},
  'badge-jar': {left: 116, top: 915, width: 112, height: 108},
  'badge-plant': {left: 232, top: 915, width: 112, height: 108},
  'badge-camera': {left: 348, top: 915, width: 112, height: 108},
  'badge-globe': {left: 440, top: 898, width: 140, height: 122},
  'decor-bunting': {left: 1047, top: 915, width: 130, height: 81},
  'decor-butterfly': {left: 1180, top: 923, width: 59, height: 71},
  'decor-flowerpot': {left: 1252, top: 927, width: 89, height: 69},
  'decor-sprout': {left: 1357, top: 928, width: 66, height: 68},
};

function colorKeyToAlpha(data, info) {
  const {width, height, channels} = info;
  const out = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const srcIdx = i * channels;
    const r = data[srcIdx];
    const g = data[srcIdx + 1];
    const b = data[srcIdx + 2];
    const distance =
      Math.abs(r - BACKGROUND_COLOR[0]) +
      Math.abs(g - BACKGROUND_COLOR[1]) +
      Math.abs(b - BACKGROUND_COLOR[2]);
    const alpha = Math.max(
      0,
      Math.min(255, Math.round(((distance - KEY_LOW) / (KEY_HIGH - KEY_LOW)) * 255)),
    );
    const dstIdx = i * 4;
    out[dstIdx] = r;
    out[dstIdx + 1] = g;
    out[dstIdx + 2] = b;
    out[dstIdx + 3] = alpha;
  }
  return out;
}

async function extractMotif(name, box) {
  const {data, info} = await sharp(sourcePath)
    .extract(box)
    .ensureAlpha()
    .raw()
    .toBuffer({resolveWithObject: true});

  const keyed = colorKeyToAlpha(data, info);

  await sharp(keyed, {raw: {width: info.width, height: info.height, channels: 4}})
    .webp({quality: 92})
    .toFile(path.join(outputDirectory, `${name}.webp`));

  console.log(`  ${name}.webp (${info.width}x${info.height})`);
}

console.log(`Extracting motifs from ${path.relative(rootDirectory, sourcePath)}...`);
for (const [name, box] of Object.entries(MOTIFS)) {
  await extractMotif(name, box);
}
console.log(
  `Done. Check each file in public/motifs/ against both a light and a dark\n` +
    `card background before using it -- the color key is tuned by eye and can\n` +
    `leave a faint cream halo if KEY_LOW/KEY_HIGH need adjusting.`,
);
