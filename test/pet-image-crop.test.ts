import {describe, expect, it} from 'vitest';
import {
  CENTERED_CROP,
  MAX_CROP_ZOOM,
  MIN_CROP_ZOOM,
  MAX_OUTPUT_SIZE,
  MAX_SOURCE_PIXELS,
  MAX_SOURCE_SHORT_SIDE,
  cropAxisRanges,
  moveCropByPixels,
  normalizedDrawPlan,
  orientedSize,
  quarterTurnDrawPlan,
  rotateCropPosition,
  squareCropRect,
  zoomFromPinch,
} from '../src/lib/pet-image-crop';

describe('pet image crop geometry', () => {
  it('scales and clamps pinch zoom', () => {
    expect(zoomFromPinch(1, 100, 200)).toBe(2);
    expect(zoomFromPinch(2, 100, 20)).toBe(MIN_CROP_ZOOM);
    expect(zoomFromPinch(2, 100, 300)).toBe(MAX_CROP_ZOOM);
    expect(zoomFromPinch(2, 0, 200)).toBe(2);
  });
  it('uses the centered short-side square for landscape and portrait images', () => {
    expect(squareCropRect(1600, 900, CENTERED_CROP, 1)).toEqual({
      x: 350,
      y: 0,
      size: 900,
    });
    expect(squareCropRect(900, 1600, CENTERED_CROP, 1)).toEqual({
      x: 0,
      y: 350,
      size: 900,
    });
  });

  it('maps and clamps crop positions to the available source area', () => {
    expect(
      squareCropRect(1600, 900, {xPercent: -20, yPercent: 80}, 1),
    ).toEqual({x: 0, y: 0, size: 900});
    expect(
      squareCropRect(1600, 900, {xPercent: 120, yPercent: 20}, 1),
    ).toEqual({x: 700, y: 0, size: 900});
    expect(
      squareCropRect(900, 1600, {xPercent: 20, yPercent: 100}, 1),
    ).toEqual({x: 0, y: 700, size: 900});
  });

  it('converts pointer movement into bounded image movement', () => {
    const moved = moveCropByPixels(
      CENTERED_CROP,
      1600,
      900,
      1,
      200,
      80,
      100,
    );
    expect(moved.xPercent).toBeCloseTo(0);
    expect(moved.yPercent).toBe(50);

    expect(
      moveCropByPixels(CENTERED_CROP, 900, 1600, 1, 200, 0, -100),
    ).toEqual({xPercent: 50, yPercent: 100});
  });

  it('preserves framing on axes that cannot move', () => {
    const framed = {xPercent: 30, yPercent: 15};
    // Square source at zoom 1: neither axis has room, so nothing changes.
    expect(moveCropByPixels(framed, 900, 900, 1, 200, 40, 40)).toEqual(framed);
    // Landscape source: the pinned vertical framing survives a horizontal pan.
    expect(
      moveCropByPixels(framed, 1600, 900, 1, 200, 40, 40).yPercent,
    ).toBe(15);
  });

  it('keeps framing across a zoom-out and zoom-back-in round trip', () => {
    const framed = {xPercent: 30, yPercent: 15};
    const nudgedWhileZoomedOut = moveCropByPixels(
      framed,
      900,
      900,
      1,
      200,
      40,
      40,
    );
    expect(squareCropRect(900, 900, nudgedWhileZoomedOut, 2)).toEqual(
      squareCropRect(900, 900, framed, 2),
    );
  });

  it('reports which axes the crop can move along', () => {
    expect(cropAxisRanges(1600, 900, 1)).toEqual({
      horizontal: true,
      vertical: false,
    });
    expect(cropAxisRanges(900, 1600, 1)).toEqual({
      horizontal: false,
      vertical: true,
    });
    expect(cropAxisRanges(900, 900, 1)).toEqual({
      horizontal: false,
      vertical: false,
    });
    expect(cropAxisRanges(900, 900, 2)).toEqual({
      horizontal: true,
      vertical: true,
    });
  });

  it('zooms into the source while keeping the crop centered and movable', () => {
    expect(squareCropRect(900, 900, CENTERED_CROP, 2)).toEqual({
      x: 225,
      y: 225,
      size: 450,
    });
    expect(squareCropRect(900, 900, CENTERED_CROP, 10)).toEqual({
      x: 300,
      y: 300,
      size: 300,
    });
  });
});

describe('decoded source normalization', () => {
  it('caps the source at the largest size max zoom can still use', () => {
    expect(MAX_SOURCE_SHORT_SIDE).toBe(MAX_OUTPUT_SIZE * MAX_CROP_ZOOM);
    expect(
      squareCropRect(4096, MAX_SOURCE_SHORT_SIDE, CENTERED_CROP, MAX_CROP_ZOOM)
        .size,
    ).toBe(MAX_OUTPUT_SIZE);
  });

  it('swaps the reported size for quarter-turn orientations', () => {
    expect(orientedSize(1600, 900, 1)).toEqual({width: 1600, height: 900});
    expect(orientedSize(1600, 900, 3)).toEqual({width: 1600, height: 900});
    expect(orientedSize(1600, 900, 6)).toEqual({width: 900, height: 1600});
    expect(orientedSize(1600, 900, 8)).toEqual({width: 900, height: 1600});
  });

  it('leaves an upright, already small photo untouched', () => {
    expect(normalizedDrawPlan(1600, 900, 1, MAX_SOURCE_SHORT_SIDE)).toEqual({
      width: 1600,
      height: 900,
      transform: [1, 0, 0, 1, 0, 0],
    });
    expect(
      normalizedDrawPlan(4096, 3072, 1, MAX_SOURCE_SHORT_SIDE),
    ).toEqual({
      width: 4096,
      height: 3072,
      transform: [1, 0, 0, 1, 0, 0],
    });
  });

  it('builds the transform that rights a rotated photo', () => {
    expect(normalizedDrawPlan(1600, 900, 6, MAX_SOURCE_SHORT_SIDE)).toEqual({
      width: 900,
      height: 1600,
      transform: [0, 1, -1, 0, 900, 0],
    });
    expect(normalizedDrawPlan(1600, 900, 8, MAX_SOURCE_SHORT_SIDE)).toEqual({
      width: 900,
      height: 1600,
      transform: [0, -1, 1, 0, 0, 1600],
    });
    expect(normalizedDrawPlan(1600, 900, 3, MAX_SOURCE_SHORT_SIDE)).toEqual({
      width: 1600,
      height: 900,
      transform: [-1, 0, 0, -1, 1600, 900],
    });
  });

  it('downscales oversized photos by the short side', () => {
    const plan = normalizedDrawPlan(8000, 6000, 1, MAX_SOURCE_SHORT_SIDE);
    expect(plan.width).toBe(4096);
    expect(plan.height).toBe(MAX_SOURCE_SHORT_SIDE);
    // The transform scales the raw image onto the smaller canvas.
    expect(plan.transform[0]).toBeCloseTo(4096 / 8000);
    expect(plan.transform[3]).toBeCloseTo(MAX_SOURCE_SHORT_SIDE / 6000);
  });

  it('also caps total pixels so a panorama cannot pin the tab', () => {
    const plan = normalizedDrawPlan(12000, 3000, 1, MAX_SOURCE_SHORT_SIDE);
    expect(plan.width * plan.height).toBeLessThanOrEqual(MAX_SOURCE_PIXELS);
    expect(plan.width / plan.height).toBeCloseTo(4, 1);
  });

  it('downscales and rights a rotated photo in one pass', () => {
    const plan = normalizedDrawPlan(8000, 6000, 6, MAX_SOURCE_SHORT_SIDE);
    expect(plan.width).toBe(MAX_SOURCE_SHORT_SIDE);
    expect(plan.height).toBe(4096);
  });

  it('carries the crop framing around with a clockwise turn', () => {
    expect(rotateCropPosition({xPercent: 20, yPercent: 70}, 1)).toEqual({
      xPercent: 30,
      yPercent: 20,
    });
    expect(rotateCropPosition({xPercent: 20, yPercent: 70}, 2)).toEqual({
      xPercent: 80,
      yPercent: 30,
    });
    expect(rotateCropPosition(CENTERED_CROP, 1)).toEqual(CENTERED_CROP);
  });

  it('returns the crop framing to where it started after four turns', () => {
    const start = {xPercent: 20, yPercent: 70};
    expect(rotateCropPosition(start, 0)).toEqual(start);
    expect(rotateCropPosition(start, 4)).toEqual(start);
    // One turn each way, which is how the two rotate buttons undo each other.
    expect(rotateCropPosition(rotateCropPosition(start, 1), 3)).toEqual(start);
  });

  it('turns a staged photo without resizing it', () => {
    expect(quarterTurnDrawPlan(200, 100, 0)).toEqual({
      width: 200,
      height: 100,
      transform: [1, 0, 0, 1, 0, 0],
    });
    expect(quarterTurnDrawPlan(200, 100, 1)).toEqual({
      width: 100,
      height: 200,
      transform: [0, 1, -1, 0, 100, 0],
    });
    expect(quarterTurnDrawPlan(200, 100, 2)).toEqual({
      width: 200,
      height: 100,
      transform: [-1, 0, 0, -1, 200, 100],
    });
    expect(quarterTurnDrawPlan(200, 100, 3)).toEqual({
      width: 100,
      height: 200,
      transform: [0, -1, 1, 0, 0, 200],
    });
    expect(quarterTurnDrawPlan(200, 100, -1)).toEqual(
      quarterTurnDrawPlan(200, 100, 3),
    );
  });

  it('never shrinks a photo that already sits at the caps when it turns', () => {
    // Both caps are at their limit here, so repeated turns must stay lossless.
    const plan = quarterTurnDrawPlan(4096, MAX_SOURCE_SHORT_SIDE, 1);
    expect(plan.width).toBe(MAX_SOURCE_SHORT_SIDE);
    expect(plan.height).toBe(4096);
    expect(plan.transform).toEqual([0, 1, -1, 0, MAX_SOURCE_SHORT_SIDE, 0]);
  });
});
