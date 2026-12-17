import { AccountGate } from "@/components/suaraplan/account-gate";
import type { Metadata } from "next";
import { CouncilApp } from "@/components/suaraplan/council/council-app";

export const metadata: Metadata = {
  title: "Council view | SuaraPlan by Govvy",
  description: "What Petaling Jaya residents are raising about MBPJ's draft plan for Seksyen 19, 51 and 51A, from anonymous counts.",
};

export default function CouncilPage() {
  return (
    <AccountGate role="officer">
      <CouncilApp />
    </AccountGate>
  );
}
