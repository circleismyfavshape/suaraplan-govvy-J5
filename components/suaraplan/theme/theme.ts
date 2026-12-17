"use client";

import { useCallback, useSyncExternalStore } from "react";

/*
 * Light or dark appearance, following the device ("system") until the resident picks one. The choice lives in this browser's localStorage only and never reaches the server.
 * <ThemeScript> applies it before the first paint; this module keeps <html data-theme> in step afterwards, follows the
 * operating system while "system" is chosen, and tells every open SuaraPlan tab when the choice changes.
 */

export type { Preference, Resolved } from "./constants";
import { CHROME, DARK_QUERY, STORAGE_KEY, type Preference, type Resolved } from "./constants";

const CHANGED = "suaraplan:theme";

function read(): Preference {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value === "light" || value === "dark" ? value : "system";
  } catch {
    return "system";
  }
}

function systemDark() {
  return typeof matchMedia === "function" && matchMedia(DARK_QUERY).matches;
}

export function resolve(preference: Preference): Resolved {
  return preference === "dark" || (preference === "system" && systemDark()) ? "dark" : "light";
}

function apply(preference: Preference) {
  const resolved = resolve(preference);
  const root = document.documentElement;
  if (root.getAttribute("data-theme") !== resolved) {
    // Swap colours in one frame. Without this every element with a colour transition fades separately.
    root.setAttribute("data-theme-switching", "");
    root.setAttribute("data-theme", resolved);
    requestAnimationFrame(() => requestAnimationFrame(() => root.removeAttribute("data-theme-switching")));
  }
  root.style.colorScheme = resolved;
  document.querySelectorAll('meta[name="theme-color"]').forEach(meta => meta.setAttribute("content", CHROME[resolved]));
}

export function setPreference(preference: Preference) {
  try {
    if (preference === "system") localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, preference);
  } catch { /* private mode: the choice lasts for this page only */ }
  const run = () => { apply(preference); window.dispatchEvent(new Event(CHANGED)); };
  // One soft crossfade for the whole page, where the browser supports it and motion is welcome.
  const doc = document as Document & { startViewTransition?: (update: () => void) => unknown };
  const changes = resolve(preference) !== document.documentElement.getAttribute("data-theme");
  if (changes && doc.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) doc.startViewTransition(run);
  else run();
}

function subscribe(notify: () => void) {
  const media = matchMedia(DARK_QUERY);
  const update = () => { apply(read()); notify(); };
  const storage = (event: StorageEvent) => { if (event.key === STORAGE_KEY || event.key === null) update(); };
  // Safari before 14 only has the older addListener API.
  if (media.addEventListener) media.addEventListener("change", update); else media.addListener?.(update);
  window.addEventListener("storage", storage);
  window.addEventListener(CHANGED, notify);
  return () => {
    if (media.removeEventListener) media.removeEventListener("change", update); else media.removeListener?.(update);
    window.removeEventListener("storage", storage);
    window.removeEventListener(CHANGED, notify);
  };
}

// The snapshot includes the system setting, so components re-render when the OS switches while "system" is chosen.
const snapshot = () => `${read()}:${systemDark() ? "dark" : "light"}`;
const serverSnapshot = () => "system:light";

/** The chosen preference, what it resolves to now, and a setter. */
export function useTheme() {
  const [preference, system] = useSyncExternalStore(subscribe, snapshot, serverSnapshot).split(":") as [Preference, Resolved];
  const resolved: Resolved = preference === "system" ? system : preference;
  return { preference, resolved, setPreference: useCallback((value: Preference) => setPreference(value), []) };
}
