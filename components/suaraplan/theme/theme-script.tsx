import { CHROME, THEME_SCRIPT } from "./constants";

/** Put in <head> of every root layout. Sets <html data-theme> before the page paints, so it never flashes the wrong colours. */
export function ThemeScript() {
  return <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />;
}

/** Browser chrome follows the device until the script, or a choice, sets the resolved colour. */
export const themeColor = [
  { media: "(prefers-color-scheme: light)", color: CHROME.light },
  { media: "(prefers-color-scheme: dark)", color: CHROME.dark },
];
