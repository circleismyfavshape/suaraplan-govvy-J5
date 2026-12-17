"use client";

import { useCallback, useId, useRef, useState } from "react";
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

export function CitationMarker({ number, source, language, active = false, onOpen }: CitationMarkerProps) {
  const previewId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [alignEnd, setAlignEnd] = useState(false);

  const openPreview = useCallback(() => {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (rect && typeof window !== "undefined") {
      setAlignEnd(rect.left + 280 > window.innerWidth - 16);
    }
    setPreviewOpen(true);
  }, []);

  const closePreview = useCallback(() => {
    setPreviewOpen(false);
  }, []);

  const accessibleName = citationAccessibleName(number, source, language);
  const scopeLabel = language === "ms" ? "Rujukan peta/halaman" : "Map/page reference";
  const pageLabel =
    language === "ms"
      ? `${source.mapId} · Halaman PDF ${source.pdfPage}`
      : `${source.mapId} · PDF page ${source.pdfPage}`;

  return (
    <span className={styles.wrapper}>
      <button
        ref={buttonRef}
        type="button"
        className={styles.marker}
        aria-label={accessibleName}
        aria-expanded={active}
        aria-describedby={previewOpen ? previewId : undefined}
        onPointerEnter={(event) => {
          if (event.pointerType === "touch") return;
          openPreview();
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === "touch") return;
          closePreview();
        }}
        onFocus={openPreview}
        onBlur={closePreview}
        onKeyDown={(event) => {
          if (event.key === "Escape" && previewOpen) {
            event.stopPropagation();
            closePreview();
          }
        }}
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
          className={[styles.preview, alignEnd ? styles.previewAlignEnd : ""].filter(Boolean).join(" ")}
        >
          <span className={styles.previewScope}>{scopeLabel}</span>
          <span className={styles.previewMeta}>{pageLabel}</span>
          <span className={styles.previewTitle}>{source.summary}</span>
        </span>
      )}
    </span>
  );
}
