import { ResidentApp } from "../../components/resident-app";
import { ResidentShell } from "@/components/suaraplan/resident/resident-shell";
export default function Home() {
  return (
    <>
      {process.env.STATIC_EXPORT === "1" && <script src="/config.js"></script>}
      <ResidentShell>
        <ResidentApp />
      </ResidentShell>
      <footer>
        <div className="wrap">
          <p>
            SuaraPlan by Govvy. Not an official MBPJ service. Maps, captions and
            page numbers come from checked records of the council's draft plan, not from AI output.
          </p>
          <p lang="ms">
            SuaraPlan oleh Govvy, perkhidmatan bebas daripada MBPJ. Peta dan rujukan datang daripada rekod
            yang telah disemak, bukan dijana oleh AI.
          </p>
        </div>
      </footer>
    </>
  );
}
