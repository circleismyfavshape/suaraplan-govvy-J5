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
  vi.unstubAllEnvs();
  window.history.replaceState(null, "", "/");
});

const enable = () => vi.stubEnv("NEXT_PUBLIC_GOOGLE_SIGN_IN", "1");

function fill(label: RegExp, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

it("shows no Google button unless the site was built with Google sign-in", () => {
  // Set the flag explicitly: CI builds with it on, so the test can't rely on the environment.
  vi.stubEnv("NEXT_PUBLIC_GOOGLE_SIGN_IN", "");
  render(<SignInPanel />);
  expect(screen.queryByText("Continue with Google")).toBeNull();
  cleanup();
  enable();
  render(<SignInPanel />);
  expect(screen.getByText("Continue with Google")).toBeTruthy();
  expect(screen.getByText("Sign in")).toBeTruthy();
  expect(screen.getByText("Forgot password?")).toBeTruthy();
});

it("asks the server where to go and sends the browser there", async () => {
  enable();
  // A fragment stands in for Google's address, because jsdom cannot leave the page.
  vi.mocked(request).mockResolvedValueOnce({ url: "#google-address" });
  render(<SignInPanel />);
  fireEvent.click(screen.getByText("Continue with Google"));
  await waitFor(() => expect(window.location.hash).toBe("#google-address"));
  expect(request).toHaveBeenCalledWith("auth/google/start", { mode: "signin" });
  expect(request).toHaveBeenCalledTimes(1);
});

it("shows the server's reason when Google sign-in cannot start", async () => {
  enable();
  vi.mocked(request).mockRejectedValueOnce(new Error("Google sign-in is unavailable. Use your email and password."));
  render(<SignInPanel />);
  fireEvent.click(screen.getByText("Continue with Google"));
  expect((await screen.findByRole("alert")).textContent).toBe("Google sign-in is unavailable. Use your email and password.");
  expect(window.location.hash).toBe("");
});

it("sends the join form's details with a Google registration, and no email or password", async () => {
  enable();
  vi.mocked(request).mockResolvedValueOnce({ url: "#google-address" });
  render(<JoinFlow />);
  expect(screen.queryByText("Continue with Google")).toBeNull();
  fill(/Full name as on MyKad/, "Amin");
  fill(/Mobile number/, "0123456789");
  fill(/Your section/, "Seksyen 19");
  fireEvent.click(screen.getByText("Continue"));
  fireEvent.click(screen.getByText("Continue with Google"));
  await waitFor(() => expect(window.location.hash).toBe("#google-address"));
  expect(request).toHaveBeenCalledWith("auth/google/start",
    { mode: "join", name: "Amin", section: "Seksyen 19", phone: "0123456789" });
});

it.each([
  ["upload", "MyKad verification"],
  ["retry", "Send a clearer photo"],
  ["pending", "All set!"],
  ["activate", "MyKad approved"],
])("after Google, google=%s resumes the MyKad step instead of opening the resident app", async (code, heading) => {
  window.history.replaceState(null, "", `/sign-in?google=${code}`);
  render(<SignInPanel />);
  expect(await screen.findByText(heading)).toBeTruthy();
  expect(window.location.search).toBe("");
  expect(request).not.toHaveBeenCalled();
});

it("shows fixed wording for a failed Google sign-in, never text from the address", async () => {
  window.history.replaceState(null, "", "/sign-in?google=unverified");
  render(<SignInPanel />);
  expect((await screen.findByRole("alert")).textContent).toMatch(/can’t be used here/);
  cleanup();
  window.history.replaceState(null, "", "/sign-in?google=Pay%20RM50%20to%20activate");
  render(<SignInPanel />);
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toBe("Google sign-in didn’t work. Try again, or use your email and password.");
  expect(document.body.textContent).not.toMatch(/RM50/);
  expect(window.location.search).toBe("");
});

it("keeps Google away from the council form", async () => {
  enable();
  window.history.replaceState(null, "", "/council/sign-in?google=activate");
  render(<SignInPanel officer />);
  await waitFor(() => expect(screen.getByText("Council sign-in")).toBeTruthy());
  expect(screen.queryByText("Continue with Google")).toBeNull();
  expect(screen.queryByText("MyKad approved")).toBeNull();
  expect(request).not.toHaveBeenCalled();
});

it("tells a new Google user to enter their details first", async () => {
  enable();
  window.history.replaceState(null, "", "/join?google=new");
  render(<JoinFlow />);
  expect((await screen.findByRole("status")).textContent).toMatch(/No SuaraPlan account uses that Google email yet/);
  expect(window.location.search).toBe("");
});
