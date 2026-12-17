import type { Browse, Send } from "../lib/plan";
import { plan, colour, themeName } from "../lib/plan";
import { useProfile } from "@/components/suaraplan/resident/profile";

/** The signed-in resident's starting point: a greeting, the ask box, and the maps for their own section first. */
export function Hero({ send, browse }: { send: Send; browse: Browse }) {
  const profile = useProfile();
  const section = profile?.section === "Other" ? "the plan area" : profile?.section ?? "Seksyen 19";
  const mine = plan.figures.filter((f) => f.area === section);
  const shared = plan.figures.filter((f) => f.area.startsWith("Kawasan"));
  return (
    <header className="r-hero" id="top">
      <div className="wrap">
        <p className="r-hello">
          Selamat datang{profile ? `, ${profile.firstName}` : ""}. <span>{profile?.role === "demo" ? "Demo" : "Email verified"} · {section}</span>
        </p>
        <h1>What&apos;s planned for {section}?</h1>
        <p className="lede">
          {profile?.section === "Other" ? "Explore all 18 proposal maps." : `MBPJ’s draft plan has ${mine.length} maps for ${section} and ${shared.length} for the whole area.`} Ask about anything in it, in BM or
          English, and you&apos;ll get the council&apos;s own map and page.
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
          <label className="visually-hidden" htmlFor="hero-input">Ask about the plan, in English or BM</label>
          <div className="hero-box">
            <input id="hero-input" type="text" maxLength={4000} autoComplete="off" placeholder="e.g. Taman permainan di Jalan 19/9 akan dibaiki ke?" />
            <button className="button yellow" type="submit">Ask</button>
          </div>
        </form>
        <div className="r-maps" aria-label={`Maps for ${section}`}>
          {mine.concat(shared).map((f, i) => (
            <button key={f.id} type="button" className="r-map" style={{ ...colour(f.theme), animationDelay: `${i * 60}ms` }} onClick={() => browse(f)}>
              <img src={"/" + f.image_preview} alt="" loading="lazy" />
              <span className="r-map-meta">
                <i />
                {themeName(f.theme)} <small>Rajah {f.id}, page {f.pdf_page}</small>
              </span>
              <b>{f.summary_en}</b>
              {f.area !== section && <small className="r-map-area">Whole plan area</small>}
            </button>
          ))}
        </div>
        <p className="closed-note">
          <b>Historical example.</b> MBPJ&apos;s public consultation on this draft ran from 26 Sep to 27 Oct 2025 and is closed.{" "}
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
