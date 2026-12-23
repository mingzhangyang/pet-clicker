import {
  ImagePlus,
  LoaderCircle,
  RotateCcw,
  RotateCw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {useI18n} from '../lib/i18n';
import {
  MAX_CROP_ZOOM,
  MIN_CROP_ZOOM,
} from '../lib/pet-image-crop';
import type {PetUploadPhotoController} from '../hooks/usePetUploadImage';
import PetImageCropPreview from './PetImageCropPreview';

interface PetUploadPhotoStepProps {
  visible: boolean;
  submitting: boolean;
  controller: PetUploadPhotoController;
}

export default function PetUploadPhotoStep({
  visible,
  submitting,
  controller,
}: PetUploadPhotoStepProps) {
  const {t} = useI18n();
  const {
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
    selectFile,
    setPosition,
    setZoom,
    stepZoom,
    turn,
    reset,
    onDragEnter,
    onDragLeave,
    onDragOver,
    onDrop,
  } = controller;

  return (
    <div
      className={`${visible ? 'flex' : 'hidden'} flex-col md:col-span-3 md:flex`}
    >
      <p className="mb-2 block text-sm font-bold text-ink-body">
        {t('upload.photo')}
      </p>
      {image ? (
        <div
          ref={cropPanelRef}
          role="group"
          aria-label={t('upload.actualPreview')}
          aria-describedby={`${cropHintId}${error ? ' pet-photo-error' : ''}`}
          aria-invalid={Boolean(error)}
          aria-busy={loading}
          onDragEnter={onDragEnter}
          onDragLeave={onDragLeave}
          onDragOver={onDragOver}
          onDrop={onDrop}
          tabIndex={-1}
          data-crop-x={position.xPercent}
          data-crop-y={position.yPercent}
          data-crop-zoom={zoom}
          data-rotation={rotationQuarters}
          className={`relative rounded-2xl border bg-surface-sunken p-4 focus:outline-none focus:ring-4 focus:ring-focus ${dragging ? 'border-accent-icon ring-4 ring-focus' : 'border-accent-line'}`}
        >
          <p className="text-center text-xs font-bold uppercase tracking-[0.18em] text-accent-ink">
            {t('upload.actualPreview')}
          </p>
          <div className="mt-4 flex justify-center">
            <PetImageCropPreview
              image={image}
              position={position}
              zoom={zoom}
              onPositionChange={setPosition}
              onZoomChange={setZoom}
            />
          </div>
          <div className="mt-3 flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => turn(3)}
              disabled={submitting || loading}
              className="icon-control"
              aria-label={t('upload.rotateLeft')}
            >
              <RotateCcw className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => turn(1)}
              disabled={submitting || loading}
              className="icon-control"
              aria-label={t('upload.rotateRight')}
            >
              <RotateCw className="h-5 w-5" />
            </button>
          </div>
          <p
            id={cropHintId}
            className="mx-auto mt-3 max-w-sm text-center text-xs leading-5 text-ink-muted"
          >
            {t('upload.cropHelp')}
          </p>
          <div className="mx-auto mt-3 max-w-sm md:max-w-md">
            <span className="flex items-center justify-between gap-3 text-xs font-bold text-ink-body">
              <label htmlFor={zoomId}>{t('upload.zoom')}</label>
              <span className="tabular-nums text-accent-ink">
                {Math.round(zoom * 100)}%
              </span>
            </span>
            <span className="mt-2 flex items-center gap-3">
              <button
                type="button"
                onClick={() => stepZoom(-1)}
                disabled={submitting || zoom <= MIN_CROP_ZOOM}
                className="icon-control shrink-0"
                aria-label={t('upload.zoomOut')}
              >
                <ZoomOut className="h-4 w-4" />
              </button>
              <input
                id={zoomId}
                type="range"
                min={MIN_CROP_ZOOM}
                max={MAX_CROP_ZOOM}
                step={0.05}
                value={zoom}
                onChange={(event) => setZoom(Number(event.target.value))}
                disabled={submitting}
                className="h-11 min-w-0 flex-1 cursor-pointer accent-pink-500"
              />
              <button
                type="button"
                onClick={() => stepZoom(1)}
                disabled={submitting || zoom >= MAX_CROP_ZOOM}
                className="icon-control shrink-0"
                aria-label={t('upload.zoomIn')}
              >
                <ZoomIn className="h-4 w-4" />
              </button>
            </span>
          </div>
          <div className="mx-auto mt-3 grid max-w-sm gap-x-4 md:max-w-md md:grid-cols-2">
            <label className="block">
              <span className="flex items-center justify-between gap-3 text-xs font-bold text-ink-body">
                <span>{t('upload.positionX')}</span>
                <span className="tabular-nums text-accent-ink">
                  {Math.round(position.xPercent)}%
                </span>
              </span>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={position.xPercent}
                onChange={(event) =>
                  setPosition({
                    ...position,
                    xPercent: Number(event.target.value),
                  })
                }
                disabled={submitting || !axes.horizontal}
                className="mt-2 h-11 w-full cursor-pointer accent-pink-500 disabled:cursor-not-allowed disabled:opacity-40"
              />
            </label>
            <label className="mt-1 block md:mt-0">
              <span className="flex items-center justify-between gap-3 text-xs font-bold text-ink-body">
                <span>{t('upload.positionY')}</span>
                <span className="tabular-nums text-accent-ink">
                  {Math.round(position.yPercent)}%
                </span>
              </span>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={position.yPercent}
                onChange={(event) =>
                  setPosition({
                    ...position,
                    yPercent: Number(event.target.value),
                  })
                }
                disabled={submitting || !axes.vertical}
                className="mt-2 h-11 w-full cursor-pointer accent-pink-500 disabled:cursor-not-allowed disabled:opacity-40"
              />
            </label>
          </div>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={submitting || loading}
              className="button-secondary"
            >
              <ImagePlus className="h-4 w-4" />
              {t('upload.changePhoto')}
            </button>
            <button
              type="button"
              onClick={reset}
              disabled={submitting || loading}
              className="button-secondary bg-transparent"
            >
              {t('upload.reset')}
            </button>
          </div>
          {loading && (
            <div
              role="status"
              aria-live="polite"
              className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-2xl bg-surface/90 font-bold text-ink-body"
            >
              <LoaderCircle className="h-7 w-7 animate-spin text-accent-icon" />
              {t('upload.preparingReplacement')}
            </div>
          )}
        </div>
      ) : (
        <button
          ref={dropzoneRef}
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={submitting || loading}
          onDragEnter={onDragEnter}
          onDragLeave={onDragLeave}
          onDragOver={onDragOver}
          onDrop={onDrop}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? 'pet-photo-error' : undefined}
          className={`group flex h-40 w-full cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border border-dashed p-4 text-center text-ink-muted focus-visible:ring-4 focus-visible:ring-focus md:h-auto md:min-h-40 md:flex-1 ${dragging ? 'border-accent-icon bg-surface-hover' : 'border-accent-line bg-surface-sunken hover:border-accent-icon'}`}
        >
          {loading ? (
            <LoaderCircle className="h-8 w-8 animate-spin text-accent-icon" />
          ) : (
            <img
              src="/motifs/badge-camera.webp"
              alt=""
              width={56}
              height={54}
              className="h-14 w-auto drop-shadow-sm transition-transform group-hover:scale-105"
              aria-hidden="true"
            />
          )}
          <span
            role={loading ? 'status' : undefined}
            aria-live={loading ? 'polite' : undefined}
          >
            {loading
              ? t('upload.preparing')
              : dragging
                ? t('upload.dropActive')
                : t('upload.photoHelp')}
          </span>
        </button>
      )}
      <input
        ref={fileInputRef}
        type="file"
        tabIndex={-1}
        className="sr-only"
        accept="image/jpeg,image/png,image/webp"
        disabled={submitting || loading}
        aria-label={t('upload.photo')}
        onClick={(event) => {
          event.currentTarget.value = '';
        }}
        onChange={(event) => selectFile(event.target.files?.[0])}
        aria-describedby={error ? 'pet-photo-error' : undefined}
      />
      {error && (
        <p
          id="pet-photo-error"
          role="alert"
          className="mt-2 block text-sm font-semibold text-danger"
        >
          {error}
        </p>
      )}
    </div>
  );
}
