import { AccountGate } from "@/components/suaraplan/account-gate";
import { ResidentApp } from "../../components/resident-app";
import { ResidentShell } from "@/components/suaraplan/resident/resident-shell";
export default function Home() {
  return (
    <>
      <AccountGate role="resident">
        <ResidentShell>
          <ResidentApp />
        </ResidentShell>
      </AccountGate>
      <footer>
        <div className="wrap">
          <p>
            A Govvy demo for AWS CendekiAwan 2026. Not an official MBPJ service. Maps, captions and
            page numbers come from checked records of the council's draft plan, not from AI output.
          </p>
          <p lang="ms">
            Demo pertandingan, bukan perkhidmatan rasmi MBPJ. Peta dan rujukan datang daripada rekod
            yang telah disemak, bukan dijana oleh AI.
          </p>
        </div>
      </footer>
    </>
  );
}
