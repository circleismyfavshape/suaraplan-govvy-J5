import type { Browse } from "../lib/plan";
import { plan, colour, isWholeArea, themeName } from "../lib/plan";
import SegmentedControl from "@/components/arc/segmented-control/segmented-control";
import { SECTIONS, useProfile, type Section } from "@/components/suaraplan/resident/profile";

export function ResidentIntro() {
  const profile = useProfile();
  const section = profile?.section === "Other" ? "the plan area" : profile?.section ?? "Seksyen 19";
  return (
    <header className="r-hero" id="top">
      <div className="wrap">
        <p className="r-hello">
          Selamat datang{profile ? `, ${profile.firstName}` : ""}. <span>{profile?.role === "demo" ? "Demo" : "Email verified"} · {section}</span>
        </p>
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

export type MapSection = Exclude<Section, "Other"> | "all";
const MAP_SECTIONS: { value: MapSection; label: string }[] = [
  ...SECTIONS.filter((s): s is Exclude<Section, "Other"> => s !== "Other").map((s) => ({ value: s, label: s })),
  { value: "all", label: "All maps" },
];
const isMapSection = (value: string): value is MapSection => MAP_SECTIONS.some((option) => option.value === value);
export const defaultMapSection = (section?: Section): MapSection =>
  section === "Other" ? "all" : section ?? "Seksyen 19";

export function LocalMaps({ browse, section, setSection }: {
  browse: Browse;
  section: MapSection;
  setSection: (section: MapSection) => void;
}) {
  const place = section === "all" ? "the plan area" : section;
  const maps = section === "all"
    ? plan.figures
    : plan.figures.filter((f) => f.area === section).concat(plan.figures.filter(isWholeArea));
  return (
    <section className="resident-maps" id="proposal-maps" aria-labelledby="proposal-maps-title">
      <div className="wrap">
        <h2 className="section-title" id="proposal-maps-title">Proposal maps for {place}</h2>
        <p className="section-lede">Open a map to see its proposal and the original page, then ask about it.</p>
        <SegmentedControl
          className="r-sections"
          label="Section"
          options={MAP_SECTIONS}
          value={section}
          onValueChange={(value) => { if (isMapSection(value)) setSection(value); }}
        />
        <div className="r-maps" aria-label={`Maps for ${place}`}>
          {maps.map((f) => (
            <button key={f.id} type="button" className="r-map" style={colour(f.theme)} onClick={() => browse(f)}>
              <img src={"/" + f.image_preview} alt="" loading="lazy" />
              <span className="r-map-meta">
                <i />
                {themeName(f.theme)} <small>Rajah {f.id}, page {f.pdf_page}</small>
              </span>
              <b>{f.summary_en}</b>
              {f.area !== section && (
                <small className="r-map-area">{isWholeArea(f) ? "Whole plan area" : f.area}</small>
              )}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
const starters: Record<Section, { text: string; lang?: "ms" }[]> = {
  "Seksyen 19": [
    { text: "What road upgrades are proposed for Seksyen 19?" },
    { text: "Adakah taman permainan di Jalan 19/9 akan dibaiki?", lang: "ms" },
    { text: "Where would public Wi-Fi be available in Seksyen 19?" },
  ],
  "Seksyen 51": [
    { text: "Where does the plan propose new roads in Seksyen 51?" },
    { text: "Apakah cadangan guna tanah untuk Seksyen 51?", lang: "ms" },
    { text: "Where would public Wi-Fi be available in Seksyen 51?" },
  ],
  "Seksyen 51A": [
    { text: "Will Jalan 51A/225 be widened?" },
    { text: "Apakah cadangan untuk taman permainan di Seksyen 51A?", lang: "ms" },
    { text: "Where does the plan propose new roads in Seksyen 51A?" },
  ],
  // Residents outside the three sections see one starter from across the plan area.
  Other: [
    { text: "What road upgrades are proposed for Seksyen 19?" },
    { text: "Adakah taman permainan di Jalan 19/9 akan dibaiki?", lang: "ms" },
    { text: "Where does the plan propose new roads in Seksyen 51A?" },
  ],
};

export function Examples({ select }: { select: (text: string) => void }) {
  const section = useProfile()?.section ?? "Seksyen 19";
  return (
    <ul className="examples" aria-label={`Suggested questions for ${section === "Other" ? "the plan area" : section}`}>
      {starters[section].map(({ text, lang }) => (
        <li key={text}>
          <button type="button" lang={lang} onClick={() => select(text)}>
            {text}
          </button>
        </li>
      ))}
    </ul>
  );
}
