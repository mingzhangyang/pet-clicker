import {
  MAX_OUTPUT_SIZE,
  MAX_SOURCE_SHORT_SIDE,
  normalizedDrawPlan,
  quarterTurnDrawPlan,
  squareCropRect,
  type CanvasTransform,
  type CropPosition,
} from './pet-image-crop';
import {
  ENCODE_CANDIDATES,
  ENCODE_QUALITY,
  UPLOADABLE_IMAGE_TYPES,
  croppedPetFileName,
  readExifOrientation,
} from './pet-image-format';

export interface DecodedPetImage {
  source: CanvasImageSource;
  width: number;
  height: number;
  dispose: () => void;
}

const EXIF_SCAN_BYTES = 256 * 1024;

const IDENTITY_TRANSFORM: CanvasTransform = [1, 0, 0, 1, 0, 0];

async function readFileOrientation(file: File): Promise<number> {
  if (file.type !== 'image/jpeg') return 1;
  try {
    const head = await file.slice(0, EXIF_SCAN_BYTES).arrayBuffer();
    return readExifOrientation(head);
  } catch {
    return 1;
  }
}

/**
 * Bakes the EXIF rotation in and caps the short side, so everything downstream
 * works on an upright source small enough to keep for the dialog session.
 */
function normalizePetImage(
  source: CanvasImageSource,
  width: number,
  height: number,
  orientation: number,
  dispose: () => void,
): DecodedPetImage {
  const plan = normalizedDrawPlan(
    width,
    height,
    orientation,
    MAX_SOURCE_SHORT_SIDE,
  );
  if (orientation === 1 && plan.width === width && plan.height === height) {
    return {source, width, height, dispose};
  }

  const canvas = document.createElement('canvas');
  canvas.width = plan.width;
  canvas.height = plan.height;
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('image_decode_failed');
  }
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.setTransform(...plan.transform);
  context.drawImage(source, 0, 0, width, height);
  dispose();

  return {
    source: canvas,
    width: plan.width,
    height: plan.height,
    dispose: () => {
      canvas.width = 0;
      canvas.height = 0;
    },
  };
}

export async function decodePetImage(file: File): Promise<DecodedPetImage> {
  if (typeof createImageBitmap === 'function') {
    // 'none' is the spec default, so engines that ignore ImageBitmapOptions
    // decode the very same raw pixels; the EXIF rotation is applied by
    // normalizePetImage instead of being left to the decoder.
    const bitmap = await createImageBitmap(file, {imageOrientation: 'none'});
    try {
      return normalizePetImage(
        bitmap,
        bitmap.width,
        bitmap.height,
        await readFileOrientation(file),
        () => bitmap.close(),
      );
    } catch (error) {
      bitmap.close();
      throw error;
    }
  }

  const objectUrl = URL.createObjectURL(file);
  const image = new Image();
  image.decoding = 'async';
  // Inert where unsupported, and the default on engines that respect it.
  image.style.imageOrientation = 'from-image';
  image.src = objectUrl;
  try {
    await image.decode();
    // Engines without createImageBitmap (Safari < 15) auto-orient <img> before
    // it reaches drawImage, so the EXIF rotation is not applied a second time.
    return normalizePetImage(
      image,
      image.naturalWidth,
      image.naturalHeight,
      1,
      () => URL.revokeObjectURL(objectUrl),
    );
  } catch (error) {
    URL.revokeObjectURL(objectUrl);
    throw error;
  }
}

/**
 * Turns a staged photo by whole quarter turns clockwise. At scale 1 this is a
 * pure pixel transpose, so a user can rotate back and forth without the photo
 * softening. The input is left intact — including when this throws — so the
 * caller disposes it only once the replacement is in hand.
 */
export function rotatePetImage(
  image: DecodedPetImage,
  quarterTurns: number,
): DecodedPetImage {
  const plan = quarterTurnDrawPlan(image.width, image.height, quarterTurns);
  const unchanged = plan.transform.every(
    (value, index) => value === IDENTITY_TRANSFORM[index],
  );
  if (unchanged) {
    return image;
  }

  const canvas = document.createElement('canvas');
  canvas.width = plan.width;
  canvas.height = plan.height;
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('image_decode_failed');
  }
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.setTransform(...plan.transform);
  context.drawImage(image.source, 0, 0, image.width, image.height);

  return {
    source: canvas,
    width: plan.width,
    height: plan.height,
    dispose: () => {
      canvas.width = 0;
      canvas.height = 0;
    },
  };
}

export function drawPetCrop(
  context: CanvasRenderingContext2D,
  image: DecodedPetImage,
  position: CropPosition,
  zoom: number,
  outputSize: number,
): void {
  const crop = squareCropRect(image.width, image.height, position, zoom);
  context.clearRect(0, 0, outputSize, outputSize);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(
    image.source,
    crop.x,
    crop.y,
    crop.size,
    crop.size,
    0,
    0,
    outputSize,
    outputSize,
  );
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob(resolve, type, quality);
  });
}

async function encodeCroppedCanvas(canvas: HTMLCanvasElement): Promise<Blob> {
  let fallback: Blob | null = null;
  for (const type of ENCODE_CANDIDATES) {
    const blob = await canvasToBlob(canvas, type, ENCODE_QUALITY);
    if (!blob) continue;
    if (blob.type === type) return blob;
    // toBlob silently falls back to another format when it cannot encode the
    // requested one; the worker accepts those formats too, so keep it.
    if (!fallback && UPLOADABLE_IMAGE_TYPES.has(blob.type)) {
      fallback = blob;
    }
  }
  if (fallback) return fallback;
  throw new Error('image_encoding_failed');
}

export async function createCroppedPetFile(
  image: DecodedPetImage,
  position: CropPosition,
  zoom: number,
): Promise<File> {
  const crop = squareCropRect(image.width, image.height, position, zoom);
  const outputSize = Math.max(
    1,
    Math.floor(Math.min(MAX_OUTPUT_SIZE, crop.size)),
  );
  const canvas = document.createElement('canvas');
  canvas.width = outputSize;
  canvas.height = outputSize;
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('image_encoding_failed');
  }
  drawPetCrop(context, image, position, zoom, outputSize);
  const blob = await encodeCroppedCanvas(canvas);
  return new File([blob], croppedPetFileName(blob.type), {
    type: blob.type,
    lastModified: Date.now(),
  });
}
