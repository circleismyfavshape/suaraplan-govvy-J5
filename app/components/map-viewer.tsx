"use client";

import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { ExternalLink, RotateCw, Scan, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { ZOOM_LEVELS, type ArtifactZoom as ZoomLevel } from "../lib/artifacts";
import type { SourceReference } from "../lib/citations";
import type { Language } from "../lib/plan";
import styles from "./map-viewer.module.css";

/** Pixel size of the checked full-resolution maps, used to reserve space before the image arrives. */
const FULL_SIZE = { width: 1125, height: 1625 } as const;
const PAN_STEP = 48;

const COPY = {
  en: {
    zoomIn: "Zoom in",
    zoomOut: "Zoom out",
    fit: "Fit map to panel",
    fitShort: "Fit",
    level: "Zoom level",
    viewport: "Map image",
    hint: "Use the arrow keys or drag to move around the map. Press plus or minus to zoom, and 0 to fit.",
    fullSize: "Full size image",
    imageFailed: "The map image couldn't load.",
    retryImage: "Retry image",
    viewerPage: (page: number, count: number) => `PDF page ${page} of ${count}`,
  },
  ms: {
    zoomIn: "Zum masuk",
    zoomOut: "Zum keluar",
    fit: "Muatkan peta dalam panel",
    fitShort: "Muat",
    level: "Tahap zum",
    viewport: "Imej peta",
    hint: "Gunakan kekunci anak panah atau seret untuk bergerak di sekitar peta. Tekan tambah atau tolak untuk zum, dan 0 untuk memuatkan.",
    fullSize: "Imej saiz penuh",
    imageFailed: "Imej peta tidak dapat dimuatkan.",
    retryImage: "Cuba muat semula peta",
    viewerPage: (page: number, count: number) => `Halaman PDF ${page} daripada ${count}`,
  },
} as const;

function step(zoom: ZoomLevel, direction: 1 | -1): ZoomLevel {
  const index = ZOOM_LEVELS.indexOf(zoom) + direction;
  return ZOOM_LEVELS[Math.min(ZOOM_LEVELS.length - 1, Math.max(0, index))];
}

/**
 * The original council map with zoom and panning. The whole map fits the viewport at first;
 * zooming keeps the centre in view, and the map pans with the arrow keys, a mouse or pen drag,
 * or native touch scrolling.
 */
export function MapViewer({
  source,
  language,
  zoom,
  onZoomChange,
}: {
  source: SourceReference;
  language: Language;
  zoom: ZoomLevel;
  onZoomChange: (zoom: ZoomLevel) => void;
}) {
  const t = COPY[language];
  const hintId = useId();
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; left: number; top: number } | null>(null);
  const image = useRef<HTMLImageElement>(null);
  /** The point of the map at the viewport's centre, as a fraction of the image, captured before a zoom step. */
  const anchor = useRef<{ x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [imageAttempt, setImageAttempt] = useState(0);
  const [aspect, setAspect] = useState(FULL_SIZE.width / FULL_SIZE.height);

  // Keep the point at the centre of the viewport in place when the zoom changes. The fitted map is centred
  // with margins, so the point is measured against the image itself rather than the scroll origin.
  const zoomTo = (next: ZoomLevel) => {
    const node = viewport.current;
    const img = image.current;
    anchor.current =
      node && img && img.offsetWidth && img.offsetHeight
        ? {
            x: (node.scrollLeft + node.clientWidth / 2 - img.offsetLeft) / img.offsetWidth,
            y: (node.scrollTop + node.clientHeight / 2 - img.offsetTop) / img.offsetHeight,
          }
        : null;
    onZoomChange(next);
  };

  useLayoutEffect(() => {
    const node = viewport.current;
    const img = image.current;
    const point = anchor.current;
    anchor.current = null;
    if (!node || !img || !point) return;
    node.scrollLeft = Math.max(0, img.offsetLeft + point.x * img.offsetWidth - node.clientWidth / 2);
    node.scrollTop = Math.max(0, img.offsetTop + point.y * img.offsetHeight - node.clientHeight / 2);
  }, [zoom]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const node = event.currentTarget;
    switch (event.key) {
      case "+":
      case "=":
        zoomTo(step(zoom, 1));
        break;
      case "-":
      case "_":
        zoomTo(step(zoom, -1));
        break;
      case "0":
        zoomTo(1);
        break;
      case "ArrowLeft":
        node.scrollLeft -= PAN_STEP;
        break;
      case "ArrowRight":
        node.scrollLeft += PAN_STEP;
        break;
      case "ArrowUp":
        node.scrollTop -= PAN_STEP;
        break;
      case "ArrowDown":
        node.scrollTop += PAN_STEP;
        break;
      default:
        return;
    }
    event.preventDefault();
  };

  // Touch uses native scrolling. Mouse and pen drag the map directly.
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "touch" || event.button !== 0) return;
    const node = event.currentTarget;
    event.preventDefault();
    node.focus({ preventScroll: true });
    node.setPointerCapture?.(event.pointerId);
    drag.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      left: node.scrollLeft,
      top: node.scrollTop,
    };
    setDragging(true);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const start = drag.current;
    if (!start || start.id !== event.pointerId) return;
    const node = event.currentTarget;
    node.scrollLeft = start.left - (event.clientX - start.x);
    node.scrollTop = start.top - (event.clientY - start.y);
  };
  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.id !== event.pointerId) return;
    drag.current = null;
    setDragging(false);
    event.currentTarget.releasePointerCapture?.(event.pointerId);
  };

  const levelText = zoom === 1 ? t.fitShort : `${Math.round(zoom * 100)}%`;

  return (
    <div className={styles.viewer}>
      <div className={styles.toolbar}>
        <Button
          variant="secondary"
          size="sm"
          type="button"
          className={styles.iconButton}
          aria-label={t.zoomOut}
          disabled={imageError || zoom === ZOOM_LEVELS[0]}
          onClick={() => zoomTo(step(zoom, -1))}
        >
          <ZoomOut size={16} aria-hidden="true" />
        </Button>
        <span className={styles.level} role="status" aria-label={t.level}>
          {levelText}
        </span>
        <Button
          variant="secondary"
          size="sm"
          type="button"
          className={styles.iconButton}
          aria-label={t.zoomIn}
          disabled={imageError || zoom === ZOOM_LEVELS[ZOOM_LEVELS.length - 1]}
          onClick={() => zoomTo(step(zoom, 1))}
        >
          <ZoomIn size={16} aria-hidden="true" />
        </Button>
        <Button
          variant="secondary"
          size="sm"
          type="button"
          className={styles.textButton}
          aria-label={t.fit}
          disabled={imageError || zoom === 1}
          onClick={() => zoomTo(1)}
        >
          <Scan size={16} aria-hidden="true" />
          <span>{t.fitShort}</span>
        </Button>
        <a className={styles.fullSizeLink} href={source.image} target="_blank" rel="noopener noreferrer">
          <span>{t.fullSize}</span>
          <ExternalLink size={15} aria-hidden="true" />
        </a>
      </div>

      {imageError ? (
        <div className={styles.fallback}>
          <p className={styles.fallbackTitle} role="status">
            {t.imageFailed}
          </p>
          <p className={styles.fallbackCaption} lang="ms">
            {source.caption}
          </p>
          <p className={styles.fallbackCaption}>
            {source.mapId} · {source.printedPageLabel} · {t.viewerPage(source.pdfPage, source.pageCount)}
          </p>
          <Button
            variant="secondary"
            size="sm"
            type="button"
            onClick={() => {
              setImageError(false);
              setImageAttempt((n) => n + 1);
            }}
          >
            <RotateCw size={15} aria-hidden="true" />
            <span>{t.retryImage}</span>
          </Button>
        </div>
      ) : (
        <>
          <div
            ref={viewport}
            className={styles.viewport}
            role="group"
            aria-label={t.viewport}
            aria-describedby={hintId}
            tabIndex={0}
            data-map-viewport=""
            data-zoomed={zoom > 1 ? "true" : undefined}
            data-dragging={dragging ? "true" : undefined}
            style={{ "--zoom": zoom, "--aspect": aspect } as CSSProperties}
            onKeyDown={onKeyDown}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          >
            <div className={styles.stage}>
              <img
                key={`${source.key}-${imageAttempt}`}
                ref={image}
                className={styles.image}
                src={imageAttempt > 0 ? `${source.image}?retry=${imageAttempt}` : source.image}
                alt={source.imageAlt}
                width={FULL_SIZE.width}
                height={FULL_SIZE.height}
                draggable={false}
                onLoad={(event) => {
                  const { naturalWidth, naturalHeight } = event.currentTarget;
                  if (naturalWidth && naturalHeight) setAspect(naturalWidth / naturalHeight);
                }}
                onError={() => setImageError(true)}
              />
            </div>
          </div>
          <p id={hintId} className="visually-hidden">
            {t.hint}
          </p>
          <p className={styles.caption}>
            <strong lang="ms">{source.caption}</strong>
            <br />
            {source.printedPageLabel} · {t.viewerPage(source.pdfPage, source.pageCount)}
          </p>
        </>
      )}
    </div>
  );
}
