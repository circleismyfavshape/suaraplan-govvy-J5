import { BrandMark } from "@/components/suaraplan/brand-mark";
import { Badge } from "@/components/arc/badge/badge";
import { Button } from "@/components/arc/button/button";
import { isOfficialUrl } from "@/components/suaraplan/plan-records";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { sendFeedback } from "../lib/api";
import {
  adaptBrowse,
  adaptReply,
  missingSourceMessage,
  type AdaptedItem,
  type AdaptedProposal,
  type SourceReference,
} from "../lib/citations";
import { colour, type Card, type Draft, type Language, type Reply, type Send, type Stance } from "../lib/plan";
import { copyText, DRAFT_TEXT, draftRows, draftText, WORDS } from "../lib/words";
import { CitationMarker } from "./citations";
import type { SourcePanelTab } from "./source-panel";

type Actions = {
  send: Send;
  view: (card: Card) => void;
  draft: (value: Draft) => void;
  inspectSource?: (
    source: SourceReference,
    card: Card,
    language: Language,
    tab: SourcePanelTab,
    trigger: HTMLElement | null,
    options?: { fromExplain?: boolean; concern?: string },
  ) => void;
  activeSourceKey?: string;
};
type Content = { language: Language; concern: string; actions: Actions };

function FollowUps({
  card,
  language,
  send,
  disabled,
}: {
  card: Card;
  language: Language;
  send: Send;
  disabled?: boolean;
}) {
  const w = WORDS[language];
  const asks =
    language === "ms"
      ? [
          [
            w.explain,
            "Terangkan peta " +
              card.id +
              " (halaman " +
              card.pdf_page +
              ") dalam bahasa mudah. Apa sebenarnya yang dicadangkan?",
          ],
          [
            w.when,
            "Untuk peta " +
              card.id +
              ": adakah pelan menyatakan bila ia akan berlaku, atau berapa kosnya?",
          ],
        ]
      : [
          [
            w.explain,
            "Explain map " +
              card.id +
              " (page " +
              card.pdf_page +
              ") in simple English. What exactly are they proposing?",
          ],
          [
            w.when,
            "For map " +
              card.id +
              ": does the plan say when it would happen, or how much it would cost?",
          ],
        ];
  return (
    <div className="next">
      <span>{w.next}</span>
      {asks.map(([label, text]) => (
        <button key={label} type="button" disabled={disabled} onClick={() => send(text, label, true, "explain")}>
          {label}
        </button>
      ))}
    </div>
  );
}

function RoadItems({
  items,
  itemsLabel,
  source,
  language,
  activeSourceKey,
  onOpenSource,
}: {
  items: AdaptedItem[];
  itemsLabel?: string;
  source: SourceReference;
  language: Language;
  activeSourceKey?: string;
  onOpenSource: (source: SourceReference, trigger: HTMLButtonElement | null) => void;
}) {
  const w = WORDS[language];
  const listed = [];
  const facts = [];
  for (const item of items) {
    if (!item.isFact && item.code) {
      listed.push(
        <li key={item.blockId}>
          <b>{item.code}</b>
          <span>
            {item.text}
            <CitationMarker
              number={item.citationNumber}
              source={source}
              language={language}
              active={activeSourceKey === source.key}
              onOpen={onOpenSource}
            />
          </span>
        </li>,
      );
    } else {
      facts.push(
        <p key={item.blockId} className="fact">
          {item.text}
          <CitationMarker
            number={item.citationNumber}
            source={source}
            language={language}
            active={activeSourceKey === source.key}
            onOpen={onOpenSource}
          />
        </p>,
      );
    }
  }
  return (
    <>
      <p className="items-title">
        {itemsLabel || w.items} ({listed.length})
      </p>
      <ul className="items">{listed.slice(0, 4)}</ul>
      {listed.length > 4 && (
        <details className="items-more">
          <summary>{w.more.replace("{n}", String(listed.length))}</summary>
          <ul className="items">{listed.slice(4)}</ul>
        </details>
      )}
      {facts}
    </>
  );
}

export function Sheet({
  card,
  proposal,
  language,
  concern,
  actions,
  followUps = true,
  busy = false,
}: Content & { card: Card; proposal?: AdaptedProposal; followUps?: boolean; busy?: boolean }) {
  const w = WORDS[language];
  const fallbackAdapted = useMemo(
    () => (proposal ? null : adaptBrowse(card, `browse-${card.id}`, language)),
    [proposal, card, language],
  );
  const resolved = proposal ?? fallbackAdapted?.proposal ?? null;
  if (!resolved) {
    return (
      <div className="missing-source">
        <p role="status">{missingSourceMessage(language)}</p>
      </div>
    );
  }
  const resolvedCard = resolved.card;
  const openSource = (source: SourceReference, trigger: HTMLButtonElement | null) => {
    if (actions.inspectSource) {
      actions.inspectSource(source, resolvedCard, language, "details", trigger, { concern });
    } else {
      actions.view(resolvedCard);
    }
  };
  return (
    <article
      className={["B1.4", "B1.5"].includes(resolvedCard.id) ? "sheet dashed" : "sheet"}
      style={colour(resolvedCard.theme)}
    >
      <div className="sheet-head">
        <span className="topic">
          <i />
          {resolvedCard.theme_label}
          <span>{resolvedCard.area}</span>
        </span>
        <span className="page-tab">
          {language === "ms"
            ? `Halaman ${resolvedCard.pdf_page} / ${resolvedCard.page_count}`
            : `Page ${resolvedCard.pdf_page} of ${resolvedCard.page_count}`}
        </span>
      </div>
      <div
        className="locator"
        style={{ "--p": resolvedCard.pdf_page, "--n": resolvedCard.page_count } as React.CSSProperties}
        aria-hidden="true"
      >
        <span />
      </div>
      <div className="cited-heading">
        <h3>{resolvedCard.summary}</h3>
        <CitationMarker
          number={resolved.citationNumber}
          source={resolved.source}
          language={language}
          active={actions.activeSourceKey === resolved.source.key}
          onOpen={openSource}
        />
      </div>
      {resolvedCard.reason && (
        <p className="why">
          <b>{w.why}: </b>
          {resolvedCard.reason}
        </p>
      )}
      {resolvedCard.difference && (
        <p className="why">
          <b>
            {resolvedCard.difference_label || (language === "ms" ? "Bezanya" : "How it differs")}:{" "}
          </b>
          {resolvedCard.difference}
        </p>
      )}
      {!!resolved.items.length && (
        <RoadItems
          items={resolved.items}
          itemsLabel={resolvedCard.items_label}
          source={resolved.source}
          language={language}
          activeSourceKey={actions.activeSourceKey}
          onOpenSource={openSource}
        />
      )}
      <button
        type="button"
        className="map-button"
        aria-label={w.zoom + ": " + resolvedCard.caption}
        onClick={() => actions.view(resolvedCard)}
      >
        <img
          src={resolvedCard.image_preview}
          alt={resolvedCard.image_alt}
          onLoad={(e) => e.currentTarget.classList.add("ready")}
        />
        <span>{w.zoom}</span>
      </button>
      <p className="caption-line">
        <b>{w.caption}: </b>
        <span lang="ms">{resolvedCard.caption}</span>
      </p>
      {isOfficialUrl(resolvedCard.page_link) && (
        <>
          <div className="sheet-actions">
            <a className="button primary" href={resolvedCard.page_link} target="_blank" rel="noopener noreferrer">
              {resolvedCard.link_label}
            </a>
            <button
              type="button"
              className="button"
              onClick={() => actions.draft({ card: resolvedCard, language, concern })}
            >
              {DRAFT_TEXT[language].confirm}
            </button>
          </div>
          <p className="fine">
            {resolvedCard.page_line}. {resolvedCard.link_hint}
          </p>
        </>
      )}
      {followUps && <FollowUps card={resolvedCard} language={language} send={actions.send} disabled={busy} />}
    </article>
  );
}

export function Answer({
  reply,
  concern,
  actions,
  active,
  busy = false,
  messageId = "answer",
  onRetry,
}: {
  reply: Reply;
  concern: string;
  actions: Actions;
  active: boolean;
  busy?: boolean;
  messageId?: string;
  onRetry?: () => void;
}) {
  const adapted = useMemo(() => adaptReply(reply, messageId), [reply, messageId]);
  const { language, explain, proposals } = adapted;
  const w = WORDS[language];
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const fallbackField = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setCopyState("idle");
  }, [adapted.copyText]);

  useEffect(() => {
    if (copyState !== "copied") return;
    const timer = setTimeout(() => setCopyState("idle"), 2000);
    return () => clearTimeout(timer);
  }, [copyState]);

  useEffect(() => {
    if (copyState !== "failed") return;
    const field = fallbackField.current;
    if (field) {
      field.focus({ preventScroll: true });
      field.select();
    }
  }, [copyState]);

  const copyStatus =
    copyState === "copied" ? w.copied : copyState === "failed" ? w.nocopy : "";

  return (
    <div className="msg bot" lang={language}>
      <p className="assistant-name">
        <BrandMark size={20} /> SuaraPlan
      </p>
      {adapted.intro.map((block) => (
        <p key={block.blockId}>{block.text}</p>
      ))}
      {explain && (
        <section className="explain" style={colour(explain.source.theme)}>
          <div className="explain-head">
            <p className="label">{explain.label}</p>
            <Badge tone="neutral" size="sm" outline>
              {w.aiExplain}
            </Badge>
          </div>
          <p className="answer">
            {explain.answer}
            <CitationMarker
              number={explain.citationNumber}
              source={explain.source}
              language={language}
              active={actions.activeSourceKey === explain.source.key}
              onOpen={(source, trigger) => {
                if (actions.inspectSource) {
                  actions.inspectSource(source, explain.card, language, "details", trigger, {
                    fromExplain: true,
                    concern,
                  });
                } else {
                  actions.view(explain.card);
                }
              }}
            />
          </p>
          <ul>
            {explain.points.map((point) => (
              <li key={point.blockId}>
                {point.text}
                <CitationMarker
                  number={point.citationNumber}
                  source={explain.source}
                  language={language}
                  active={actions.activeSourceKey === explain.source.key}
                  onOpen={(source, trigger) => {
                    if (actions.inspectSource) {
                      actions.inspectSource(source, explain.card, language, "details", trigger, {
                        fromExplain: true,
                        concern,
                      });
                    } else {
                      actions.view(explain.card);
                    }
                  }}
                />
              </li>
            ))}
          </ul>
          <div className="source">
            <img alt="" src={explain.source.imagePreview} />
            <p>
              <b>
                {w.from}, {w.page} {explain.source.pdfPage}
              </b>
              <span lang="ms">{explain.source.caption}</span>
            </p>
            <button
              type="button"
              className="button"
              onClick={(event) => {
                if (actions.inspectSource) {
                  actions.inspectSource(
                    explain.source,
                    explain.card,
                    language,
                    "map",
                    event.currentTarget,
                    { fromExplain: true, concern },
                  );
                } else {
                  actions.view(explain.card);
                }
              }}
            >
              {w.open}
            </button>
          </div>
          <p className="fine">{explain.note}</p>
          <FollowUps card={explain.card} language={language} send={actions.send} disabled={busy} />
        </section>
      )}
      {proposals.map((proposal) => (
        <Sheet
          key={proposal.blockId}
          proposal={proposal}
          card={proposal.card}
          language={language}
          concern={concern}
          actions={actions}
          busy={busy}
          followUps={proposals.length === 1}
        />
      ))}
      {adapted.missingSources.length > 0 && (
        <div className="missing-source">
          <p role="status">{missingSourceMessage(language)}</p>
          {onRetry && (
            <Button variant="secondary" size="sm" type="button" disabled={busy} onClick={onRetry}>
              {w.retry}
            </Button>
          )}
        </div>
      )}
      {adapted.question && <p className="question">{adapted.question.text}</p>}
      {!!adapted.options.length && (
        <div className="options">
          {adapted.options.map((option) => (
            <button
              key={option.label}
              type="button"
              disabled={!active || busy}
              onClick={() => actions.send(option.send, undefined, true, "match")}
            >
              {option.label}
            </button>
          ))}
        </div>
      )}
      {adapted.outro.map((block) => (
        <p className="note" key={block.blockId}>
          {block.text}
        </p>
      ))}
      <div className="reply-foot">
        {adapted.historical && <span>{adapted.historical}</span>}
        <button
          type="button"
          className="link-button"
          onClick={() =>
            copyText(adapted.copyText).then(
              () => setCopyState("copied"),
              () => setCopyState("failed"),
            )
          }
        >
          {w.copy}
        </button>
        <span className="copy-status" role="status" aria-live="polite">
          {copyStatus}
        </span>
      </div>
      {copyState === "failed" && (
        <div className="copy-fallback">
          <div className="copy-fallback-head">
            <span>{w.copyFallbackLabel}</span>
            <button type="button" className="link-button" onClick={() => setCopyState("idle")}>
              {w.hide}
            </button>
          </div>
          <textarea
            ref={fallbackField}
            className="copy-fallback-text"
            aria-label={w.copyFallbackLabel}
            readOnly
            rows={Math.min(10, Math.max(4, adapted.copyText.split("\n").length))}
            value={adapted.copyText}
            onFocus={(event) => event.currentTarget.select()}
          />
        </div>
      )}
    </div>
  );
}

export function Feedback({ card, language, concern }: Draft) {
  const t = DRAFT_TEXT[language];
  const [statement, setStatement] = useState(concern);
  const [status, setStatus] = useState("");
  const preview = draftText(card, t, statement);
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    field.current?.focus({ preventScroll: true });
  }, []);
  return (
    <section className="msg draft" id="draft" lang={language}>
      <h2>{t.heading}</h2>
      <p className="hint">{t.closed}</p>
      <dl>
        {draftRows(card, t).map(([name, value]) => (
          <Fragment key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </Fragment>
        ))}
      </dl>
      <label htmlFor="draft-statement">{t.label}</label>
      <textarea
        id="draft-statement"
        ref={field}
        maxLength={4000}
        defaultValue={concern}
        onInput={(e) => {
          setStatement(e.currentTarget.value);
          setStatus("");
        }}
      />
      <p className="hint">{concern && t.prefilled}</p>
      <p className="field">{t.preview}</p>
      <pre>{preview}</pre>
      <button
        className="button primary"
        disabled={!statement.trim()}
        onClick={() =>
          copyText(preview).then(
            () => setStatus(t.copied),
            () => setStatus(t.failed),
          )
        }
      >
        {t.copy}
      </button>
      <p className="hint" role="status">
        {statement.trim() ? status : t.empty}
      </p>
      <CountView id={card.id} language={language} statement={statement} />
    </section>
  );
}

const STANCES: Stance[] = ["concern", "question", "support"];

/** Adds the resident's stance on this map to the council's anonymous counts. Once per draft. */
function CountView({ id, language, statement }: { id: string; language: Language; statement: string }) {
  const t = DRAFT_TEXT[language].count;
  const [stance, setStance] = useState<Stance>();
  const [state, setState] = useState<"idle" | "sending" | "done" | "failed">("idle");
  const [message, setMessage] = useState("");
  async function send() {
    if (!stance) return;
    setState("sending");
    try {
      const result = await sendFeedback({ proposal_id: id, stance, language, statement: statement.trim() });
      setState("done");
      const topic = result.tag_label && result.tag !== "other" ? " " + t.topic + result.tag_label + "." : "";
      setMessage(result.recorded ? t.done + topic : t.preview);
    } catch {
      setState("failed");
      setMessage(t.failed);
    }
  }
  return (
    <fieldset className="count-view" disabled={state === "sending" || state === "done"}>
      <legend>{t.heading}</legend>
      <p className="hint">{t.note}</p>
      <div className="stance-choices">
        {STANCES.map((value) => (
          <label key={value} className={stance === value ? "chosen" : undefined}>
            <input type="radio" name="stance" value={value} checked={stance === value} onChange={() => setStance(value)} />
            {t.stances[value]}
          </label>
        ))}
      </div>
      <button className="button" disabled={!stance} onClick={send}>
        {state === "sending" ? t.sending : t.send}
      </button>
      <p className="hint" role="status">{message}</p>
    </fieldset>
  );
}

export function Viewer({ card, close }: { card: Card; close: () => void }) {
  const viewer = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = viewer.current!;
    if (typeof dialog.showModal === "function") dialog.showModal();
    else {
      window.open(card.image, "_blank", "noopener");
      close();
    }
  }, [card, close]);
  return (
    <dialog
      ref={viewer}
      id="viewer"
      aria-labelledby="viewer-title"
      onClose={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
    >
      <div className="viewer-bar">
        <p id="viewer-title">{card.caption}</p>
        <div>
          <a className="button" id="viewer-full" href={card.image} target="_blank" rel="noopener">
            Full size
          </a>
          <button
            className="button primary"
            id="viewer-close"
            onClick={() => viewer.current?.close()}
          >
            Close
          </button>
        </div>
      </div>
      <div className="viewer-body">
        <img id="viewer-img" src={card.image} alt={card.image_alt} />
      </div>
    </dialog>
  );
}
