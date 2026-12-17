import { SiteHeader } from "@/components/arc/blocks/site-header/site-header";
import { SiteFooter } from "@/components/arc/blocks/site-footer/site-footer";
import { PlanStory } from "@/components/suaraplan/plan-story";
import { BrandMark } from "@/components/suaraplan/brand-mark";
import { Closing, CouncilReveal, MapWall, ResidentBento, TrustStatement } from "@/components/suaraplan/landing/sections";
import { FlyOver } from "@/components/suaraplan/landing/fly-over";
import { planDocument } from "@/components/suaraplan/plan-records";
import { ThemeSwitch } from "@/components/suaraplan/theme/theme-switch";
import styles from "./landing.module.css";

export default function LandingPage() {
  return (
    <>
      <SiteHeader
        variant="simple"
        brand={{ name: "SuaraPlan", href: "/", mark: <BrandMark className={styles.headerMark} /> }}
        items={[
          { value: "maps", label: "The maps", href: "#maps" },
          { value: "flyover", label: "Fly-over", href: "#flyover" },
          { value: "residents", label: "For residents", href: "#residents" },
          { value: "council", label: "For the council", href: "#council" },
          { value: "trust", label: "Why trust it", href: "#trust" },
        ]}
        secondaryAction={{ label: "Sign in", href: "/sign-in" }}
        primaryAction={{ label: "Join as a resident", href: "/join" }}
        accessory={<ThemeSwitch />}
        label="SuaraPlan"
      />

      <main>
        {/* The folder opens the plan; each section after it shows one idea with the plan's own material. */}
        <PlanStory />
        <MapWall />
        <FlyOver />
        <ResidentBento />
        <CouncilReveal />
        <TrustStatement />
        <Closing />
      </main>

      <SiteFooter
        variant="minimal"
        brand={{ name: "SuaraPlan", href: "/", mark: <BrandMark /> }}
        links={[
          { label: "Join as a resident", href: "/join" },
          { label: "Resident sign-in", href: "/sign-in" },
          { label: "Read the draft plan", href: planDocument.pdf, external: true },
        ]}
        legal={[{ label: "Privacy policy", href: "/privacy" }, { label: "Terms of service", href: "/terms" }]}
        socials={[]}
        newsletter={null}
        status={null}
        accessory={<ThemeSwitch />}
        tagline="SuaraPlan by Govvy. Not an official MBPJ service."
      />
    </>
  );
}
