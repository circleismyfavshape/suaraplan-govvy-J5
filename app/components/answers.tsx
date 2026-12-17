import { Fragment, useEffect, useRef, useState, type FormEvent } from "react";
import { sendFeedback } from "../lib/api";
import { colour, type Card, type Draft, type FeedbackResult, type Language, type Reply, type Send, type Stance } from "../lib/plan";
import { useProfile } from "@/components/suaraplan/resident/profile";
import { copyText, DRAFT_TEXT, draftRows, draftText, WORDS } from "../lib/words";

type Actions = { send: Send; view: (card: Card) => void; draft: (value: Draft) => void };
type Content = { language: Language; concern: string; actions: Actions };

function FollowUps({ card, language, send }: { card: Card; language: Language; send: Send }) {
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
        <button key={label} onClick={() => send(text, label, true)}>
          {label}
        </button>
      ))}
    </div>
  );
}

function RoadItems({ card, language }: { card: Card; language: Language }) {
  const w = WORDS[language];
  const listed = [],
    facts = [];
  for (const item of card.items ?? []) {
    const row = /^((?:PJ|PS|LB)\d+)\s+(.*)$/.exec(item);
    if (row)
      listed.push(
        <li key={row[1]}>
          <b>{row[1]}</b>
          <span>{row[2]}</span>
        </li>,
      );
    else
      facts.push(
        <p key={item} className="fact">
          {item}
        </p>,
      );
  }
  return (
    <>
      <p className="items-title">
        {card.items_label || w.items} ({listed.length})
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
  language,
  concern,
  actions,
  followUps = true,
}: Content & { card: Card; followUps?: boolean }) {
  const w = WORDS[language];
  return (
    <article
      className={["B1.4", "B1.5"].includes(card.id) ? "sheet dashed" : "sheet"}
      style={colour(card.theme)}
    >
      <div className="sheet-head">
        <span className="topic">
          <i />
          {card.theme_label}
          <span>{card.area}</span>
        </span>
        <span className="page-tab">
          {language === "ms"
            ? `Halaman ${card.pdf_page} / ${card.page_count}`
            : `Page ${card.pdf_page} of ${card.page_count}`}
        </span>
      </div>
      <div
        className="locator"
        style={{ "--p": card.pdf_page, "--n": card.page_count } as React.CSSProperties}
        aria-hidden="true"
      >
        <span />
      </div>
      <h3>{card.summary}</h3>
      {card.reason && (
        <p className="why">
          <b>{w.why}: </b>
          {card.reason}
        </p>
      )}
      {card.difference && (
        <p className="why">
          <b>{card.difference_label}: </b>
          {card.difference}
        </p>
      )}
      {!!card.items?.length && <RoadItems card={card} language={language} />}
      <button
        className="map-button"
        aria-label={w.zoom + ": " + card.caption}
        onClick={() => actions.view(card)}
      >
        <img
          src={card.image_preview}
          alt={card.image_alt}
          onLoad={(e) => e.currentTarget.classList.add("ready")}
        />
        <span>{w.zoom}</span>
      </button>
      <p className="caption-line">
        <b>{w.caption}: </b>
        <span lang="ms">{card.caption}</span>
      </p>
      {card.page_link?.startsWith("https://www.mbpj.gov.my/") && (
        <>
          <div className="sheet-actions">
            <a className="button primary" href={card.page_link} target="_blank" rel="noopener">
              {card.link_label}
            </a>
            <button className="button" onClick={() => actions.draft({ card, language, concern })}>
              {DRAFT_TEXT[language].confirm}
            </button>
          </div>
          <p className="fine">
            {card.page_line}. {card.link_hint}
          </p>
        </>
      )}
      {followUps && <FollowUps card={card} language={language} send={actions.send} />}
    </article>
  );
}

export function Answer({
  reply,
  concern,
  actions,
  active,
}: {
  reply: Reply;
  concern: string;
  actions: Actions;
  active: boolean;
}) {
  const { language, explain, proposals } = reply;
  const w = WORDS[language];
  const [copyLabel, setCopyLabel] = useState(w.copy);
  useEffect(() => {
    if (copyLabel !== w.copied) return;
    const timer = setTimeout(() => setCopyLabel(w.copy), 1500);
    return () => clearTimeout(timer);
  }, [copyLabel, w]);

  return (
    <div className="msg bot" lang={language}>
      {reply.intro.map((line) => (
        <p key={line}>{line}</p>
      ))}
      {explain && (
        <section className="explain" style={colour(explain.source.theme)}>
          <p className="label">{explain.label}</p>
          <p className="answer">{explain.answer}</p>
          <ul>
            {explain.points.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
          <div className="source">
            <img alt="" src={explain.source.image_preview} />
            <p>
              <b>
                {w.from}, {w.page} {explain.source.pdf_page}
              </b>
              <span lang="ms">{explain.source.caption}</span>
            </p>
            <button className="button" onClick={() => actions.view(explain.source)}>
              {w.open}
            </button>
          </div>
          <p className="fine">{explain.note}</p>
          <FollowUps card={explain.source} language={language} send={actions.send} />
        </section>
      )}
      {proposals.map((card) => (
        <Sheet
          key={card.id}
          {...{ card, language, concern, actions }}
          followUps={proposals.length === 1}
        />
      ))}
      {reply.question && <p className="question">{reply.question}</p>}
      {!!reply.options.length && (
        <div className="options">
          {reply.options.map((option) => (
            <button
              key={option.label}
              disabled={!active}
              onClick={() => actions.send(option.send, undefined, true)}
            >
              {option.label}
            </button>
          ))}
        </div>
      )}
      {reply.outro.map((line) => (
        <p className="note" key={line}>
          {line}
        </p>
      ))}
      <div className="reply-foot">
        {reply.historical && <span>{reply.historical}</span>}
        <button
          className="link-button"
          onClick={() =>
            copyText(reply.text).then(
              () => setCopyLabel(w.copied),
              () => setCopyLabel(w.nocopy),
            )
          }
        >
          {copyLabel}
        </button>
      </div>
    </div>
  );
}

const STANCES: Stance[] = ["concern", "question", "support"];

/**
 * The feedback form for one map. It goes to the council view with the resident's section, never their name, MyKad,
 * phone or address; the Lambda also removes numbers like those from the words before saving them. Sent once per form.
 */
export function Feedback({ card, language, concern }: Draft) {
  const t = DRAFT_TEXT[language];
  const profile = useProfile();
  const [stance, setStance] = useState<Stance>();
  const [statement, setStatement] = useState(concern);
  const [state, setState] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  const [result, setResult] = useState<FeedbackResult>();
  const [copyLabel, setCopyLabel] = useState(t.copy);
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    field.current?.focus({ preventScroll: true });
  }, []);
  const ready = Boolean(stance && statement.trim());

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!stance || !ready) return;
    setState("sending");
    try {
      const sent = profile?.role === "demo"
        ? { recorded: false, tag: null, tag_label: null }
        : await sendFeedback({ proposal_id: card.id, stance, language, statement: statement.trim() });
      setResult(sent);
      setState("sent");
    } catch {
      setState("failed");
    }
  }

  return (
    <form className="msg draft" id="draft" lang={language} onSubmit={send}>
      <h2>{t.heading}</h2>
      <p className="hint">{t.privacy}</p>
      <dl>
        {draftRows(card, t).map(([name, value]) => (
          <Fragment key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </Fragment>
        ))}
      </dl>
      <fieldset className="stance-field" disabled={state === "sending" || state === "sent"}>
        <legend>{t.stance}</legend>
        <div className="stance-choices">
          {STANCES.map((value) => (
            <label key={value} className={stance === value ? "chosen" : undefined}>
              <input type="radio" name="stance" value={value} checked={stance === value} onChange={() => setStance(value)} />
              {t.stances[value]}
            </label>
          ))}
        </div>
        <label htmlFor="draft-statement">{t.label}</label>
        <textarea
          id="draft-statement"
          ref={field}
          maxLength={4000}
          defaultValue={concern}
          onInput={(e) => setStatement(e.currentTarget.value)}
        />
        {concern && <p className="hint">{t.prefilled}</p>}
      </fieldset>
      {state === "sent" && result ? (
        <p className="sent" role="status">
          {result.reference ? (
            <>
              {t.sent} <b>{result.reference}</b>.{" "}
              {result.tag_label && result.tag !== "other" && <>{t.filed} {result.tag_label}. </>}
              {t.shown}
            </>
          ) : (
            t.preview
          )}
        </p>
      ) : (
        <div className="draft-actions">
          <button className="button primary" type="submit" disabled={!ready || state === "sending"}>
            {state === "sending" ? t.sending : profile?.role === "demo" ? (language === "ms" ? "Cuba hantar (demo)" : "Practice sending (demo)") : t.send}
          </button>
          <button
            className="link-button"
            type="button"
            disabled={!statement.trim()}
            onClick={() =>
              copyText(draftText(card, t, statement)).then(
                () => setCopyLabel(t.copied),
                () => setCopyLabel(t.nocopy),
              )
            }
          >
            {copyLabel}
          </button>
        </div>
      )}
      <p className="hint" role={state === "failed" ? "alert" : undefined}>
        {state === "failed" ? t.failed : state === "idle" && !ready ? t.needs : ""}
      </p>
      <p className="fine">{t.historical}</p>
    </form>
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
