import type { Metadata } from "next";
import { SignInPanel } from "@/components/suaraplan/sign-in-panel";
import { BrandMark } from "@/components/suaraplan/brand-mark";
import styles from "./sign-in.module.css";

export const metadata: Metadata = { title: "Sign in | SuaraPlan by Govvy" };

export default function SignInPage() {
  return (
    <main className={styles.page}>
      <a className={styles.brand} href="/welcome"><BrandMark size={24} />SuaraPlan</a>
      <SignInPanel />
      <p className={styles.note}>A Govvy demo for AWS CendekiAwan 2026. Not an official MBPJ service.</p>
    </main>
  );
}
