import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/geist";
import "@fontsource-variable/inter";
import "@/components/arc/foundation.css";
import "./arc.css";

// Root layout for pages built on Arc UI. The resident app keeps its own root layout in app/(resident).
export const metadata: Metadata = {
  title: "SuaraPlan by Govvy",
  description:
    "Ask the draft special area plan for Seksyen 19, 51 and 51A, Petaling Jaya, in Bahasa Melayu or English, and get the map and the page it comes from.",
  robots: { index: false },
};

export const viewport: Viewport = { themeColor: "#ffffff" };

export default function ArcLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-accent="blue">
      <body>{children}</body>
    </html>
  );
}
