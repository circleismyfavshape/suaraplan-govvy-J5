// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import PrivacyPage from "../app/(arc)/privacy/page";
import TermsPage from "../app/(arc)/terms/page";

afterEach(cleanup);

it.each([
  ["privacy", PrivacyPage, "Privacy policy", "Dasar privasi"],
  ["terms", TermsPage, "Terms of service", "Terma perkhidmatan"],
])("publishes the %s notice in English and Bahasa Malaysia with a contact", (_, Page, en, ms) => {
  const { container } = render(<Page />);
  expect(screen.getByRole("heading", { level: 1, name: en })).toBeTruthy();
  expect(screen.getByRole("heading", { level: 1, name: ms })).toBeTruthy();
  expect(container.querySelector("#en")?.getAttribute("lang")).toBe("en");
  expect(container.querySelector("#ms")?.getAttribute("lang")).toBe("ms");
  const contact = container.querySelectorAll('a[href="mailto:privacy@suaraplan.com"]');
  expect(contact.length).toBeGreaterThan(1);
  expect(container.querySelector('a[href*="council"]')).toBeNull();
});
