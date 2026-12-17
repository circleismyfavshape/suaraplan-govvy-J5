/* Shared by the server layouts (the inline script) and the client theme hook. No "use client" here, so both can read the values. */

export type Preference = "light" | "dark" | "system";
export type Resolved = "light" | "dark";

export const STORAGE_KEY = "suaraplan-theme";
export const DARK_QUERY = "(prefers-color-scheme: dark)";
/** The browser chrome colour behind each theme: Arc's --background. */
export const CHROME = { light: "#ffffff", dark: "#141414" } as const;

/**
 * Runs inline in <head>, before CSS paints, so a dark page never flashes white. Keep in step with apply() in theme.ts.
 * Printing always uses the light theme, so a report printed from a dark screen comes out as dark text on white paper.
 */
export const THEME_SCRIPT = `(function(){var r=document.documentElement;function a(){var p;try{p=localStorage.getItem(${JSON.stringify(STORAGE_KEY)})}catch(e){}` +
  `if(p!=="light"&&p!=="dark")p="system";var d=p==="dark"||(p==="system"&&matchMedia(${JSON.stringify(DARK_QUERY)}).matches);` +
  `r.setAttribute("data-theme",d?"dark":"light");r.style.colorScheme=d?"dark":"light"}a();` +
  `addEventListener("beforeprint",function(){r.setAttribute("data-theme","light");r.style.colorScheme="light"});addEventListener("afterprint",a)})()`;
