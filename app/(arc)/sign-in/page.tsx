import { ResumeSession } from "@/components/suaraplan/account-gate";
import type { Metadata } from "next";
import { SignInPanel } from "@/components/suaraplan/sign-in-panel";
import { BrandMark } from "@/components/suaraplan/brand-mark";
import styles from "./sign-in.module.css";

export const metadata: Metadata = { title: "Sign in | SuaraPlan by Govvy" };

export default function SignInPage() {
  return (
    <main className={styles.page}>
      <a className={styles.brand} href="/"><BrandMark size={24} />SuaraPlan</a>
      <ResumeSession />
      <SignInPanel />
      <p className={styles.note}>SuaraPlan by Govvy. Independent of MBPJ.<br /><a href="/privacy">Privacy policy</a> · <a href="/terms">Terms of service</a></p>
    </main>
  );
}
