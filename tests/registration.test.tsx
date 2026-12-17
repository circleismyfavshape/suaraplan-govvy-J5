// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { JoinFlow } from "../components/suaraplan/resident/join-flow";
import { SignInPanel } from "../components/suaraplan/sign-in-panel";
import { request } from "../app/lib/api";

vi.mock("../app/lib/api", () => ({ request: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  window.history.replaceState(null, "", "/");
});

function fill(label: RegExp, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

const email = "resident@example.test";

it("requests a code without a password, then sends both together and stops on a rejected code", async () => {
  vi.mocked(request).mockResolvedValueOnce({}).mockRejectedValueOnce(new Error("Invalid code"));
  render(<JoinFlow />);
  fill(/First name/, "Amin");
  fill(/Mobile number/, "0123456789");
  fill(/Your section/, "Other");
  fireEvent.click(screen.getByText("Continue"));
  fill(/Email address/, email);
  fireEvent.click(screen.getByText("Email me a code"));
  const first = await screen.findByLabelText(/Email code, digit 1/);
  expect(request).toHaveBeenCalledWith("signup", { name: "Amin", section: "Other", phone: "0123456789", email });
  fireEvent.paste(first, { clipboardData: { getData: () => "123456" } });
  fill(/Create a password/, "test-password-only");
  fireEvent.click(screen.getByText("Verify and sign in"));
  expect((await screen.findByRole("alert")).textContent).toBe("Invalid code");
  expect(request).toHaveBeenLastCalledWith("confirm", { email, code: "123456", password: "test-password-only" });
  expect(request).toHaveBeenCalledTimes(2);
});

it("keeps resident registration and password recovery out of the officer form", async () => {
  window.history.replaceState(null, "", "/sign-in?role=officer");
  render(<SignInPanel />);
  await waitFor(() => expect(screen.getByText("Council sign-in")).toBeTruthy());
  expect(screen.queryByText("Create a resident account")).toBeNull();
  expect(screen.queryByText("Forgot password?")).toBeNull();
  expect(screen.getByText("Explore the sample dashboard").closest("a")?.getAttribute("href")).toBe("/council?sample=1");
});
