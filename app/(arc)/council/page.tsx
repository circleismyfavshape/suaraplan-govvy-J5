import type { Metadata } from "next";
import { CouncilApp } from "@/components/suaraplan/council/council-app";

export const metadata: Metadata = {
  title: "Council view | SuaraPlan by Govvy",
  description: "What Petaling Jaya residents are raising about MBPJ's draft plan for Seksyen 19, 51 and 51A, from anonymous counts.",
};

export default function CouncilPage() {
  return (
    <>
      {/* The static export reads the API address and usage key from config.js, written at deploy time. */}
      {process.env.STATIC_EXPORT === "1" && <script src="/config.js"></script>}
      <CouncilApp />
    </>
  );
}
