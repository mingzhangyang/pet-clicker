import {
  useCallback,
  useEffect,
  useRef,
  type PointerEvent,
} from 'react';
import {moveCropByPixels, type CropPosition} from '../lib/pet-image-crop';
import {drawPetCrop, type DecodedPetImage} from '../lib/pet-image';

interface PetImageCropPreviewProps {
  image: DecodedPetImage;
  position: CropPosition;
  zoom: number;
  onPositionChange: (position: CropPosition) => void;
}

interface DragState {
  pointerId: number;
  startX: number;
  startY: number;
  startPosition: CropPosition;
}

export default function PetImageCropPreview({
  image,
  position,
  zoom,
  onPositionChange,
}: PetImageCropPreviewProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const imageRef = useRef(image);
  const positionRef = useRef(position);
  const zoomRef = useRef(zoom);
  const frameRef = useRef<number | null>(null);

  const drawNow = useCallback(() => {
    frameRef.current = null;
    const viewport = viewportRef.current;
    const canvas = canvasRef.current;
    if (!viewport || !canvas) return;
    const cssSize = viewport.clientWidth;
    if (cssSize <= 0) return;
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    const outputSize = Math.max(1, Math.round(cssSize * scale));
    if (canvas.width !== outputSize || canvas.height !== outputSize) {
      canvas.width = outputSize;
      canvas.height = outputSize;
    }
    const context = canvas.getContext('2d');
    if (context) {
      drawPetCrop(
        context,
        imageRef.current,
        positionRef.current,
        zoomRef.current,
        outputSize,
      );
    }
  }, []);

  // Dragging produces a new position per pointer event, so redraws are
  // coalesced into one frame instead of one per event.
  const scheduleDraw = useCallback(() => {
    if (frameRef.current !== null) return;
    frameRef.current = requestAnimationFrame(drawNow);
  }, [drawNow]);

  useEffect(() => {
    imageRef.current = image;
    positionRef.current = position;
    zoomRef.current = zoom;
    scheduleDraw();
  }, [image, position, zoom, scheduleDraw]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const observer = new ResizeObserver(scheduleDraw);
    observer.observe(viewport);
    return () => {
      observer.disconnect();
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
    };
  }, [scheduleDraw]);

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startPosition: position,
    };
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    onPositionChange(
      moveCropByPixels(
        drag.startPosition,
        image.width,
        image.height,
        zoom,
        event.currentTarget.clientWidth,
        event.clientX - drag.startX,
        event.clientY - drag.startY,
      ),
    );
  };

  const finishPointer = (event: PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  return (
    <div
      ref={viewportRef}
      // Pointer-only: keyboard users move the crop with the position sliders.
      className="h-52 w-52 touch-none overflow-hidden rounded-full border-4 border-avatar-ring bg-surface-sunken shadow-2xl cursor-grab active:cursor-grabbing sm:h-64 sm:w-64"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishPointer}
      onPointerCancel={finishPointer}
    >
      <canvas
        ref={canvasRef}
        className="block h-full w-full pointer-events-none"
        aria-hidden="true"
      />
    </div>
  );
}
