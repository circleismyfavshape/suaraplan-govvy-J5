"use client";

import { useState } from "react";
import { PanelRight } from "lucide-react";
import type { SourceReference } from "../lib/citations";
import type { Language } from "../lib/plan";
import styles from "./artifact-card.module.css";

/** Pixel size of the checked preview images, so the thumbnail box is reserved before the file arrives. */
export const PREVIEW_SIZE = { width: 825, height: 1192 } as const;

const COPY = {
  en: {
    label: (source: SourceReference) =>
      `Open map ${source.mapId}, PDF page ${source.pdfPage}: ${source.summary}`,
    page: (page: number) => `PDF page ${page}`,
    action: "Open map",
  },
  ms: {
    label: (source: SourceReference) =>
      `Buka peta ${source.mapId}, halaman PDF ${source.pdfPage}: ${source.summary}`,
    page: (page: number) => `Halaman PDF ${page}`,
    action: "Buka peta",
  },
} as const;

/** A compact preview of a map artifact inside a message. Opening it shows the map in the artifact panel. */
export function ArtifactCard({
  source,
  language,
  active = false,
  onOpen,
}: {
  source: SourceReference;
  language: Language;
  active?: boolean;
  onOpen: (trigger: HTMLButtonElement) => void;
}) {
  const t = COPY[language];
  const [thumbnailFailed, setThumbnailFailed] = useState(false);
  return (
    <button
      type="button"
      className={styles.card}
      data-artifact-card={source.mapId}
      data-active={active ? "true" : undefined}
      aria-label={t.label(source)}
      onClick={(event) => onOpen(event.currentTarget)}
    >
      <span className={styles.thumbnail} aria-hidden="true">
        {!thumbnailFailed && (
          <img
            src={source.imagePreview}
            alt=""
            width={PREVIEW_SIZE.width}
            height={PREVIEW_SIZE.height}
            loading="lazy"
            decoding="async"
            onError={() => setThumbnailFailed(true)}
          />
        )}
      </span>
      <span className={styles.text}>
        <span className={styles.title}>{source.summary}</span>
        <span className={styles.meta}>
          {source.mapId} · {t.page(source.pdfPage)}
        </span>
      </span>
      <span className={styles.action} aria-hidden="true">
        <PanelRight size={16} />
        <span>{t.action}</span>
      </span>
    </button>
  );
}
