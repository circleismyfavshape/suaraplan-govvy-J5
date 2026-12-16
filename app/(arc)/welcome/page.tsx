import { BookOpenCheck, EyeOff, Landmark } from "lucide-react";
import { SiteHeader } from "@/components/arc/blocks/site-header/site-header";
import { StatsBand } from "@/components/arc/blocks/stats-band/stats-band";
import { CtaSection } from "@/components/arc/blocks/cta-section/cta-section";
import { SiteFooter } from "@/components/arc/blocks/site-footer/site-footer";
import { TextReveal } from "@/components/arc/text-reveal/text-reveal";
import { InViewTitle } from "@/components/arc/in-view-title/in-view-title";
import { AnswerDemo } from "@/components/suaraplan/answer-demo";
import { SidesPreview } from "@/components/suaraplan/sides-preview";
import { BrandMark } from "@/components/suaraplan/brand-mark";
import { LinkButton } from "@/components/suaraplan/link-button";
import { figures, planDocument, sections } from "@/components/suaraplan/plan-records";
import styles from "./welcome.module.css";

const steps = [
  { title: "Ask in your own words", text: "Type or speak a question about your street, a park or a road, in Bahasa Melayu or English." },
  { title: "SuaraPlan finds the map", text: `Your question is matched to one of ${figures.length} maps from the draft, each checked against the council's PDF.` },
  { title: "Read it in plain words", text: "Amazon Bedrock explains the map simply. The map, its caption and its page number always come from the checked record." },
  { title: "Your topic is counted", text: "The council sees how many people asked about each topic. Your message itself is never stored." },
];

const promises = [
  { icon: BookOpenCheck, title: "Sources you can check", text: "Every map, caption and page number comes from a checked record of the draft plan. The AI never writes a reference." },
  { icon: EyeOff, title: "Nothing about you is kept", text: "No account, no sign-in for residents. Only an anonymous count of each topic is saved." },
  { icon: Landmark, title: "The council has the final word", text: "SuaraPlan is a demo, not an official MBPJ service. Send formal feedback through the council's own consultation." },
];

export default function WelcomePage() {
  return (
    <>
      <SiteHeader
        variant="simple"
        brand={{ name: "SuaraPlan", href: "/welcome", mark: <BrandMark className={styles.headerMark} /> }}
        items={[
          { value: "how", label: "How it works", href: "#how" },
          { value: "sides", label: "Residents and council", href: "#sides" },
          { value: "trust", label: "Where answers come from", href: "#trust" },
        ]}
        secondaryAction={{ label: "Council sign in", href: "/sign-in" }}
        primaryAction={{ label: "Ask a question", href: "/" }}
        label="SuaraPlan"
      />

      <main>
        <section className={styles.hero}>
          <div className={styles.heroCopy}>
            <p className={styles.kicker}>{planDocument.title}</p>
            <TextReveal as="h1" className={styles.heroTitle} text={"Ask the draft plan anything.\nSee the council's own map."} />
            <p className={styles.heroLede}>
              SuaraPlan reads the {planDocument.pages}-page draft plan for Seksyen 19, 51 and 51A, Petaling Jaya, so you
              don&apos;t have to. Ask a question and get a plain answer with the exact map and page behind it.
            </p>
            <div className={styles.heroActions}>
              <LinkButton href="/" size="lg">Ask a question</LinkButton>
              <LinkButton href="#how" size="lg" variant="secondary">How it works</LinkButton>
            </div>
          </div>
          <div className={styles.heroDemo}>
            <AnswerDemo />
          </div>
        </section>

        <StatsBand
          layout="divided"
          className={styles.stats}
          stats={[
            { value: planDocument.pages, label: "Pages in the draft plan", detail: "Read so residents don't have to" },
            { value: figures.length, label: "Maps with checked records", detail: "Captions and pages verified" },
            { value: sections.length, label: "Sections covered", detail: sections.join(", ") },
            { value: 2, label: "Languages", detail: "Bahasa Melayu and English" },
          ]}
        />

        <section id="how" className={styles.section}>
          <div className={styles.sectionHead}>
            <InViewTitle text="From question to map in four steps" />
            <p>One question, one answer, one map you can check yourself.</p>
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
            <InViewTitle text="One plan, two sides of the consultation" />
            <p>Residents get answers they can trust. The planning team sees what the neighbourhood is asking.</p>
          </div>
          <SidesPreview />
        </section>

        <section id="trust" className={styles.section}>
          <div className={styles.sectionHead}>
            <InViewTitle text="Where every answer comes from" />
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
          title="Read your neighbourhood's plan in your own words"
          description="Ask about a road, a park or the lot next door. SuaraPlan shows you the council's own map."
          primaryAction={{ label: "Ask a question", href: "/" }}
          secondaryAction={{ label: "Council sign in", href: "/sign-in" }}
          note="Free, and no account needed"
          faces={[]}
        />
      </main>

      <SiteFooter
        variant="minimal"
        brand={{ name: "SuaraPlan", href: "/welcome", mark: <BrandMark /> }}
        links={[
          { label: "Ask a question", href: "/" },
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
