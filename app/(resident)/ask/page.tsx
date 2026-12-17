import { ResidentApp } from "../../components/resident-app";
import { ResidentShell } from "@/components/suaraplan/resident/resident-shell";
export default function Home() {
  return (
    <>
      {process.env.STATIC_EXPORT === "1" && <script src="/config.js"></script>}
      <ResidentShell>
        <ResidentApp />
      </ResidentShell>
    </>
  );
}
