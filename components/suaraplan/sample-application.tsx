import { UserRound } from "lucide-react";
import styles from "./sample-application.module.css";

export const sampleResident = {
  name: "Aisyah Rahman", phone: "0120000000", email: "aisyah@example.test", section: "Seksyen 19",
};

export const demoReviewKey = "suaraplan:demo-review";
export type Decision = "pending" | "approved" | "retry";

export function SampleCard() {
  return (
    <div className={styles.card} aria-label="Fictional MyKad for demonstration">
      <div className={styles.line}><strong>Sample MyKad</strong><span>Demo only</span></div>
      <div className={styles.person}>
        <div className={styles.avatar}><UserRound size={40} /></div>
        <div><b>{sampleResident.name}</b><p>•••••• – •• – ••••</p><p>{sampleResident.section}</p></div>
      </div>
      <small>Fictional details · No identity document uploaded</small>
    </div>
  );
}
