// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { SignInPanel } from "../components/suaraplan/sign-in-panel";

afterEach(cleanup);

it("offers password recovery and joining, and leaves unfinished registrations to the join page", () => {
  render(<SignInPanel />);
  expect(screen.getByRole("button", { name: "Forgot password?" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Create a resident account" }).getAttribute("href")).toBe("/join");
  expect(screen.queryByText(/verifying my email/i)).toBeNull();
});
