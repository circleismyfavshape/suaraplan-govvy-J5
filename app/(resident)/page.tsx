import { ResidentApp } from "../components/resident-app";
export default function Home() {
  return (
    <>
      {process.env.STATIC_EXPORT === "1" && <script src="/config.js"></script>}
      <nav className="topbar" aria-label="Main">
        <div className="wrap">
          <a className="brand" href="#top" aria-label="SuaraPlan by Govvy, top of page">
            <svg viewBox="0 0 32 32" aria-hidden="true">
              <rect width="32" height="32" rx="7" fill="#22304D" />
              <rect x="6" y="12" width="3" height="8" rx="1" fill="#F1F3EE" />
              <rect x="11" y="8" width="3" height="16" rx="1" fill="#F1F3EE" />
              <rect x="16" y="4" width="4" height="24" rx="1" fill="#FFD43B" />
              <rect x="22" y="10" width="3" height="12" rx="1" fill="#F1F3EE" />
            </svg>
            <span className="brand-name">SuaraPlan</span>
            <span className="brand-by">
              by <b>Govvy</b>
            </span>
          </a>
          <div className="nav">
            <a href="#explore">See the plan</a>
            <a href="#ask">Ask</a>
            <a href="#council">Council view</a>
            <a className="cta" href="#ask">
              Ask a question
            </a>
          </div>
        </div>
      </nav>

      <ResidentApp />
      <footer>
        <div className="wrap">
          <p>
            A Govvy demo for AWS CendekiAwan 2026. Not an official MBPJ service. Maps, captions and
            page numbers come from checked records of the council's draft plan, not from AI output.
          </p>
          <p lang="ms">
            Demo pertandingan, bukan perkhidmatan rasmi MBPJ. Peta dan rujukan datang daripada rekod
            yang telah disemak, bukan dijana oleh AI.
          </p>
        </div>
      </footer>
    </>
  );
}
