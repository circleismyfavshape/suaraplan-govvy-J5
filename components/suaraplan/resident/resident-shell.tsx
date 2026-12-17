"use client";

import { useEffect, useState, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { LogOut, Map, Menu, MessageSquare, X } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { BrandMark } from "../brand-mark";
import { ThemeSwitch } from "../theme/theme-switch";
import { signOut, useProfile } from "./profile";
import styles from "./shell.module.css";

/** AccountGate has already checked the session; this waits for its profile before rendering the app. */
export function ResidentShell({ children }: { children: ReactNode }) {
  const profile = useProfile();
  if (!profile) return <div className={styles.loading} aria-busy="true"><BrandMark size={28} /></div>;
  return children;
}

/** Up to two initials, from the first and last words of the name. */
function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "?";
  const first = words[0][0], last = words.length > 1 ? words[words.length - 1][0] : "";
  return (first + last).toUpperCase();
}

export type ResidentView = "ask" | "explore";
type NavigationProps = { view: ResidentView; navigate: (view: ResidentView) => void };

function Navigation({ view, navigate, close }: NavigationProps & { close?: () => void }) {
  const profile = useProfile();
  return (
    <nav className={styles.navigation} aria-label="Resident navigation">
      <a className={styles.brand} href="/" aria-label="SuaraPlan home">
        <BrandMark size={24} /><span>SuaraPlan</span>
      </a>
      <div className={styles.links}>
        <button type="button" aria-current={view === "ask" ? "page" : undefined} aria-label="Ask SuaraPlan" title="Ask SuaraPlan" onClick={() => { navigate("ask"); close?.(); }}>
          <MessageSquare size={19} aria-hidden="true" /><span>Ask SuaraPlan</span>
        </button>
        <button type="button" aria-current={view === "explore" ? "page" : undefined} aria-label="Explore the plan" title="Explore the plan" onClick={() => { navigate("explore"); close?.(); }}>
          <Map size={19} aria-hidden="true" /><span>Explore the plan</span>
        </button>
      </div>
      {profile && (
        <div className={styles.footer}>
          <div className={styles.account}>
            <div className={styles.profile}>
              <span className={styles.avatar} aria-hidden="true">{initials(profile.firstName)}</span>
              <div><b>{profile.firstName}</b><small>{profile.section}</small></div>
            </div>
            <div className={styles.appearance}>
              <span>Appearance</span>
              <ThemeSwitch />
            </div>
            <button type="button" className={styles.signOut} aria-label="Sign out" title="Sign out" onClick={() => signOut()}>
              <LogOut size={18} aria-hidden="true" /><span>Sign out</span>
            </button>
          </div>
          <p className={styles.legal}>
            <a href="/privacy" target="_blank" rel="noreferrer">Privacy</a>
            <a href="/terms" target="_blank" rel="noreferrer">Terms</a>
          </p>
        </div>
      )}
    </nav>
  );
}

export function ResidentSidebar(props: NavigationProps) {
  return <aside className={styles.sidebar}><Navigation {...props} /></aside>;
}

export function ResidentMenu(props: NavigationProps) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1024px)");
    const closeOnDesktop = () => { if (desktop.matches) setOpen(false); };
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, []);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <Button className={styles.trigger} variant="ghost" size="sm" type="button" aria-label="Open navigation">
          <Menu size={22} aria-hidden="true" />
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay} />
        <Dialog.Content className={styles.drawer} aria-describedby={undefined}>
          <Dialog.Title className="visually-hidden">Resident menu</Dialog.Title>
          <Dialog.Close asChild>
            <Button className={styles.close} variant="ghost" size="sm" type="button" aria-label="Close navigation">
              <X size={20} aria-hidden="true" />
            </Button>
          </Dialog.Close>
          <Navigation {...props} close={() => setOpen(false)} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
