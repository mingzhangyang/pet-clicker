export interface CropPosition {
  xPercent: number;
  yPercent: number;
}

export interface SquareCropRect {
  x: number;
  y: number;
  size: number;
}

export interface CropAxisRanges {
  horizontal: boolean;
  vertical: boolean;
}

export type CanvasTransform = [
  number,
  number,
  number,
  number,
  number,
  number,
];

export interface NormalizedDrawPlan {
  width: number;
  height: number;
  transform: CanvasTransform;
}

export const CENTERED_CROP: CropPosition = {
  xPercent: 50,
  yPercent: 50,
};

export const MIN_CROP_ZOOM = 1;
export const MAX_CROP_ZOOM = 3;
export const MAX_OUTPUT_SIZE = 1024;
// Beyond this short side no source pixel can reach the output at any zoom, so
// decoded photos are downscaled to it before they are held for the session.
export const MAX_SOURCE_SHORT_SIDE = MAX_OUTPUT_SIZE * MAX_CROP_ZOOM;
// Secondary cap so an extreme panorama cannot pin hundreds of megabytes; it
// only bites on aspect ratios wider than about 2.5:1.
export const MAX_SOURCE_PIXELS = 24_000_000;

function clampPercent(value: number): number {
  return Math.min(100, Math.max(0, value));
}

export function clampCropZoom(zoom: number): number {
  return Math.min(MAX_CROP_ZOOM, Math.max(MIN_CROP_ZOOM, zoom));
}

export function zoomFromPinch(
  startZoom: number,
  startDistance: number,
  currentDistance: number,
): number {
  if (startDistance <= 0 || currentDistance <= 0) {
    return clampCropZoom(startZoom);
  }
  return clampCropZoom(startZoom * (currentDistance / startDistance));
}

export function squareCropRect(
  width: number,
  height: number,
  position: CropPosition,
  zoom: number,
): SquareCropRect {
  const size = Math.min(width, height) / clampCropZoom(zoom);
  return {
    x: (width - size) * (clampPercent(position.xPercent) / 100),
    y: (height - size) * (clampPercent(position.yPercent) / 100),
    size,
  };
}

export function cropAxisRanges(
  width: number,
  height: number,
  zoom: number,
): CropAxisRanges {
  const size = Math.min(width, height) / clampCropZoom(zoom);
  return {
    horizontal: width > size,
    vertical: height > size,
  };
}

export function moveCropByPixels(
  position: CropPosition,
  width: number,
  height: number,
  zoom: number,
  viewportSize: number,
  movementX: number,
  movementY: number,
): CropPosition {
  const cropSize = Math.min(width, height) / clampCropZoom(zoom);
  const scale = viewportSize / cropSize;
  const horizontalOverflow = Math.max(0, width * scale - viewportSize);
  const verticalOverflow = Math.max(0, height * scale - viewportSize);

  return {
    xPercent:
      horizontalOverflow > 0
        ? clampPercent(
            position.xPercent - (movementX / horizontalOverflow) * 100,
          )
        : position.xPercent,
    yPercent:
      verticalOverflow > 0
        ? clampPercent(
            position.yPercent - (movementY / verticalOverflow) * 100,
          )
        : position.yPercent,
  };
}

function normalizeQuarterTurns(quarterTurns: number): number {
  return ((Math.trunc(quarterTurns) % 4) + 4) % 4;
}

/**
 * Turns the crop framing with the photo, so a face the user centred stays
 * centred after a rotation. A quarter turn clockwise maps a source point
 * `(x, y)` to `(height - y, x)`; the crop size is unchanged and the slack on
 * one axis becomes the slack on the other, which reduces to this swap.
 */
export function rotateCropPosition(
  position: CropPosition,
  quarterTurns: number,
): CropPosition {
  let current = position;
  for (let turn = 0; turn < normalizeQuarterTurns(quarterTurns); turn += 1) {
    current = {
      xPercent: 100 - clampPercent(current.yPercent),
      yPercent: clampPercent(current.xPercent),
    };
  }
  return current;
}

export function orientedSize(
  width: number,
  height: number,
  orientation: number,
): {width: number; height: number} {
  return orientation >= 5 && orientation <= 8
    ? {width: height, height: width}
    : {width, height};
}

function orientationTransform(
  width: number,
  height: number,
  orientation: number,
): CanvasTransform {
  switch (orientation) {
    case 2:
      return [-1, 0, 0, 1, width, 0];
    case 3:
      return [-1, 0, 0, -1, width, height];
    case 4:
      return [1, 0, 0, -1, 0, height];
    case 5:
      return [0, 1, 1, 0, 0, 0];
    case 6:
      return [0, 1, -1, 0, height, 0];
    case 7:
      return [0, -1, -1, 0, height, width];
    case 8:
      return [0, -1, 1, 0, 0, width];
    default:
      return [1, 0, 0, 1, 0, 0];
  }
}

/**
 * Canvas size and setTransform tuple that turn a raw decoded image into an
 * upright source bounded by `maxShortSide`.
 */
export function normalizedDrawPlan(
  rawWidth: number,
  rawHeight: number,
  orientation: number,
  maxShortSide: number,
): NormalizedDrawPlan {
  const oriented = orientedSize(rawWidth, rawHeight, orientation);
  const shortSide = Math.min(oriented.width, oriented.height);
  const pixels = oriented.width * oriented.height;
  const ratio = Math.min(
    1,
    shortSide > 0 ? maxShortSide / shortSide : 1,
    pixels > 0 ? Math.sqrt(MAX_SOURCE_PIXELS / pixels) : 1,
  );
  const width = Math.max(1, Math.round(oriented.width * ratio));
  const height = Math.max(1, Math.round(oriented.height * ratio));
  const scaleX = width / oriented.width;
  const scaleY = height / oriented.height;
  const [a, b, c, d, e, f] = orientationTransform(
    rawWidth,
    rawHeight,
    orientation,
  );

  return {
    width,
    height,
    transform: [
      a * scaleX,
      b * scaleY,
      c * scaleX,
      d * scaleY,
      e * scaleX,
      f * scaleY,
    ],
  };
}

// A quarter turn is one of the EXIF orientations the draw plan already knows:
// 6 is 90 degrees clockwise, 3 is 180, 8 is 90 counter-clockwise.
const QUARTER_TURN_ORIENTATIONS = [1, 6, 3, 8];

/**
 * Canvas size and setTransform tuple that turn an already normalized image by
 * `quarterTurns` quarter turns clockwise. The source is by definition within
 * both caps already, so the plan's downscale ratio comes out at exactly 1 and
 * repeated turns never soften the photo.
 */
export function quarterTurnDrawPlan(
  width: number,
  height: number,
  quarterTurns: number,
): NormalizedDrawPlan {
  return normalizedDrawPlan(
    width,
    height,
    QUARTER_TURN_ORIENTATIONS[normalizeQuarterTurns(quarterTurns)],
    MAX_SOURCE_SHORT_SIDE,
  );
}
