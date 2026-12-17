import type { Browse, Send } from "../lib/plan";
import { plan, colour, themeName } from "../lib/plan";
import { useProfile } from "@/components/suaraplan/resident/profile";

export function ResidentIntro() {
  const profile = useProfile();
  const section = profile?.section ?? "Seksyen 19";
  return (
    <header className="r-hero" id="top">
      <div className="wrap">
        {profile && <p className="r-hello">Selamat datang, {profile.firstName}.</p>}
        <h1>What&apos;s planned for {section}?</h1>
        <p className="lede">
          Ask about MBPJ&apos;s draft plan and see the proposal map and page behind each answer.
        </p>
        <p className="closed-note">
          <b>Historical example.</b> MBPJ&apos;s public consultation on this draft ran from 26 Sep to 27 Oct 2025 and is closed.{" "}
          <span lang="ms">Contoh sejarah: konsultasi ini telah ditutup.</span>
        </p>
      </div>
    </header>
  );
}

export function LocalMaps({ browse }: { browse: Browse }) {
  const section = useProfile()?.section ?? "Seksyen 19";
  const mine = plan.figures.filter((f) => f.area === section);
  const shared = plan.figures.filter((f) => f.area.startsWith("Kawasan"));
  return (
    <section className="resident-maps" id="proposal-maps" aria-labelledby="proposal-maps-title">
      <div className="wrap">
        <h2 className="section-title" id="proposal-maps-title">Proposal maps for {section}</h2>
        <p className="section-lede">Open a map to see its proposal and the original page.</p>
        <div className="r-maps" aria-label={`Maps for ${section}`}>
          {mine.concat(shared).map((f) => (
            <button key={f.id} type="button" className="r-map" style={colour(f.theme)} onClick={() => browse(f)}>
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
      </div>
    </section>
  );
}
export function Examples({ send }: { send: Send }) {
  return (
    <section className="examples" id="examples" aria-labelledby="examples-title">
      <h4 id="examples-title">Suggested questions</h4>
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
