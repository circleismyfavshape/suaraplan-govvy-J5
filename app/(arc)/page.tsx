import { BookOpenCheck, EyeOff, Landmark } from "lucide-react";
import { SiteHeader } from "@/components/arc/blocks/site-header/site-header";
import { StatsBand } from "@/components/arc/blocks/stats-band/stats-band";
import { CtaSection } from "@/components/arc/blocks/cta-section/cta-section";
import { SiteFooter } from "@/components/arc/blocks/site-footer/site-footer";
import { InViewTitle } from "@/components/arc/in-view-title/in-view-title";
import { PlanStory } from "@/components/suaraplan/plan-story";
import { SidesPreview } from "@/components/suaraplan/sides-preview";
import { BrandMark } from "@/components/suaraplan/brand-mark";
import { figures, planDocument, sections } from "@/components/suaraplan/plan-records";
import styles from "./landing.module.css";

const steps = [
  { title: "Ask", text: "Type or speak a question about a road, a park or a piece of land, in Bahasa Melayu or English." },
  { title: "Find", text: `SuaraPlan matches it to one of the ${figures.length} maps in the draft plan.` },
  { title: "Explain", text: "You get a short answer in plain words, with the council's own map and the page it is on." },
  { title: "Count", text: "Your topic is added to an anonymous count, so the council can see what residents care about." },
];

const promises = [
  { icon: BookOpenCheck, title: "Answers you can check", text: "Every map, caption and page number comes from a checked copy of the draft plan, never from the AI." },
  { icon: EyeOff, title: "Nothing about you is kept", text: "Residents never sign in. SuaraPlan only counts topics. It does not store your name or your words." },
  { icon: Landmark, title: "The council decides", text: "SuaraPlan helps you understand the draft. Give formal feedback through MBPJ's own consultation." },
];

export default function LandingPage() {
  return (
    <>
      <SiteHeader
        variant="simple"
        brand={{ name: "SuaraPlan", href: "/", mark: <BrandMark className={styles.headerMark} /> }}
        items={[
          { value: "how", label: "How it works", href: "#how" },
          { value: "sides", label: "Residents and council", href: "#sides" },
          { value: "trust", label: "Why trust it", href: "#trust" },
        ]}
        secondaryAction={{ label: "Council sign in", href: "/sign-in" }}
        primaryAction={{ label: "Ask a question", href: "/ask" }}
        label="SuaraPlan"
      />

      <main>
        <PlanStory />

        <StatsBand
          layout="divided"
          className={styles.stats}
          stats={[
            { value: planDocument.pages, label: "Pages in the draft plan", detail: "Read so you don't have to" },
            { value: figures.length, label: "Maps you can ask about", detail: "Each one checked against the PDF" },
            { value: sections.length, label: "Sections covered", detail: sections.join(", ") },
            { value: 2, label: "Languages", detail: "Bahasa Melayu and English" },
          ]}
        />

        <section id="how" className={styles.section}>
          <div className={styles.sectionHead}>
            <InViewTitle text="How it works" />
            <p>Four steps, from your question to the council&apos;s map.</p>
          </div>
          <ol className={styles.steps}>
            {steps.map((step, index) => (
              <li key={step.title}>
                <span className={styles.stepNumber} aria-hidden="true">{index + 1}</span>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="sides" className={`${styles.section} ${styles.sides}`}>
          <div className={styles.sectionHead}>
            <InViewTitle text="Built for both sides of the consultation" />
            <p>Residents get answers they can trust. The planning team sees what the neighbourhood is asking about.</p>
          </div>
          <SidesPreview />
        </section>

        <section id="trust" className={styles.section}>
          <div className={styles.sectionHead}>
            <InViewTitle text="Why you can trust the answers" />
          </div>
          <ul className={styles.promises}>
            {promises.map(({ icon: Icon, title, text }) => (
              <li key={title}>
                <Icon className={styles.promiseIcon} size={22} aria-hidden="true" />
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ul>
        </section>

        <CtaSection
          variant="centered"
          className={styles.cta}
          title="Have a question about your neighbourhood?"
          description="Ask about a road, a park or the lot next door. SuaraPlan shows you the council's own map."
          primaryAction={{ label: "Ask a question", href: "/ask" }}
          secondaryAction={{ label: "Council sign in", href: "/sign-in" }}
          note="Free, and no account needed"
          faces={[]}
        />
      </main>

      <SiteFooter
        variant="minimal"
        brand={{ name: "SuaraPlan", href: "/", mark: <BrandMark /> }}
        links={[
          { label: "Ask a question", href: "/ask" },
          { label: "Council sign in", href: "/sign-in" },
          { label: "Read the draft plan", href: planDocument.pdf, external: true },
        ]}
        legal={[]}
        socials={[]}
        newsletter={null}
        status={null}
        tagline="A Govvy demo for AWS CendekiAwan 2026. Not an official MBPJ service."
      />
    </>
  );
}
