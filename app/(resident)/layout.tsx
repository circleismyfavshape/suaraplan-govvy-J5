import type { Metadata, Viewport } from "next";
import "@fontsource/overpass/400.css";
import "@fontsource/overpass/400-italic.css";
import "@fontsource/overpass/600.css";
import "@fontsource/overpass/800.css";
import "@fontsource/overpass/900.css";
import "maplibre-gl/dist/maplibre-gl.css";
import "../globals.css";

const title = "SuaraPlan by Govvy";
const site = process.env.SUARAPLAN_SITE_URL || "https://d3b0vix8fuzkad.cloudfront.net/";
export const metadata: Metadata = {
  title,
  metadataBase: new URL(site),
  description:
    "See MBPJ's draft plan for Seksyen 19, 51 and 51A in 3D, ask about it in English or Bahasa Malaysia, and get the council's own map and page.",
  openGraph: {
    title,
    type: "website",
    url: site,
    description: "The plan is 164 pages. Your voice belongs on one of them.",
    images: [
      {
        url: "/images/og-card.png",
        width: 1200,
        height: 630,
        alt: "SuaraPlan: the plan is 164 pages, your voice belongs on one of them.",
      },
    ],
  },
  twitter: { card: "summary_large_image" },
};
export const viewport: Viewport = { themeColor: "#15213A" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
