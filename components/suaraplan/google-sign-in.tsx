"use client";

import { useState } from "react";
import { Button } from "@/components/arc/button/button";
import { request } from "@/app/lib/api";
import type { LoginResult } from "./resident/verification";

/** Set when the website is built. Leave it off until the API has a Google client ID and secret. */
export const googleSignInEnabled = () => process.env.NEXT_PUBLIC_GOOGLE_SIGN_IN === "1";

// What /api/auth/google/callback can send back as ?google=<code>. The wording is fixed here, so nothing from the
// address bar is ever shown.
const MESSAGES: Record<string, string> = {
  new: "No SuaraPlan account uses that Google email yet. Enter your details, then choose Continue with Google.",
  unverified: "That Google account can’t be used here. Sign in with your email and password instead.",
  cancelled: "Google sign-in was cancelled.",
  expired: "That Google sign-in took too long or was already used. Try again.",
  busy: "Too many attempts. Wait a while before trying again.",
  unavailable: "Google sign-in is unavailable. Use your email and password.",
  failed: "Google sign-in didn’t work. Try again, or use your email and password.",
};

export type GoogleOutcome = { result?: LoginResult; message?: string };

/** Reads the outcome the callback left in the address, then removes it so a refresh doesn't repeat it. */
export function takeGoogleOutcome(): GoogleOutcome | undefined {
  const url = new URL(window.location.href);
  const code = url.searchParams.get("google");
  if (code === null) return undefined;
  url.searchParams.delete("google");
  window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  if (code === "upload" || code === "pending" || code === "activate") return { result: { next: code } };
  if (code === "retry") return { result: { next: "upload", retry: true } };
  return { message: MESSAGES[code] ?? MESSAGES.failed };
}

type Props = {
  /** The join form's details. Without them, Google can only sign in to an account that already exists. */
  details?: { name: string; section: string; phone: string };
  disabled?: boolean;
  onError: (message: string) => void;
};

export function GoogleButton({ details, disabled, onError }: Props) {
  const [busy, setBusy] = useState(false);

  async function start() {
    if (busy) return;
    setBusy(true);
    onError("");
    try {
      const { url } = await request<{ url: string }>("auth/google/start",
        details ? { mode: "join", ...details } : { mode: "signin" });
      window.location.assign(url);
    } catch (err) {
      onError(err instanceof TypeError ? "Check your connection and try again." : (err as Error).message);
      setBusy(false);
    }
  }

  return (
    <Button type="button" variant="secondary" size="lg" loading={busy} disabled={disabled} onClick={start}>
      Continue with Google
    </Button>
  );
}
