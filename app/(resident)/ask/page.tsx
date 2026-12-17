import { AccountGate } from "@/components/suaraplan/account-gate";
import { ResidentApp } from "../../components/resident-app";
import { ResidentShell } from "@/components/suaraplan/resident/resident-shell";
export default function Home() {
  return (
    <AccountGate role="resident">
      <ResidentShell>
        <ResidentApp />
      </ResidentShell>
    </AccountGate>
  );
}
