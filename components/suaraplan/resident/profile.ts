"use client";

import { createContext, useContext } from "react";
import { request } from "@/app/lib/api";

export const SECTIONS = ["Seksyen 19", "Seksyen 51", "Seksyen 51A", "Other"] as const;
export type Section = typeof SECTIONS[number];
export type Profile = { role: "resident"; firstName: string; section: Section };
export type Account = Profile | { role: "officer" };

export const ResidentContext = createContext<Profile | null>(null);
export const useProfile = () => useContext(ResidentContext);

export async function signOut(officer = false) {
  try {
    await request("logout", {});
    if (typeof BroadcastChannel !== "undefined") {
      const channel = new BroadcastChannel("suaraplan-auth");
      channel.postMessage("logout");
      channel.close();
    }
    window.location.replace(officer ? "/council/sign-in" : "/");
  } catch {
    window.alert("Sign-out could not be confirmed. Please try again.");
  }
}
