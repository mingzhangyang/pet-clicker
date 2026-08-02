import {describe, expect, it} from 'vitest';
import {
  UPLOADABLE_IMAGE_TYPES,
  croppedPetFileName,
  imageFileExtension,
  readExifOrientation,
} from '../src/lib/pet-image-format';
import {transformImage} from '../worker/community/images';

function exifApp1(orientation: number, little: boolean): Uint8Array {
  const tiff = new Uint8Array(26);
  const view = new DataView(tiff.buffer);
  view.setUint16(0, little ? 0x4949 : 0x4d4d);
  view.setUint16(2, 0x2a, little);
  view.setUint32(4, 8, little);
  view.setUint16(8, 1, little); // one directory entry
  view.setUint16(10, 0x0112, little); // orientation tag
  view.setUint16(12, 3, little); // SHORT
  view.setUint32(14, 1, little); // count
  view.setUint16(18, orientation, little);
  view.setUint32(22, 0, little); // no next directory

  const payload = new Uint8Array(6 + tiff.length);
  payload.set([0x45, 0x78, 0x69, 0x66, 0, 0]); // 'Exif\0\0'
  payload.set(tiff, 6);

  const segment = new Uint8Array(4 + payload.length);
  segment.set([0xff, 0xe1]);
  new DataView(segment.buffer).setUint16(2, payload.length + 2);
  segment.set(payload, 4);
  return segment;
}

function jpeg(...segments: Uint8Array[]): ArrayBuffer {
  const body = segments.reduce((total, part) => total + part.length, 0);
  const bytes = new Uint8Array(4 + body);
  bytes.set([0xff, 0xd8]);
  let offset = 2;
  for (const segment of segments) {
    bytes.set(segment, offset);
    offset += segment.length;
  }
  bytes.set([0xff, 0xd9], offset);
  return bytes.buffer;
}

// APP0 marker, length 8 (covering itself plus 'JFIF\0' and a version byte).
const JFIF_SEGMENT = new Uint8Array([
  0xff, 0xe0, 0x00, 0x08, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
]);

describe('pet image format helpers', () => {
  it('names the cropped file after the format that was actually produced', () => {
    expect(imageFileExtension('image/webp')).toBe('webp');
    expect(imageFileExtension('image/jpeg')).toBe('jpg');
    expect(imageFileExtension('image/png')).toBe('png');
    expect(imageFileExtension('image/gif')).toBe('img');
    expect(imageFileExtension('image/avif')).toBe('img');
    expect(croppedPetFileName('image/png')).toBe('pet-cropped.png');
  });

  it('accepts exactly the formats the worker accepts', () => {
    expect([...UPLOADABLE_IMAGE_TYPES].sort()).toEqual([
      'image/jpeg',
      'image/png',
      'image/webp',
    ]);
  });

  it('rejects GIF before invoking the image service', async () => {
    const gif = new File([new Uint8Array([0x47, 0x49, 0x46])], 'pet.gif', {
      type: 'image/gif',
    });
    await expect(transformImage(gif, {} as Env)).rejects.toThrow('invalid_image');
  });

  it('reads the orientation tag in both byte orders', () => {
    expect(readExifOrientation(jpeg(exifApp1(6, true)))).toBe(6);
    expect(readExifOrientation(jpeg(exifApp1(8, false)))).toBe(8);
    expect(readExifOrientation(jpeg(exifApp1(1, true)))).toBe(1);
  });

  it('finds the tag behind an earlier segment', () => {
    expect(
      readExifOrientation(jpeg(JFIF_SEGMENT, exifApp1(3, true))),
    ).toBe(3);
  });

  it('falls back to upright for anything it cannot trust', () => {
    // No EXIF at all.
    expect(readExifOrientation(jpeg(JFIF_SEGMENT))).toBe(1);
    // Out-of-range tag value.
    expect(readExifOrientation(jpeg(exifApp1(9, true)))).toBe(1);
    expect(readExifOrientation(jpeg(exifApp1(0, true)))).toBe(1);
    // Not a JPEG.
    expect(
      readExifOrientation(
        new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]).buffer,
      ),
    ).toBe(1);
    // Empty and truncated inputs.
    expect(readExifOrientation(new Uint8Array([]).buffer)).toBe(1);
    expect(readExifOrientation(new Uint8Array([0xff, 0xd8]).buffer)).toBe(1);
  });

  it('ignores an EXIF segment that is cut short', () => {
    const full = new Uint8Array(jpeg(exifApp1(6, true)));
    // Keep the segment header, drop most of its declared payload.
    expect(readExifOrientation(full.slice(0, 12).buffer)).toBe(1);
  });

  it('ignores a segment that claims a nonsense length', () => {
    const broken = exifApp1(6, true);
    new DataView(broken.buffer).setUint16(2, 0);
    expect(readExifOrientation(jpeg(broken))).toBe(1);
  });
});
