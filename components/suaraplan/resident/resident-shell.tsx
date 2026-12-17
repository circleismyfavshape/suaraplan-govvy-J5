"use client";

import { useEffect, useState, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { GraduationCap, LogOut, Map, Menu, MessageSquare, X } from "lucide-react";
import { Avatar } from "@/components/arc/avatar/avatar";
import { Button } from "@/components/arc/button/button";
import { BrandMark } from "../brand-mark";
import { profileStore, useProfile } from "./profile";
import { Practice, openPractice } from "./practice";
import styles from "./shell.module.css";

/** Residents with a profile on this device can open the app. Otherwise, send them to sign-up. */
export function ResidentShell({ children }: { children: ReactNode }) {
  const profile = useProfile();
  useEffect(() => {
    if (profile === null) window.location.replace("/join");
  }, [profile]);
  if (!profile) return <div className={styles.loading} aria-busy="true"><BrandMark size={28} /></div>;
  return <>{children}<Practice /></>;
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
        <button type="button" aria-label="Practice run" title="Practice run" onClick={() => { close?.(); navigate("ask"); openPractice(); }}>
          <GraduationCap size={19} aria-hidden="true" /><span>Practice run</span>
        </button>
      </div>
      {profile && (
        <div className={styles.account}>
          <div className={styles.profile}>
            <Avatar name={profile.firstName} aria-hidden="true" />
            <div><b>{profile.firstName}</b><small>{profile.section}</small></div>
          </div>
          <button type="button" aria-label="Sign out" title="Sign out" onClick={() => { profileStore.signOut(); window.location.assign("/"); }}>
            <LogOut size={19} aria-hidden="true" /><span>Sign out</span>
          </button>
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
