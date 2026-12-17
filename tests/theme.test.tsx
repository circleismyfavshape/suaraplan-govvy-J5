// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { STORAGE_KEY, THEME_SCRIPT } from "../components/suaraplan/theme/constants";
import { ThemeSwitch } from "../components/suaraplan/theme/theme-switch";

// A device whose operating system setting can be flipped while the page is open.
let systemDark = false;
const listeners = new Set<() => void>();
function setSystem(dark: boolean) {
  systemDark = dark;
  listeners.forEach(listener => listener());
}

const root = () => document.documentElement;
const runScript = () => new Function(THEME_SCRIPT)();

beforeEach(() => {
  systemDark = false;
  listeners.clear();
  localStorage.clear();
  root().removeAttribute("data-theme");
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() { return query.includes("dark") ? systemDark : false; },
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("applies the saved theme before the page paints, and follows the device when nothing is saved", () => {
  runScript();
  expect(root().dataset.theme).toBe("light");

  systemDark = true;
  runScript();
  expect(root().dataset.theme).toBe("dark");
  expect(root().style.colorScheme).toBe("dark");

  localStorage.setItem(STORAGE_KEY, "light");
  runScript();
  expect(root().dataset.theme).toBe("light");

  localStorage.setItem(STORAGE_KEY, "nonsense");
  runScript();
  expect(root().dataset.theme).toBe("dark");
});

it("prints in the light theme and goes back to dark afterwards", () => {
  localStorage.setItem(STORAGE_KEY, "dark");
  runScript();
  window.dispatchEvent(new Event("beforeprint"));
  expect(root().dataset.theme).toBe("light");
  window.dispatchEvent(new Event("afterprint"));
  expect(root().dataset.theme).toBe("dark");
});

it("offers light, dark and system, remembers the choice, and keeps every switch on the page in step", () => {
  runScript();
  render(<><ThemeSwitch /><ThemeSwitch labelled /></>);
  const [group] = screen.getAllByRole("radiogroup", { name: "Appearance" });
  expect(screen.getAllByRole("radio").map(radio => radio.getAttribute("aria-label") ?? radio.textContent)).toEqual(["Light", "Dark", "System", "Light", "Dark", "System"]);
  expect(screen.getAllByRole("radio", { checked: true }).map(radio => radio.dataset.value)).toEqual(["system", "system"]);

  fireEvent.click(screen.getAllByRole("radio", { name: "Dark" })[0]);
  expect(localStorage.getItem(STORAGE_KEY)).toBe("dark");
  expect(root().dataset.theme).toBe("dark");
  expect(screen.getAllByRole("radio", { checked: true }).map(radio => radio.dataset.value)).toEqual(["dark", "dark"]);

  // Arrow keys move the choice like any radio group.
  fireEvent.keyDown(group, { key: "ArrowRight" });
  expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  expect(root().dataset.theme).toBe("light");
  fireEvent.keyDown(group, { key: "ArrowRight" });
  expect(localStorage.getItem(STORAGE_KEY)).toBe("light");
});

it("follows the device live while system is chosen, and ignores it otherwise", () => {
  runScript();
  render(<ThemeSwitch />);
  act(() => setSystem(true));
  expect(root().dataset.theme).toBe("dark");

  fireEvent.click(screen.getByRole("radio", { name: "Light" }));
  act(() => setSystem(false));
  act(() => setSystem(true));
  expect(root().dataset.theme).toBe("light");
});

it("picks up a choice made in another tab", () => {
  runScript();
  render(<ThemeSwitch />);
  localStorage.setItem(STORAGE_KEY, "dark");
  act(() => { window.dispatchEvent(new StorageEvent("storage", { key: STORAGE_KEY })); });
  expect(root().dataset.theme).toBe("dark");
  expect(screen.getByRole("radio", { name: "Dark" }).getAttribute("aria-checked")).toBe("true");
});
