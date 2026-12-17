import {
  PLAN_REVISION,
  imageUrl,
  isOfficialUrl,
  planDocument,
  resolveFigure,
  themes,
  type Language,
  type PlanFigure,
} from "@/components/suaraplan/plan-records";
import type { Card, Reply } from "./plan";

export type SourceReference = {
  key: string;
  revision: string;
  mapId: string;
  figure: PlanFigure;
  documentTitle: string;
  caption: string;
  summary: string;
  area: string;
  theme: string;
  themeLabel: string;
  printedPageLabel: string;
  pdfPage: number;
  pageCount: number;
  pageLink: string;
  image: string;
  imagePreview: string;
  imageAlt: string;
};

export type CitationEntry = {
  messageId: string;
  number: number;
  sourceKey: string;
  source: SourceReference;
  blockIds: string[];
};

export type AdaptedItem = {
  blockId: string;
  code?: string;
  text: string;
  isFact: boolean;
  citationNumber: number;
};

export type AdaptedProposal = {
  blockId: string;
  card: Card;
  source: SourceReference;
  citationNumber: number;
  summaryBlockId: string;
  items: AdaptedItem[];
};

export type AdaptedExplain = {
  blockId: string;
  label: string;
  answerBlockId: string;
  answer: string;
  points: Array<{ blockId: string; text: string; citationNumber: number }>;
  note: string;
  source: SourceReference;
  card: Card;
  citationNumber: number;
};

export type MissingSource = {
  blockId: string;
  rawId: string;
  reason: "missing" | "conflict";
};

export type AdaptedAnswer = {
  messageId: string;
  language: Language;
  intro: Array<{ blockId: string; text: string }>;
  explain: AdaptedExplain | null;
  proposals: AdaptedProposal[];
  question: { blockId: string; text: string } | null;
  options: Reply["options"];
  outro: Array<{ blockId: string; text: string }>;
  historical: string | null;
  citations: CitationEntry[];
  missingSources: MissingSource[];
  copyText: string;
};

export type AdaptedBrowse = {
  messageId: string;
  proposal: AdaptedProposal | null;
  citations: CitationEntry[];
  missingSources: MissingSource[];
};

const ITEM_CODE_RE = /^((?:PJ|PS|LB)\d+)\s+(.*)$/;

const MISSING_SOURCE_COPY: Record<Language, string> = {
  en: "Source details are unavailable for this part of the answer.",
  ms: "Butiran sumber tidak tersedia untuk bahagian jawapan ini.",
};

function stripLeadingSlash(value: string) {
  return value.replace(/^\/+/, "");
}

function formatCatalogueCopy(record: PlanFigure, language: Language) {
  const themeLabel = themes[record.theme]?.[language] ?? themes[record.theme]?.en ?? record.theme;
  const summary = language === "ms" ? record.summary_ms : record.summary_en;
  if (language === "ms") {
    return {
      themeLabel,
      summary,
      summaryLabel: "Ringkasan",
      pageLine: `Mukasurat bercetak ${record.printed_page_label} · Halaman PDF ${record.pdf_page}`,
      linkLabel: `Buka PDF rasmi di halaman ${record.pdf_page}`,
      linkHint: `Jika PDF dibuka di halaman pertama, pergi ke halaman PDF ${record.pdf_page}.`,
      imageAlt: `Peta asal majlis: ${record.caption_ms_exact}`,
    };
  }
  return {
    themeLabel,
    summary,
    summaryLabel: "Summary",
    pageLine: `Printed page ${record.printed_page_label} · PDF viewer page ${record.pdf_page}`,
    linkLabel: `Open the official PDF at page ${record.pdf_page}`,
    linkHint: `If the PDF opens at the beginning, go to PDF page ${record.pdf_page}.`,
    imageAlt: `Original council map: ${record.caption_ms_exact}`,
  };
}

type Resolution =
  | { ok: true; source: SourceReference; card: Card }
  | { ok: false; rawId: string; reason: "missing" | "conflict" };

/**
 * Resolve an incoming card against the bundled plan revision and checked catalogue.
 * Fails closed on unknown IDs, revision mismatches, or conflicting metadata.
 * All displayed metadata (captions, page labels, PDF pages, images, official links)
 * is constructed strictly from the checked catalogue.
 */
export function resolveCardSource(raw: Partial<Card> | null | undefined, language: Language): Resolution {
  const rawId = typeof raw?.id === "string" ? raw.id : "";
  if (!raw || !rawId) {
    return { ok: false, rawId, reason: "missing" };
  }

  if (raw.plan_revision !== undefined && raw.plan_revision !== PLAN_REVISION) {
    return { ok: false, rawId, reason: "conflict" };
  }

  const record = resolveFigure(rawId, PLAN_REVISION);
  if (!record || !isOfficialUrl(record.page_link)) {
    return { ok: false, rawId, reason: "missing" };
  }

  // Reject conflicting metadata supplied alongside a known map ID.
  if (raw.pdf_page !== undefined && raw.pdf_page !== record.pdf_page) {
    return { ok: false, rawId, reason: "conflict" };
  }
  if (raw.printed_page_label !== undefined && raw.printed_page_label !== record.printed_page_label) {
    return { ok: false, rawId, reason: "conflict" };
  }
  if (raw.caption !== undefined && raw.caption !== record.caption_ms_exact) {
    return { ok: false, rawId, reason: "conflict" };
  }
  if (raw.page_link !== undefined && raw.page_link !== record.page_link) {
    return { ok: false, rawId, reason: "conflict" };
  }
  if (raw.document_title !== undefined && raw.document_title !== planDocument.title) {
    return { ok: false, rawId, reason: "conflict" };
  }
  if (raw.page_count !== undefined && raw.page_count !== planDocument.pages) {
    return { ok: false, rawId, reason: "conflict" };
  }
  if (raw.area !== undefined && raw.area !== record.area) {
    return { ok: false, rawId, reason: "conflict" };
  }
  if (raw.theme !== undefined && raw.theme !== record.theme) {
    return { ok: false, rawId, reason: "conflict" };
  }
  if (
    raw.image !== undefined &&
    (typeof raw.image !== "string" || stripLeadingSlash(raw.image) !== stripLeadingSlash(record.image_file))
  ) {
    return { ok: false, rawId, reason: "conflict" };
  }
  if (
    raw.image_preview !== undefined &&
    (typeof raw.image_preview !== "string" ||
      stripLeadingSlash(raw.image_preview) !== stripLeadingSlash(record.image_preview))
  ) {
    return { ok: false, rawId, reason: "conflict" };
  }

  const copy = formatCatalogueCopy(record, language);
  const image = imageUrl(record.image_file);
  const imagePreview = imageUrl(record.image_preview);
  const key = `${PLAN_REVISION}:${record.id}`;

  const source: SourceReference = {
    key,
    revision: PLAN_REVISION,
    mapId: record.id,
    figure: record,
    documentTitle: planDocument.title,
    caption: record.caption_ms_exact,
    summary: copy.summary,
    area: record.area,
    theme: record.theme,
    themeLabel: copy.themeLabel,
    printedPageLabel: record.printed_page_label,
    pdfPage: record.pdf_page,
    pageCount: planDocument.pages,
    pageLink: record.page_link,
    image,
    imagePreview,
    imageAlt: copy.imageAlt,
  };

  const card: Card = {
    plan_revision: PLAN_REVISION,
    id: record.id,
    area: record.area,
    theme: record.theme,
    theme_label: copy.themeLabel,
    document_title: planDocument.title,
    caption: record.caption_ms_exact,
    summary_label: copy.summaryLabel,
    summary: copy.summary,
    printed_page_label: record.printed_page_label,
    pdf_page: record.pdf_page,
    page_count: planDocument.pages,
    page_line: copy.pageLine,
    page_link: record.page_link,
    link_label: copy.linkLabel,
    link_hint: copy.linkHint,
    image,
    image_preview: imagePreview,
    image_alt: copy.imageAlt,
    ...(typeof raw.reason === "string" && raw.reason ? { reason: raw.reason } : {}),
    ...(typeof raw.reason_label === "string" && raw.reason_label ? { reason_label: raw.reason_label } : {}),
    ...(typeof raw.difference === "string" && raw.difference ? { difference: raw.difference } : {}),
    ...(typeof raw.difference_label === "string" && raw.difference_label
      ? { difference_label: raw.difference_label }
      : {}),
    ...(typeof raw.items_label === "string" && raw.items_label ? { items_label: raw.items_label } : {}),
    ...(Array.isArray(raw.items) ? { items: raw.items.filter((i): i is string => typeof i === "string") } : {}),
  };

  return { ok: true, source, card };
}

class CitationRegistry {
  private readonly byKey = new Map<string, CitationEntry>();
  readonly list: CitationEntry[] = [];

  constructor(private readonly messageId: string) {}

  register(source: SourceReference, blockId: string): number {
    const existing = this.byKey.get(source.key);
    if (existing) {
      if (!existing.blockIds.includes(blockId)) existing.blockIds.push(blockId);
      return existing.number;
    }
    const entry: CitationEntry = {
      messageId: this.messageId,
      number: this.list.length + 1,
      sourceKey: source.key,
      source,
      blockIds: [blockId],
    };
    this.byKey.set(source.key, entry);
    this.list.push(entry);
    return entry.number;
  }
}

function adaptItems(
  items: string[] | undefined,
  blockPrefix: string,
  source: SourceReference,
  registry: CitationRegistry,
): AdaptedItem[] {
  if (!items?.length) return [];
  return items.map((item, idx) => {
    const blockId = `${blockPrefix}-item-${idx}`;
    const citationNumber = registry.register(source, blockId);
    const match = ITEM_CODE_RE.exec(item);
    if (match) {
      return {
        blockId,
        code: match[1],
        text: match[2],
        isFact: false,
        citationNumber,
      };
    }
    return {
      blockId,
      text: item,
      isFact: true,
      citationNumber,
    };
  });
}

function formatReferenceLine(entry: CitationEntry, language: Language): string {
  const { source, number } = entry;
  const pageText =
    language === "ms"
      ? `Mukasurat bercetak ${source.printedPageLabel}, Halaman PDF ${source.pdfPage} daripada ${source.pageCount}`
      : `Printed page ${source.printedPageLabel}, PDF page ${source.pdfPage} of ${source.pageCount}`;
  return `[${number}] ${source.caption} (${source.mapId}, ${pageText}) — ${source.pageLink}`;
}

function buildCopyText(adapted: Omit<AdaptedAnswer, "copyText">): string {
  const lines: string[] = [];

  for (const block of adapted.intro) {
    lines.push(block.text);
  }

  if (adapted.explain) {
    if (lines.length) lines.push("");
    lines.push(`${adapted.explain.answer} [${adapted.explain.citationNumber}]`);
    for (const point of adapted.explain.points) {
      lines.push(`- ${point.text} [${point.citationNumber}]`);
    }
  }

  for (const proposal of adapted.proposals) {
    if (lines.length) lines.push("");
    lines.push(`${proposal.source.summary} [${proposal.citationNumber}]`);
    if (proposal.card.reason) {
      const label = proposal.card.reason_label ?? (adapted.language === "ms" ? "Kenapa peta ini" : "Why this map");
      lines.push(`${label}: ${proposal.card.reason}`);
    }
    if (proposal.card.difference) {
      const label =
        proposal.card.difference_label ?? (adapted.language === "ms" ? "Bezanya" : "How it differs");
      lines.push(`${label}: ${proposal.card.difference}`);
    }
    for (const item of proposal.items) {
      const text = item.code ? `${item.code} ${item.text}` : item.text;
      lines.push(`- ${text} [${item.citationNumber}]`);
    }
  }

  if (adapted.missingSources.length > 0) {
    if (lines.length) lines.push("");
    lines.push(MISSING_SOURCE_COPY[adapted.language]);
  }

  if (adapted.question) {
    if (lines.length) lines.push("");
    lines.push(adapted.question.text);
  }

  for (const block of adapted.outro) {
    if (lines.length) lines.push("");
    lines.push(block.text);
  }

  if (adapted.historical) {
    if (lines.length) lines.push("");
    lines.push(adapted.historical);
  }

  if (adapted.citations.length > 0) {
    lines.push("");
    lines.push(adapted.language === "ms" ? "Rujukan:" : "References:");
    for (const entry of adapted.citations) {
      lines.push(formatReferenceLine(entry, adapted.language));
    }
  }

  return lines.join("\n").trim();
}

export function adaptReply(reply: Reply, messageId: string): AdaptedAnswer {
  const language = reply.language;
  const registry = new CitationRegistry(messageId);
  const missingSources: MissingSource[] = [];

  const intro = reply.intro.map((text, index) => ({
    blockId: `${messageId}-intro-${index}`,
    text,
  }));

  let explain: AdaptedExplain | null = null;
  if (reply.explain) {
    const explainBlockId = `${messageId}-explain`;
    const resolved = resolveCardSource(reply.explain.source, language);
    if (!resolved.ok) {
      missingSources.push({
        blockId: explainBlockId,
        rawId: resolved.rawId,
        reason: resolved.reason,
      });
    } else {
      const answerBlockId = `${explainBlockId}-answer`;
      const citationNumber = registry.register(resolved.source, answerBlockId);
      const points = reply.explain.points.map((text, index) => {
        const blockId = `${explainBlockId}-point-${index}`;
        return {
          blockId,
          text,
          citationNumber: registry.register(resolved.source, blockId),
        };
      });
      explain = {
        blockId: explainBlockId,
        label: reply.explain.label,
        answerBlockId,
        answer: reply.explain.answer,
        points,
        note: reply.explain.note,
        source: resolved.source,
        card: resolved.card,
        citationNumber,
      };
    }
  }

  const proposals: AdaptedProposal[] = [];
  reply.proposals.forEach((rawCard, index) => {
    const blockId = `${messageId}-proposal-${index}`;
    const resolved = resolveCardSource(rawCard, language);
    if (!resolved.ok) {
      missingSources.push({
        blockId,
        rawId: resolved.rawId,
        reason: resolved.reason,
      });
      return;
    }
    const summaryBlockId = `${blockId}-summary`;
    const citationNumber = registry.register(resolved.source, summaryBlockId);
    const items = adaptItems(resolved.card.items, blockId, resolved.source, registry);
    proposals.push({
      blockId,
      card: resolved.card,
      source: resolved.source,
      citationNumber,
      summaryBlockId,
      items,
    });
  });

  const question = reply.question ? { blockId: `${messageId}-question`, text: reply.question } : null;
  const outro = reply.outro.map((text, index) => ({
    blockId: `${messageId}-outro-${index}`,
    text,
  }));

  const partial: Omit<AdaptedAnswer, "copyText"> = {
    messageId,
    language,
    intro,
    explain,
    proposals,
    question,
    options: reply.options,
    outro,
    historical: reply.historical,
    citations: registry.list,
    missingSources,
  };

  return {
    ...partial,
    copyText: buildCopyText(partial),
  };
}

export function adaptBrowse(card: Card, messageId: string, language: Language = "en"): AdaptedBrowse {
  const registry = new CitationRegistry(messageId);
  const missingSources: MissingSource[] = [];
  const blockId = `${messageId}-proposal-0`;
  const resolved = resolveCardSource(card, language);
  if (!resolved.ok) {
    missingSources.push({ blockId, rawId: resolved.rawId, reason: resolved.reason });
    return { messageId, proposal: null, citations: [], missingSources };
  }
  const summaryBlockId = `${blockId}-summary`;
  const citationNumber = registry.register(resolved.source, summaryBlockId);
  const items = adaptItems(resolved.card.items, blockId, resolved.source, registry);
  return {
    messageId,
    proposal: {
      blockId,
      card: resolved.card,
      source: resolved.source,
      citationNumber,
      summaryBlockId,
      items,
    },
    citations: registry.list,
    missingSources,
  };
}

export function citationAccessibleName(number: number, source: SourceReference, language: Language): string {
  return language === "ms"
    ? `Sumber ${number}, peta ${source.mapId}, halaman PDF ${source.pdfPage}`
    : `Source ${number}, map ${source.mapId}, PDF page ${source.pdfPage}`;
}

export function missingSourceMessage(language: Language): string {
  return MISSING_SOURCE_COPY[language];
}
