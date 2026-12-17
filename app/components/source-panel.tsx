"use client";

import { useEffect, useId, useRef, useState, type RefObject } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowLeft, ExternalLink, Map as MapIcon, RotateCw, X } from "lucide-react";
import { Badge } from "@/components/arc/badge/badge";
import { Button } from "@/components/arc/button/button";
import SegmentedControl from "@/components/arc/segmented-control/segmented-control";
import { isOfficialUrl } from "@/components/suaraplan/plan-records";
import type { SourceReference } from "../lib/citations";
import type { Card, Draft, Language } from "../lib/plan";
import styles from "./source-panel.module.css";

export type SourcePanelTab = "details" | "map";

export type SourcePanelState = {
  source: SourceReference;
  card: Card;
  language: Language;
  tab: SourcePanelTab;
  fromExplain?: boolean;
  concern?: string;
};

export type SourcePanelProps = {
  state: SourcePanelState;
  openerRef: RefObject<HTMLElement | null>;
  onTabChange: (tab: SourcePanelTab) => void;
  onClose: () => void;
  onDraft?: (value: Draft) => void;
};

const COPY = {
  en: {
    checkedBadge: "Checked source",
    detailsTab: "Source details",
    mapTab: "Map",
    detailsHeading: "Source details",
    mapHeading: "Proposal map",
    close: "Close",
    backToChat: "Back to chat",
    closeLabelDesktop: "Close source details",
    closeLabelMobile: "Back to chat — close source details",
    viewLabel: "Source view",
    scopeLead: "Map-level evidence:",
    scopeBody:
      "This reference points to the whole council map page, not a highlighted spot on the map.",
    aiExplanation: "AI explanation based on this map.",
    caption: "Council's caption",
    document: "Document",
    proposalId: "Proposal ID",
    area: "Area",
    printedPage: "Printed page",
    viewerPage: "PDF viewer page",
    viewerPageValue: (page: number, count: number) => `PDF page ${page} of ${count}`,
    openPdf: (page: number) => `Open official PDF (page ${page})`,
    pdfFallback: (page: number) => `If the PDF opens at the beginning, go to PDF page ${page}.`,
    viewMap: "View original council map",
    prepareDraft: "Prepare feedback draft",
    fullSize: "Full size image",
    imageFailed: "The map image couldn't load.",
    retryImage: "Retry image",
  },
  ms: {
    checkedBadge: "Sumber disemak",
    detailsTab: "Butiran sumber",
    mapTab: "Peta",
    detailsHeading: "Butiran sumber",
    mapHeading: "Peta cadangan",
    close: "Tutup",
    backToChat: "Kembali",
    closeLabelDesktop: "Tutup butiran sumber",
    closeLabelMobile: "Kembali — tutup butiran sumber",
    viewLabel: "Paparan sumber",
    scopeLead: "Bukti tahap peta:",
    scopeBody:
      "Rujukan ini merujuk keseluruhan halaman peta majlis, bukan titik khusus pada peta.",
    aiExplanation: "Penjelasan AI berdasarkan peta ini.",
    caption: "Kapsyen rasmi majlis",
    document: "Dokumen",
    proposalId: "ID cadangan",
    area: "Kawasan",
    printedPage: "Mukasurat bercetak",
    viewerPage: "Halaman pemapar PDF",
    viewerPageValue: (page: number, count: number) => `Halaman PDF ${page} daripada ${count}`,
    openPdf: (page: number) => `Buka PDF rasmi (halaman ${page})`,
    pdfFallback: (page: number) =>
      `Jika PDF dibuka di halaman pertama, pergi ke halaman PDF ${page}.`,
    viewMap: "Lihat peta asal majlis",
    prepareDraft: "Sediakan draf maklum balas",
    fullSize: "Imej saiz penuh",
    imageFailed: "Imej peta tidak dapat dimuatkan.",
    retryImage: "Cuba muat semula peta",
  },
} as const;

export function restoreFocusToOpener(opener: HTMLElement | null) {
  if (!opener || !opener.isConnected) return;
  opener.dataset.suppressPreview = "1";
  opener.focus({ preventScroll: true });
}

function useIsNarrowViewport() {
  const [narrow, setNarrow] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia("(max-width: 1023px)").matches : false,
  );
  useEffect(() => {
    const query = window.matchMedia("(max-width: 1023px)");
    const update = () => setNarrow(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return narrow;
}

function PanelContent({
  state,
  titleId,
  narrow,
  onTabChange,
  onClose,
  onDraft,
}: {
  state: SourcePanelState;
  titleId: string;
  narrow: boolean;
  onTabChange: (tab: SourcePanelTab) => void;
  onClose: () => void;
  onDraft?: (value: Draft) => void;
}) {
  const { source, card, language, tab, fromExplain, concern } = state;
  const t = COPY[language];
  const [imageError, setImageError] = useState(false);
  const [imageAttempt, setImageAttempt] = useState(0);

  const officialHref = isOfficialUrl(source.pageLink) ? source.pageLink : null;
  const heading = tab === "map" ? t.mapHeading : t.detailsHeading;

  return (
    <>
      <header className={styles.header}>
        <div className={styles.headerTop}>
          <div className={styles.headerMeta}>
            <div className={styles.badges}>
              <Badge tone="info" size="sm">
                {t.checkedBadge}
              </Badge>
              <Badge tone="neutral" size="sm" outline>
                {source.mapId}
              </Badge>
            </div>
            {narrow ? (
              <Dialog.Title id={titleId} className={styles.title}>
                {heading}
              </Dialog.Title>
            ) : (
              <h2 id={titleId} className={styles.title}>
                {heading}
              </h2>
            )}
          </div>
          <Button
            variant="ghost"
            size="sm"
            type="button"
            className={styles.closeButton}
            aria-label={narrow ? t.closeLabelMobile : t.closeLabelDesktop}
            onClick={onClose}
          >
            {narrow ? (
              <>
                <ArrowLeft size={16} aria-hidden="true" />
                <span>{t.backToChat}</span>
              </>
            ) : (
              <>
                <X size={16} aria-hidden="true" />
                <span>{t.close}</span>
              </>
            )}
          </Button>
        </div>
        <SegmentedControl
          className={styles.viewSwitch}
          label={t.viewLabel}
          fullWidth
          value={tab}
          onValueChange={(next) => onTabChange(next === "map" ? "map" : "details")}
          options={[
            { value: "details", label: t.detailsTab },
            { value: "map", label: t.mapTab },
          ]}
        />
      </header>

      <div className={styles.body}>
        {tab === "details" ? (
          <>
            <div className={styles.scopeNotice}>
              <strong>{t.scopeLead}</strong> {t.scopeBody}
              {fromExplain && <p className={styles.aiNote}>{t.aiExplanation}</p>}
            </div>

            <dl className={styles.metaList}>
              <div className={styles.metaRow}>
                <dt>{t.caption}</dt>
                <dd lang="ms">{source.caption}</dd>
              </div>
              <div className={styles.metaRow}>
                <dt>{t.document}</dt>
                <dd lang="ms">{source.documentTitle}</dd>
              </div>
              <div className={styles.metaRow}>
                <dt>{t.proposalId}</dt>
                <dd>
                  {source.mapId} · {source.themeLabel}
                </dd>
              </div>
              <div className={styles.metaRow}>
                <dt>{t.area}</dt>
                <dd>{source.area}</dd>
              </div>
              <div className={styles.metaRow}>
                <dt>{t.printedPage}</dt>
                <dd>{source.printedPageLabel}</dd>
              </div>
              <div className={styles.metaRow}>
                <dt>{t.viewerPage}</dt>
                <dd>{t.viewerPageValue(source.pdfPage, source.pageCount)}</dd>
              </div>
            </dl>

            <div className={styles.actions}>
              {officialHref && (
                <>
                  <a
                    className={styles.officialLink}
                    href={officialHref}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <span>{t.openPdf(source.pdfPage)}</span>
                    <ExternalLink size={16} aria-hidden="true" />
                  </a>
                  <p className={styles.fallbackHint}>{t.pdfFallback(source.pdfPage)}</p>
                </>
              )}
              <Button
                variant="secondary"
                type="button"
                className={styles.secondaryAction}
                onClick={() => onTabChange("map")}
              >
                <MapIcon size={16} aria-hidden="true" />
                <span>{t.viewMap}</span>
              </Button>
              {onDraft && (
                <Button
                  variant="secondary"
                  type="button"
                  className={styles.secondaryAction}
                  onClick={() => onDraft({ card, language, concern: concern ?? "" })}
                >
                  {t.prepareDraft}
                </Button>
              )}
            </div>
          </>
        ) : (
          <>
            <div className={styles.mapFrame}>
              {imageError ? (
                <div className={styles.mapFallback}>
                  <p className={styles.mapFallbackTitle} role="status">
                    {t.imageFailed}
                  </p>
                  <p className={styles.mapFallbackCaption} lang="ms">
                    {source.caption}
                  </p>
                  <p className={styles.mapFallbackCaption}>
                    {source.mapId} · {source.printedPageLabel} ·{" "}
                    {t.viewerPageValue(source.pdfPage, source.pageCount)}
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
                <img
                  key={`${source.key}-${imageAttempt}`}
                  className={styles.mapImage}
                  src={imageAttempt > 0 ? `${source.image}?retry=${imageAttempt}` : source.image}
                  alt={source.imageAlt}
                  onError={() => setImageError(true)}
                />
              )}
            </div>

            {!imageError && (
              <p className={styles.mapCaption}>
                <strong lang="ms">{source.caption}</strong>
                <br />
                {source.printedPageLabel} · {t.viewerPageValue(source.pdfPage, source.pageCount)}
              </p>
            )}

            <div className={styles.mapToolbar}>
              <a
                className={styles.fullSizeLink}
                href={source.image}
                target="_blank"
                rel="noopener noreferrer"
              >
                <span>{t.fullSize}</span>
                <ExternalLink size={15} aria-hidden="true" />
              </a>
              {officialHref && (
                <a
                  className={styles.officialLink}
                  href={officialHref}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <span>{t.openPdf(source.pdfPage)}</span>
                  <ExternalLink size={16} aria-hidden="true" />
                </a>
              )}
            </div>
            {officialHref && <p className={styles.fallbackHint}>{t.pdfFallback(source.pdfPage)}</p>}
          </>
        )}
      </div>
    </>
  );
}

export function SourcePanel({ state, openerRef, onTabChange, onClose, onDraft }: SourcePanelProps) {
  const narrow = useIsNarrowViewport();
  const titleId = useId();
  const panelRef = useRef<HTMLElement>(null);

  // Move focus to the desktop panel when opened or switched to a different source — not on tab switches.
  useEffect(() => {
    if (narrow) return;
    panelRef.current?.focus({ preventScroll: true });
  }, [narrow, state.source.key]);

  // Dismiss desktop panel on Escape only if no modal or tooltip already handled it.
  useEffect(() => {
    if (narrow) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (document.querySelector('dialog[open], [role="dialog"]')) return;
      event.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [narrow, onClose]);

  if (narrow) {
    return (
      <Dialog.Root
        open
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className={styles.overlay} />
          <Dialog.Content
            className={styles.dialog}
            lang={state.language}
            aria-describedby={undefined}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              restoreFocusToOpener(openerRef.current);
            }}
          >
            <PanelContent
              key={state.source.key}
              state={state}
              titleId={titleId}
              narrow
              onTabChange={onTabChange}
              onClose={onClose}
              onDraft={onDraft}
            />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    );
  }

  return (
    <section
      ref={panelRef}
      className={styles.panel}
      lang={state.language}
      aria-labelledby={titleId}
      tabIndex={-1}
      data-source-panel="open"
    >
      <PanelContent
        key={state.source.key}
        state={state}
        titleId={titleId}
        narrow={false}
        onTabChange={onTabChange}
        onClose={onClose}
        onDraft={onDraft}
      />
    </section>
  );
}
