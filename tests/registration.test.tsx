// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { JoinFlow } from "../components/suaraplan/resident/join-flow";
import { SignInPanel } from "../components/suaraplan/sign-in-panel";
import { request } from "../app/lib/api";

vi.mock("../app/lib/api", () => ({ request: vi.fn() }));

afterEach(() => {
  cleanup();
  sessionStorage.clear();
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
  fill(/Full name as on MyKad/, "Amin");
  fill(/Mobile number/, "0123456789");
  fill(/Your section/, "Other");
  fireEvent.click(screen.getByText("Continue"));
  fill(/Email address/, email);
  fireEvent.click(screen.getByText("Email me a code"));
  const first = await screen.findByLabelText(/Email code, digit 1/);
  expect(request).toHaveBeenCalledWith("signup", { name: "Amin", section: "Other", phone: "0123456789", email });
  fireEvent.paste(first, { clipboardData: { getData: () => "123456" } });
  fill(/Create a password/, "test-password-only");
  fireEvent.click(screen.getByText("Verify and continue"));
  expect((await screen.findByRole("alert")).textContent).toBe("Invalid code");
  expect(request).toHaveBeenLastCalledWith("confirm", { email, code: "123456", password: "test-password-only" });
  expect(request).toHaveBeenCalledTimes(2);
});

it("lets a resident who forgot their password set a new one with an emailed code", async () => {
  vi.mocked(request).mockResolvedValue({ ok: true });
  render(<SignInPanel />);
  fireEvent.click(screen.getByText("Forgot password?"));
  expect(screen.getByText("Reset your password")).toBeTruthy();
  fill(/Email address/, email);
  fireEvent.click(screen.getByText("Email me a code"));
  const first = await screen.findByLabelText(/Six-digit email code, digit 1/);
  expect(request).toHaveBeenLastCalledWith("forgot", { email });
  // The reply never says whether the address has an account.
  expect(screen.getByRole("status").textContent).toMatch(/If this email is eligible/);
  fireEvent.paste(first, { clipboardData: { getData: () => "123456" } });
  fill(/New password/, "a-brand-new-password");
  fireEvent.click(screen.getByText("Confirm"));
  expect((await screen.findByRole("status")).textContent).toBe("Password updated. Sign in again.");
  expect(request).toHaveBeenLastCalledWith("recover", { email, code: "123456", password: "a-brand-new-password" });
  expect(screen.getByText("Welcome back")).toBeTruthy();
});

it("keeps resident registration and password recovery out of the officer form", async () => {
  render(<SignInPanel officer />);
  await waitFor(() => expect(screen.getByText("Council sign-in")).toBeTruthy());
  expect(screen.queryByText("Create a resident account")).toBeNull();
  expect(screen.queryByText("Forgot password?")).toBeNull();
  expect(screen.queryByText(/sample dashboard/i)).toBeNull();
});

it("ignores legacy officer URLs and removes public shortcuts", () => {
  window.history.replaceState(null, "", "/sign-in?role=officer");
  render(<SignInPanel />);
  expect(screen.getByText("Create a resident account")).toBeTruthy();
  expect(screen.queryByText(/council|demo/i)).toBeNull();
  cleanup();
  render(<JoinFlow />);
  expect(screen.queryByText(/demo|sample application/i)).toBeNull();
  expect(request).not.toHaveBeenCalled();
});

it.each([
  ["upload", "MyKad verification"],
  ["pending", "All set!"],
  ["activate", "MyKad approved"],
])("resumes the %s step instead of opening the resident app", async (next, heading) => {
  vi.mocked(request).mockResolvedValueOnce({ next });
  render(<SignInPanel />);
  fill(/Email address/, email);
  fill(/^Password/, "test-password-only");
  fireEvent.click(screen.getByText("Sign in"));
  expect(await screen.findByText(heading)).toBeTruthy();
  expect(request).toHaveBeenCalledTimes(1);
});

it("clears the previous approval code on resend and keeps leading zeros", async () => {
  vi.mocked(request).mockResolvedValueOnce({ next: "activate" }).mockResolvedValueOnce({ ok: true })
    .mockRejectedValueOnce(new Error("Invalid approval code"));
  render(<SignInPanel />);
  fill(/Email address/, email);
  fill(/^Password/, "test-password-only");
  fireEvent.click(screen.getByText("Sign in"));
  const first = await screen.findByLabelText(/Approval code, digit 1/);
  expect(first.getAttribute("inputmode")).toBe("numeric");
  fireEvent.paste(first, { clipboardData: { getData: () => "123456" } });
  fireEvent.click(screen.getByText("Send another code"));
  await screen.findByText(/Check your inbox and use the latest/);
  expect((first as HTMLInputElement).value).toBe("");
  fireEvent.paste(first, { clipboardData: { getData: () => "004201" } });
  fireEvent.click(screen.getByText("Activate and sign in"));
  await screen.findByText("Invalid approval code");
  expect(request).toHaveBeenLastCalledWith("activate", { code: "004201" });
});
