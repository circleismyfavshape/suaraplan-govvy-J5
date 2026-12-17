import { ResumeSession } from "@/components/suaraplan/account-gate";
import type { Metadata } from "next";
import { SignInPanel } from "@/components/suaraplan/sign-in-panel";
import { BrandMark } from "@/components/suaraplan/brand-mark";
import styles from "../../sign-in/sign-in.module.css";

export const metadata: Metadata = { robots: { index: false, follow: false }, title: "Council sign-in | SuaraPlan by Govvy" };

export default function SignInPage() {
  return (
    <main className={styles.page}>
      <a className={styles.brand} href="/"><BrandMark size={24} />SuaraPlan</a>
      <ResumeSession officer />
      <SignInPanel officer />
      <p className={styles.note}>SuaraPlan by Govvy. Independent of MBPJ.<br /><a href="/privacy">Privacy policy</a> · <a href="/terms">Terms of service</a></p>
    </main>
  );
}
