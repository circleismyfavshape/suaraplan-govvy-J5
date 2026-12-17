"use client";

import { useEffect, useState, type ReactNode } from "react";
import { request, SessionExpired } from "@/app/lib/api";
import { ResidentContext, type Account } from "./resident/profile";

/** Hide private screens until the server recognises the session. Every data request is authorised independently. */
export function AccountGate({ role, children }: { role: "resident" | "officer"; children: ReactNode }) {
  const signInUrl = role === "officer" ? "/council/sign-in" : "/sign-in";
  const [account, setAccount] = useState<Account>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const signIn = () => {
      setAccount(undefined);
      location.replace(signInUrl);
    };
    request<Account>("session", undefined, controller.signal).then(user => {
      if (user.role === role) setAccount(user);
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
  }, [role, signInUrl]);

  if (failed) return <p role="alert">Unable to check your account. <a href={signInUrl}>Sign in again</a></p>;
  if (!account) return <p role="status">Checking your session…</p>;
  if (account.role === "officer") return children;
  return <ResidentContext.Provider value={account}>{children}</ResidentContext.Provider>;
}


// Keep the public form available if the session check fails.
export function ResumeSession({ officer = false }: { officer?: boolean }) {
  useEffect(() => {
    const controller = new AbortController();
    request<Account>("session", undefined, controller.signal).then(user => {
      if (!controller.signal.aborted && user.role === (officer ? "officer" : "resident")) {
        location.replace(officer ? "/council" : "/ask");
      }
    }).catch(() => {});
    return () => controller.abort();
  }, [officer]);
  return null;
}
