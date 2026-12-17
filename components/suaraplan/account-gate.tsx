"use client";

import { useEffect, useState, type ReactNode } from "react";
import { request, SessionExpired } from "@/app/lib/api";
import { ResidentContext, type Account } from "./resident/profile";

/** Hide private screens until the server recognises the session. Every data request is authorised independently. */
export function AccountGate({ role, children }: { role: "resident" | "officer"; children: ReactNode }) {
  const [account, setAccount] = useState<Account>();
  const [preview, setPreview] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const signIn = () => {
      setAccount(undefined);
      location.replace("/sign-in?role=" + role);
    };
    const sample = role === "officer" && new URLSearchParams(location.search).get("sample") === "1";
    if (sample) {
      // The council preview only renders bundled data. It never obtains an officer cookie.
      setPreview(true);
      return;
    }
    request<Account>("session", undefined, controller.signal).then(user => {
      if (user.role === role || (role === "resident" && user.role === "demo")) setAccount(user);
      else signIn();
    }).catch(error => {
      if (controller.signal.aborted) return;
      if (error instanceof SessionExpired) signIn();
      else setFailed(true);
    });
    const restore = (event: PageTransitionEvent) => { if (event.persisted) location.reload(); };
    const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("suaraplan-auth") : null;
    if (channel) channel.onmessage = signIn;
    window.addEventListener("pageshow", restore);
    window.addEventListener("suaraplan:expired", signIn);
    return () => {
      controller.abort();
      channel?.close();
      window.removeEventListener("pageshow", restore);
      window.removeEventListener("suaraplan:expired", signIn);
    };
  }, [role]);

  if (failed) return <p role="alert">Unable to check your account. <a href="/sign-in">Sign in again</a></p>;
  if (preview) return children;
  if (!account) return <p role="status">Checking your session…</p>;
  if (account.role === "officer") return children;
  return <ResidentContext.Provider value={account}>{children}</ResidentContext.Provider>;
}
