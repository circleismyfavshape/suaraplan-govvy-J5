import type { Send } from "../lib/plan";
export function Hero({ send }: { send: Send }) {
  return (
    <header className="band" id="top">
      <div className="wrap hero">
        <h1>
          The plan is 164 pages. <span>Your voice belongs on one of them.</span>
        </h1>
        <p className="lede">
          MBPJ is replanning Seksyen 19, 51 and 51A in Petaling Jaya: new zoning, road upgrades,
          public wifi, parks, and development around the stations. SuaraPlan shows you what's
          proposed, answers your question with the council's own map and page, and lets the council
          see where residents are speaking up.
        </p>
        <form
          className="hero-ask"
          id="hero-form"
          onSubmit={(e) => {
            e.preventDefault();
            const box = e.currentTarget.querySelector("input")!;
            send(box.value);
            box.value = "";
          }}
        >
          <label htmlFor="hero-input">Ask about the plan, in English or BM</label>
          <div className="hero-box">
            <input
              id="hero-input"
              type="text"
              maxLength={4000}
              autoComplete="off"
              placeholder="e.g. Taman permainan di Jalan 19/9 akan dibaiki ke?"
            />
            <button className="button yellow" type="submit">
              Ask
            </button>
          </div>
          <div className="hero-try" id="hero-try">
            <span>Or try</span>
            <button
              type="button"
              onClick={() => send("Taman permainan di Jalan 19/9 akan dibaiki ke?")}
              lang="ms"
            >
              Taman permainan Jalan 19/9
            </button>
            <button
              type="button"
              onClick={() => send("What is planned around the LRT Asia Jaya station?")}
            >
              Around LRT Asia Jaya
            </button>
            <button type="button" onClick={() => send("Is the Smart Tunnel still in the plan?")}>
              The Smart Tunnel
            </button>
          </div>
        </form>
        <div className="hero-actions">
          <a className="button ghost" href="#explore">
            See the plan in 3D
          </a>
          <a className="text-link" href="#council">
            See what residents are asking
          </a>
        </div>
        <p className="closed-note">
          <b>Historical example.</b> MBPJ's public consultation on this draft ran from 26 Sep to 27
          Oct 2025 and is closed.{" "}
          <span lang="ms">Contoh sejarah: konsultasi ini telah ditutup.</span>
        </p>
      </div>
    </header>
  );
}
export function Examples({ send }: { send: Send }) {
  return (
    <section className="examples" id="examples" aria-labelledby="examples-title">
      <h3 id="examples-title">Try one of these</h3>
      <div>
        <button
          className="chip"
          type="button"
          data-theme="roads"
          style={{ "--c": "var(--t-roads)" } as React.CSSProperties}
          onClick={() =>
            send(
              "Is the council planning to widen Jalan 51A/225 and change the traffic lights there?",
            )
          }
        >
          <i></i>Widening Jalan 51A/225
        </button>
        <button
          className="chip"
          type="button"
          data-theme="roads"
          style={{ "--c": "var(--t-roads)" } as React.CSSProperties}
          onClick={() => send("Saya dengar jalan dekat Seksyen 51A akan berubah.")}
          lang="ms"
        >
          <i></i>Jalan dekat 51A akan berubah? <small lang="en">BM</small>
        </button>
        <button
          className="chip"
          type="button"
          data-theme="roads"
          style={{ "--c": "var(--t-roads)" } as React.CSSProperties}
          onClick={() =>
            send("Ada plan nak buat new road dari Seksyen 51A terus masuk Federal Highway ke?")
          }
        >
          <i></i>New road to the Federal Highway <small>Manglish</small>
        </button>
        <button
          className="chip"
          type="button"
          data-theme="wifi"
          style={{ "--c": "var(--t-wifi)" } as React.CSSProperties}
          onClick={() => send("Will there be free public wifi in Section 19?")}
        >
          <i></i>Public wifi in Section 19
        </button>
        <button
          className="chip"
          type="button"
          data-theme="parks"
          style={{ "--c": "var(--t-parks)" } as React.CSSProperties}
          onClick={() => send("Taman permainan di Jalan 19/9 akan dibaiki ke?")}
          lang="ms"
        >
          <i></i>Taman permainan Jalan 19/9 <small lang="en">BM</small>
        </button>
        <button
          className="chip"
          type="button"
          data-theme="economy"
          style={{ "--c": "var(--t-economy)" } as React.CSSProperties}
          onClick={() => send("What is planned around the LRT Asia Jaya station?")}
        >
          <i></i>Around LRT Asia Jaya
        </button>
        <button
          className="chip"
          type="button"
          onClick={() => send("Is the Smart Tunnel still in the plan?")}
        >
          The Smart Tunnel
        </button>
      </div>
    </section>
  );
}
