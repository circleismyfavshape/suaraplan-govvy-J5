"use client";

import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowUpRight, Languages, MapPinned, Mic, ShieldCheck, Tags, UsersRound } from "lucide-react";
import SegmentedControl from "@/components/arc/segmented-control/segmented-control";
import { Card } from "@/components/arc/card/card";
import { MetricCard } from "@/components/arc/metric-card/metric-card";
import { BarChart } from "@/components/arc/bar-chart/bar-chart";
import { Badge } from "@/components/arc/badge/badge";
import { motionTokens } from "@/components/arc/lib/motion-tokens";
import { figure, imageUrl, themes } from "./plan-records";
import styles from "./sides-preview.module.css";

type Side = "residents" | "council";

const residentPoints = [
  { icon: Languages, title: "Bahasa Melayu or English", text: "Ask in either language, or mix them. Answers come back in the language you used." },
  { icon: Mic, title: "Type or speak", text: "Tap Speak to ask out loud. No account and no sign-in." },
  { icon: MapPinned, title: "The council's own map", text: "Every answer opens the exact map from the draft, with its page number." },
];

const councilPoints = [
  { icon: Tags, title: "Questions by topic", text: "See which parts of the plan people ask about most, by topic and section." },
  { icon: ShieldCheck, title: "Counts, not messages", text: "Only the topic is counted. What a resident typed is never stored." },
  { icon: UsersRound, title: "Built for the consultation", text: "Know what to explain better before the next public session." },
];

/** Illustrative numbers for the design preview only. The live view reads the counts table. */
const sampleCounts = [
  { key: "zoning", axisLabel: "Zoning", value: 142 }, { key: "roads", axisLabel: "Roads", value: 118 }, { key: "parks", axisLabel: "Parks", value: 87 },
  { key: "economy", axisLabel: "Jobs", value: 54 }, { key: "wifi", axisLabel: "Wifi", value: 31 },
].map(item => ({ ...item, label: themes[item.key]!.en }));

function MapCard({ id }: { id: string }) {
  const record = figure(id);
  return (
    <Card
      title={`Rajah ${record.id}`}
      description={record.summary_en}
      media={<img className={styles.thumb} src={imageUrl(record.image_preview)} alt="" />}
      meta={record.area}
      status={`Page ${record.pdf_page}`}
      details={
        <div className={styles.details}>
          <img src={imageUrl(record.image_file)} alt={`Map ${record.id}: ${record.summary_en}`} />
          <p lang="ms">{record.caption_ms_exact.replace("|", ".")}</p>
          <a href={record.page_link} target="_blank" rel="noreferrer">Open page {record.pdf_page} of the draft <ArrowUpRight size={14} aria-hidden="true" /></a>
        </div>
      }
    />
  );
}

function Points({ items }: { items: typeof residentPoints }) {
  return (
    <ul className={styles.points}>
      {items.map(({ icon: Icon, title, text }) => (
        <li key={title}>
          <span className={styles.icon}><Icon size={18} aria-hidden="true" /></span>
          <span><strong>{title}</strong><span>{text}</span></span>
        </li>
      ))}
    </ul>
  );
}

export function SidesPreview() {
  const reduced = useReducedMotion() ?? false;
  const [side, setSide] = useState<Side>("residents");
  const motionProps = reduced
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
    : { initial: { opacity: 0, y: 12, filter: `blur(${motionTokens.blur.soft}px)` }, animate: { opacity: 1, y: 0, filter: "blur(0px)" }, exit: { opacity: 0, y: -8, filter: `blur(${motionTokens.blur.subtle}px)` } };

  return (
    <div className={styles.root}>
      <SegmentedControl label="Show the view for" value={side} onValueChange={value => setSide(value as Side)}
        options={[{ value: "residents", label: "For residents" }, { value: "council", label: "For the council" }]} />

      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={side} className={styles.panel} data-side={side} {...motionProps}
          transition={{ duration: motionTokens.duration.considered, ease: [...motionTokens.ease.enter] }}>
          {side === "residents" ? (
            <>
              <div className={styles.copy}>
                <h3>A phone-first way to read the plan</h3>
                <p className={styles.lede}>Residents open a link, ask, and see the map. Tap a map to look closer.</p>
                <Points items={residentPoints} />
              </div>
              <div className={styles.phone} aria-label="Resident view preview">
                <MapCard id="E1.3" />
                <MapCard id="A1.3" />
              </div>
            </>
          ) : (
            <>
              <div className={styles.copy}>
                <h3>A desk view for the planning team</h3>
                <p className={styles.lede}>Officers see what the neighbourhood is asking about while the consultation is open.</p>
                <Points items={councilPoints} />
              </div>
              <div className={styles.desk} aria-label="Council view preview">
                <div className={styles.deskHead}>
                  <span>Seksyen 19, 51 and 51A</span>
                  <Badge tone="warning" size="sm">Sample numbers</Badge>
                </div>
                <div className={styles.metrics}>
                  <MetricCard label="Questions asked" value={432} context="Since the consultation opened" change="+38 this week" />
                  <MetricCard label="Maps opened" value={1210} context="Across all 18 maps" change="+96 this week" />
                </div>
                <BarChart data={sampleCounts} label="Questions by topic" period="Consultation to date" categoryLabel="Topic" valueLabel="Questions" averageLabel="Average per topic" height={168} />
              </div>
            </>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
