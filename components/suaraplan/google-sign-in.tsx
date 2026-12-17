"use client";

import { useState } from "react";
import { Button } from "@/components/arc/button/button";
import { request } from "@/app/lib/api";
import type { LoginResult } from "./resident/verification";
import styles from "./google-sign-in.module.css";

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

  return (<>
    <p className={styles.or}><span>or</span></p>
    <Button className={styles.google} type="button" variant="secondary" size="lg" loading={busy} disabled={disabled} onClick={start}>
      <GoogleLogo />
      Continue with Google
    </Button>
  </>);
}

/** Google's four-colour "G", as its sign-in branding guidelines require. Its colours stay the same in dark mode. */
function GoogleLogo() {
  return (
    <svg className={styles.logo} width="18" height="18" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}
