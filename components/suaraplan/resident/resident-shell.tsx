"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown, GraduationCap, LogOut, ShieldCheck } from "lucide-react";
import { BrandMark } from "../brand-mark";
import { profileStore, useProfile } from "./profile";
import { Practice, openPractice } from "./practice";
import styles from "./shell.module.css";

/** Only verified residents use the app. Anyone else goes to the join flow; nothing renders until the browser has been read. */
export function ResidentShell({ children }: { children: ReactNode }) {
  const profile = useProfile();
  useEffect(() => {
    if (profile === null) window.location.replace("/join");
  }, [profile]);
  if (!profile) return <div className={styles.loading} aria-busy="true"><BrandMark size={28} /></div>;
  return (
    <>
      <ResidentHeader name={profile.firstName} section={profile.section} />
      {children}
      <Practice />
    </>
  );
}

function ResidentHeader({ name, section }: { name: string; section: string }) {
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !menu.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [open]);
  return (
    <nav className={styles.bar} aria-label="Main">
      <div className={styles.inner}>
        <a className={styles.brand} href="/" aria-label="SuaraPlan, home"><BrandMark size={22} /> SuaraPlan</a>
        <div className={styles.links}>
          <a href="#explore">Map tour</a>
          <a href="#ask">Ask</a>
          <a href="#council">What residents raise</a>
          <button type="button" onClick={openPractice}><GraduationCap size={16} aria-hidden="true" /> Practice run</button>
        </div>
        <div className={styles.me} ref={menu}>
          <button type="button" className={styles.meButton} aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen(o => !o)}>
            <span className={styles.avatar} aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span>
            <span className={styles.meText}><b>{name}</b><small>{section}</small></span>
            <ChevronDown size={16} aria-hidden="true" />
          </button>
          <AnimatePresence>
            {open && (
              <motion.div role="menu" className={styles.menu} initial={{ opacity: 0, y: -6, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -4, scale: 0.98 }} transition={{ duration: 0.16 }}>
                <p className={styles.menuHead}><ShieldCheck size={16} aria-hidden="true" /> Verified resident of {section}</p>
                <button role="menuitem" type="button" onClick={() => { setOpen(false); openPractice(); }}><GraduationCap size={16} aria-hidden="true" /> Practice run</button>
                <button role="menuitem" type="button" onClick={() => { profileStore.signOut(); window.location.assign("/"); }}><LogOut size={16} aria-hidden="true" /> Sign out</button>
                <p className={styles.menuNote}>Demo account, kept only in this browser.</p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </nav>
  );
}
