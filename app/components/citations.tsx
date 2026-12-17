"use client";

import { useCallback, useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { citationAccessibleName, type SourceReference } from "../lib/citations";
import type { Language } from "../lib/plan";
import styles from "./citations.module.css";

export type CitationMarkerProps = {
  number: number;
  source: SourceReference;
  language: Language;
  active?: boolean;
  onOpen: (source: SourceReference, trigger: HTMLButtonElement | null) => void;
};

const TOOLTIP_WIDTH = 280;
const EDGE_MARGIN = 16;

export function CitationMarker({ number, source, language, active = false, onOpen }: CitationMarkerProps) {
  const previewId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const pointerDownRef = useRef(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [shiftX, setShiftX] = useState(0);
  const [below, setBelow] = useState(false);

  const measurePreview = useCallback(() => {
    const button = buttonRef.current;
    if (!button || typeof window === "undefined") return;
    const rect = button.getBoundingClientRect();
    const container = button.closest(".conversation-scroll");
    const bounds = container
      ? container.getBoundingClientRect()
      : { left: 0, right: window.innerWidth, top: 0 };
    const viewportWidth = Math.max(0, (bounds.right - bounds.left) || window.innerWidth);
    const width = Math.min(TOOLTIP_WIDTH, Math.max(0, window.innerWidth - 2 * EDGE_MARGIN));
    const minLeft = Math.max(EDGE_MARGIN, bounds.left + EDGE_MARGIN);
    const maxLeft = Math.max(minLeft, Math.min(window.innerWidth, bounds.right || window.innerWidth) - width - EDGE_MARGIN);
    const clampedLeft = Math.min(Math.max(rect.left, minLeft), maxLeft);
    setShiftX(viewportWidth > 0 ? Math.round(clampedLeft - rect.left) : 0);
    setBelow(rect.top - bounds.top < 110);
  }, []);

  const openPreview = useCallback(() => {
    measurePreview();
    setPreviewOpen(true);
  }, [measurePreview]);

  const closePreview = useCallback(() => {
    setPreviewOpen(false);
  }, []);

  useEffect(() => {
    if (!previewOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closePreview();
      }
    };
    const onResize = () => measurePreview();
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onResize);
    };
  }, [previewOpen, closePreview, measurePreview]);

  const accessibleName = citationAccessibleName(number, source, language);
  const scopeLabel = language === "ms" ? "Rujukan peta/halaman" : "Map/page reference";
  const pageLabel =
    language === "ms"
      ? `${source.mapId} · Halaman PDF ${source.pdfPage}`
      : `${source.mapId} · PDF page ${source.pdfPage}`;

  return (
    <span
      className={styles.wrapper}
      onPointerEnter={(event) => {
        if (event.pointerType === "touch") return;
        openPreview();
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === "touch") return;
        closePreview();
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        className={styles.marker}
        aria-label={accessibleName}
        aria-pressed={active}
        aria-describedby={previewOpen ? previewId : undefined}
        onPointerDown={() => {
          pointerDownRef.current = true;
        }}
        onFocus={(event) => {
          const fromPointer = pointerDownRef.current;
          pointerDownRef.current = false;
          if (event.currentTarget.dataset.suppressPreview === "1") {
            delete event.currentTarget.dataset.suppressPreview;
            return;
          }
          if (fromPointer) return;
          openPreview();
        }}
        onBlur={closePreview}
        onClick={() => {
          closePreview();
          onOpen(source, buttonRef.current);
        }}
      >
        [{number}]
      </button>
      {previewOpen && (
        <span
          id={previewId}
          role="tooltip"
          style={{ "--preview-shift": `${shiftX}px` } as CSSProperties}
          className={[styles.preview, below ? styles.previewBelow : ""].filter(Boolean).join(" ")}
        >
          <span className={styles.previewScope}>{scopeLabel}</span>
          <span className={styles.previewMeta}>{pageLabel}</span>
          <span className={styles.previewTitle}>{source.summary}</span>
        </span>
      )}
    </span>
  );
}
