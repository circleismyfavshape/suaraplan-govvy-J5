import type { Metadata, Viewport } from "next";
import { ThemeScript, themeColor } from "@/components/suaraplan/theme/theme-script";
import type { ReactNode } from "react";
import "@fontsource-variable/geist";
import "@fontsource-variable/inter";
import "@/components/arc/foundation.css";
import "./arc.css";

// Root layout for pages built on Arc UI: the landing page at / and /sign-in. The resident app at /ask keeps its own root layout.
const title = "SuaraPlan by Govvy";
const site = process.env.SUARAPLAN_SITE_URL || "https://d3b0vix8fuzkad.cloudfront.net/";

export const metadata: Metadata = {
  title,
  metadataBase: new URL(site),
  description:
    "Understand MBPJ's draft plan for Seksyen 19, 51 and 51A. Ask in Bahasa Melayu or English and get a plain answer with the council's own map and page.",
  openGraph: {
    title,
    type: "website",
    url: site,
    description: "The plan is 164 pages. Your voice belongs on one of them.",
    images: [{ url: "/images/og-card.png", width: 1200, height: 630, alt: "SuaraPlan: the plan is 164 pages, your voice belongs on one of them." }],
  },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = { themeColor };

// Comfortable density: Arc's larger type and spacing scale, so long plain-language text stays easy to read.
export default function ArcLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-accent="blue" data-arc-density="comfortable" suppressHydrationWarning>
      <head><ThemeScript /></head>
      <body>{children}</body>
    </html>
  );
}
