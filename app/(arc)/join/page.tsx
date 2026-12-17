import { ResumeSession } from "@/components/suaraplan/account-gate";
import type { Metadata } from "next";
import { JoinFlow } from "@/components/suaraplan/resident/join-flow";

export const metadata: Metadata = { title: "Join as a resident | SuaraPlan by Govvy" };

export default function JoinPage() {
  return <><ResumeSession /><JoinFlow /></>;
}
