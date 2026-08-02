import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type DragEvent,
  type RefObject,
} from 'react';
import {useI18n} from '../lib/i18n';
import {
  CENTERED_CROP,
  MAX_CROP_ZOOM,
  MIN_CROP_ZOOM,
  clampCropZoom,
  cropAxisRanges,
  rotateCropPosition,
  type CropAxisRanges,
  type CropPosition,
} from '../lib/pet-image-crop';
import {UPLOADABLE_IMAGE_TYPES} from '../lib/pet-image-format';
import {
  decodePetImage,
  rotatePetImage,
  type DecodedPetImage,
} from '../lib/pet-image';

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const ZOOM_BUTTON_STEP = 0.25;

export interface PetUploadPhotoController {
  image: DecodedPetImage | null;
  position: CropPosition;
  zoom: number;
  rotationQuarters: number;
  axes: CropAxisRanges;
  loading: boolean;
  dragging: boolean;
  error?: string;
  cropHintId: string;
  zoomId: string;
  fileInputRef: RefObject<HTMLInputElement | null>;
  dropzoneRef: RefObject<HTMLButtonElement | null>;
  cropPanelRef: RefObject<HTMLDivElement | null>;
  selectFile: (file: File | undefined) => void;
  setPosition: (position: CropPosition) => void;
  setZoom: (zoom: number) => void;
  stepZoom: (direction: 1 | -1) => void;
  turn: (quarterTurns: number) => void;
  reset: () => void;
  onDragEnter: (event: DragEvent<HTMLElement>) => void;
  onDragLeave: (event: DragEvent<HTMLElement>) => void;
  onDragOver: (event: DragEvent<HTMLElement>) => void;
  onDrop: (event: DragEvent<HTMLElement>) => void;
}

interface UsePetUploadImageOptions {
  open: boolean;
  onStart: () => void;
}

export interface PetUploadImageController {
  image: DecodedPetImage | null;
  position: CropPosition;
  zoom: number;
  loading: boolean;
  error?: string;
  view: PetUploadPhotoController;
  focus: () => void;
  setError: (error: string | undefined) => void;
}

export function usePetUploadImage({
  open,
  onStart,
}: UsePetUploadImageOptions): PetUploadImageController {
  const {t} = useI18n();
  const [image, setImage] = useState<DecodedPetImage | null>(null);
  const imageRef = useRef<DecodedPetImage | null>(null);
  const [position, setPosition] = useState<CropPosition>(CENTERED_CROP);
  const [zoom, setZoom] = useState(MIN_CROP_ZOOM);
  const [rotationQuarters, setRotationQuarters] = useState(0);
  const [loading, setLoading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dropzoneRef = useRef<HTMLButtonElement>(null);
  const cropPanelRef = useRef<HTMLDivElement>(null);
  const pendingFocusRef = useRef<'preview' | 'dropzone' | null>(null);
  const selectionRef = useRef(0);
  const dragDepthRef = useRef(0);
  const cropHintId = useId();
  const zoomId = useId();

  const replaceImage = useCallback((next: DecodedPetImage | null) => {
    if (imageRef.current !== next) imageRef.current?.dispose();
    imageRef.current = next;
    setImage(next);
  }, []);

  useEffect(() => {
    const target = pendingFocusRef.current;
    if (!target) return;
    const node = (target === 'preview' ? cropPanelRef : dropzoneRef).current;
    if (!node) return;
    pendingFocusRef.current = null;
    const active = document.activeElement;
    const heldElsewhere =
      active !== null &&
      active.isConnected &&
      active !== document.body &&
      active !== document.documentElement &&
      active !== fileInputRef.current &&
      !(active instanceof HTMLDialogElement);
    if (!heldElsewhere) node.focus();
  });

  useEffect(
    () => () => {
      selectionRef.current += 1;
      imageRef.current?.dispose();
      imageRef.current = null;
    },
    [],
  );

  useEffect(() => {
    if (open) return;
    selectionRef.current += 1;
    pendingFocusRef.current = null;
    replaceImage(null);
    setPosition(CENTERED_CROP);
    setZoom(MIN_CROP_ZOOM);
    setRotationQuarters(0);
    setLoading(false);
    setDragging(false);
    setError(undefined);
    dragDepthRef.current = 0;
  }, [open, replaceImage]);

  const selectFile = async (file: File | undefined) => {
    setError(undefined);
    onStart();
    if (!file) return;

    const selection = selectionRef.current + 1;
    selectionRef.current = selection;
    if (!UPLOADABLE_IMAGE_TYPES.has(file.type) || file.size > MAX_IMAGE_BYTES) {
      pendingFocusRef.current = imageRef.current ? 'preview' : 'dropzone';
      setLoading(false);
      setError(t('upload.error.photo'));
      return;
    }

    setLoading(true);
    let nextImage: DecodedPetImage | null = null;
    try {
      nextImage = await decodePetImage(file);
      if (selectionRef.current !== selection) {
        nextImage.dispose();
        return;
      }
      pendingFocusRef.current = 'preview';
      replaceImage(nextImage);
      setPosition(CENTERED_CROP);
      setZoom(MIN_CROP_ZOOM);
      setRotationQuarters(0);
      setError(undefined);
    } catch {
      if (selectionRef.current === selection) {
        pendingFocusRef.current = imageRef.current ? 'preview' : 'dropzone';
        setError(t('upload.error.processing'));
      }
    } finally {
      if (selectionRef.current === selection) setLoading(false);
    }
  };

  const turn = (quarterTurns: number) => {
    const current = imageRef.current;
    if (!current) return;
    try {
      replaceImage(rotatePetImage(current, quarterTurns));
      setPosition((value) => rotateCropPosition(value, quarterTurns));
      setRotationQuarters((value) => (value + quarterTurns) % 4);
    } catch {
      setError(t('upload.error.processing'));
    }
  };

  const stepZoom = (direction: 1 | -1) => {
    setZoom((current) =>
      clampCropZoom(
        Math.round((current + direction * ZOOM_BUTTON_STEP) * 100) / 100,
      ),
    );
  };

  const rejectMultiplePhotos = () => {
    setError(t('upload.error.singlePhoto'));
    pendingFocusRef.current = imageRef.current ? 'preview' : 'dropzone';
  };

  const onDragEnter = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    dragDepthRef.current += 1;
    setDragging(true);
  };

  const onDragLeave = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setDragging(false);
  };

  const onDragOver = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  };

  const onDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    dragDepthRef.current = 0;
    setDragging(false);
    const files = [...event.dataTransfer.files];
    if (files.length > 1) {
      rejectMultiplePhotos();
      return;
    }
    void selectFile(files[0]);
  };

  const axes = image
    ? cropAxisRanges(image.width, image.height, zoom)
    : {horizontal: false, vertical: false};

  const focus = () => {
    (imageRef.current ? cropPanelRef : dropzoneRef).current?.focus();
  };

  return {
    image,
    position,
    zoom,
    loading,
    error,
    focus,
    setError,
    view: {
      image,
      position,
      zoom,
      rotationQuarters,
      axes,
      loading,
      dragging,
      error,
      cropHintId,
      zoomId,
      fileInputRef,
      dropzoneRef,
      cropPanelRef,
      selectFile: (file) => void selectFile(file),
      setPosition,
      setZoom,
      stepZoom,
      turn,
      reset: () => {
        turn((4 - rotationQuarters) % 4);
        setPosition(CENTERED_CROP);
        setZoom(MIN_CROP_ZOOM);
      },
      onDragEnter,
      onDragLeave,
      onDragOver,
      onDrop,
    },
  };
}
