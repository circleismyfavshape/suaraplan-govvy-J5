import type { ReactNode } from "react";
import { BrandMark } from "../brand-mark";
import { ThemeSwitch } from "../theme/theme-switch";
import styles from "./legal.module.css";

export const CONTACT = "privacy@suaraplan.com";
export const UPDATED = { en: "17 December 2026", ms: "17 Disember 2026" };

/** One legal notice in English, followed by the same notice in Bahasa Malaysia, as the PDPA asks. */
export function LegalPage({ other, en, ms }: { other: { href: string; label: string }; en: ReactNode; ms: ReactNode }) {
  return (
    <main className={styles.page}>
      <nav className={styles.top} aria-label="SuaraPlan">
        <a className={styles.brand} href="/"><BrandMark size={22} />SuaraPlan</a>
        <div className={styles.languages}>
          <a href="#en" lang="en">English</a>
          <a href="#ms" lang="ms">Bahasa Malaysia</a>
          <ThemeSwitch />
        </div>
      </nav>
      <article className={styles.doc}>
        <section id="en" lang="en">{en}</section>
        <section id="ms" lang="ms">{ms}</section>
      </article>
      <p className={styles.foot}>
        SuaraPlan by Govvy. Independent of MBPJ. <a href={other.href}>{other.label}</a> · <a href="/">Home</a>
      </p>
    </main>
  );
}

export const legal = styles;

export function Contact() {
  return <a href={`mailto:${CONTACT}`}>{CONTACT}</a>;
}
