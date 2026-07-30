// Byte and MIME helpers for pet photos. Kept free of DOM types so the
// worker-pool unit tests can import them.

/** Types the worker accepts for an upload (worker/community.ts). */
export const UPLOADABLE_IMAGE_TYPES = new Set([
  'image/gif',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

/** Encoders tried for the cropped square, best first. */
export const ENCODE_CANDIDATES = ['image/webp', 'image/jpeg'] as const;
export const ENCODE_QUALITY = 0.92;

export function imageFileExtension(type: string): string {
  switch (type) {
    case 'image/webp':
      return 'webp';
    case 'image/jpeg':
      return 'jpg';
    case 'image/png':
      return 'png';
    case 'image/gif':
      return 'gif';
    default:
      return 'img';
  }
}

export function croppedPetFileName(type: string): string {
  return `pet-cropped.${imageFileExtension(type)}`;
}

function readOrientationFromTiff(
  view: DataView,
  start: number,
  end: number,
): number {
  const limit = Math.min(end, view.byteLength);
  if (start + 8 > limit) return 1;
  const byteOrder = view.getUint16(start);
  if (byteOrder !== 0x4949 && byteOrder !== 0x4d4d) return 1;
  const little = byteOrder === 0x4949;
  if (view.getUint16(start + 2, little) !== 0x2a) return 1;

  const directory = start + view.getUint32(start + 4, little);
  if (directory < start || directory + 2 > limit) return 1;
  const entries = view.getUint16(directory, little);
  for (let index = 0; index < entries; index += 1) {
    const entry = directory + 2 + index * 12;
    if (entry + 12 > limit) return 1;
    if (view.getUint16(entry, little) === 0x0112) {
      // SHORT values sit in the first two bytes of the value field in both
      // byte orders.
      const value = view.getUint16(entry + 8, little);
      return value >= 1 && value <= 8 ? value : 1;
    }
  }
  return 1;
}

/**
 * EXIF orientation of a JPEG. Returns 1 for every other format and for
 * anything this parser cannot make sense of, so a bad header is never worse
 * than no header.
 */
export function readExifOrientation(bytes: ArrayBuffer): number {
  const view = new DataView(bytes);
  if (view.byteLength < 4 || view.getUint16(0) !== 0xffd8) return 1;

  let offset = 2;
  while (offset + 4 <= view.byteLength) {
    if (view.getUint8(offset) !== 0xff) return 1;
    const marker = view.getUint8(offset + 1);
    // Standalone markers carry no payload.
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) {
      offset += 2;
      continue;
    }
    // Start of scan: entropy-coded data follows, EXIF cannot appear after it.
    if (marker === 0xda) return 1;
    const size = view.getUint16(offset + 2);
    if (size < 2) return 1;
    if (
      marker === 0xe1 &&
      offset + 10 <= view.byteLength &&
      view.getUint32(offset + 4) === 0x45786966 &&
      view.getUint16(offset + 8) === 0
    ) {
      return readOrientationFromTiff(view, offset + 10, offset + 2 + size);
    }
    offset += 2 + size;
  }
  return 1;
}
