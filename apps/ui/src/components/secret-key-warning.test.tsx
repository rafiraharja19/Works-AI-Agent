// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SecretKeyBanner, SecretKeyRecovery } from "@/components/secret-key-warning";
import { SetupBanner } from "@/components/setup-banner";
import { ConfirmHost } from "@/lib/confirm";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const list = (state: string, unreadable: { kind: string; name: string; label: string }[] = []) => ({ secrets: [], storage: "Windows Credential Manager", master_key: { state, unreadable } });
const GEMINI = { kind: "secret", name: "gemini_api_key", label: "Google Gemini" };
const PHONE = { kind: "secret", name: "webpush_vapid_private", label: "Phone notifications" };
const VAULT = { kind: "vault", name: "github", label: "Vault entry github" };

const show = () =>
  renderWithApp(
    <>
      <SecretKeyRecovery />
      <ConfirmHost />
    </>,
  );

describe("SecretKeyRecovery", () => {
  it("offers a small line, not a card, and starts a new key only after confirming", async () => {
    const calls = stubBackend({ "GET /api/secrets": list("missing", [GEMINI, VAULT]), "POST /api/secrets/master-key/new": { state: "unreadable", unreadable: [GEMINI, VAULT] } });
    show();
    expect(await screen.findByText("The encryption key for your saved secrets is missing.")).toBeTruthy();
    expect(document.querySelector("[data-warning-card]")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Start with a new key" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(calls.some((call) => call.key.startsWith("POST"))).toBe(false);
    fireEvent.click(within(dialog).getByRole("button", { name: "Create key" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/secrets/master-key/new")).toBe(true));
  });

  it("offers no new key when the key changed, and resets phone notifications on request", async () => {
    const calls = stubBackend({ "GET /api/secrets": list("changed", [PHONE]), "DELETE /api/secrets/webpush_vapid_private": { ok: true } });
    show();
    expect(await screen.findByText("Phone notifications cannot be opened.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Start with a new key" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Reset phone notifications" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Reset" }));
    await waitFor(() => expect(calls.some((call) => call.key === "DELETE /api/secrets/webpush_vapid_private")).toBe(true));
  });

  it("adds nothing when marks on the rows are enough", async () => {
    const calls = stubBackend({ "GET /api/secrets": list("unreadable", [GEMINI, VAULT]) });
    show();
    await waitFor(() => expect(calls.length).toBeGreaterThan(0));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("stays hidden while every secret opens", async () => {
    const calls = stubBackend({ "GET /api/secrets": list("ok") });
    show();
    await waitFor(() => expect(calls.length).toBeGreaterThan(0));
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("warns above the chat only when Works cannot answer, and opens Models & keys", async () => {
    stubBackend({ "GET /api/secrets": { ...list("unreadable", [GEMINI]), can_answer: false }, "GET /api/setup/status": { ready: false } });
    const { router } = renderWithApp(
      <>
        <SetupBanner />
        <SecretKeyBanner />
      </>,
    );
    const review = await screen.findByRole("button", { name: "Review" });
    await waitFor(() => expect(screen.queryByRole("button", { name: "Finish setup" })).toBeNull()); // satu banner saja
    fireEvent.click(review);
    await waitFor(() => expect(router.state.location.pathname).toBe("/settings"));
    expect(router.state.location.search).toMatchObject({ section: "models" });
  });

  it("stays out of the chat while something can still answer", async () => {
    const calls = stubBackend({ "GET /api/secrets": { ...list("unreadable", [GEMINI]), can_answer: true }, "GET /api/setup/status": { ready: false } });
    renderWithApp(
      <>
        <SetupBanner />
        <SecretKeyBanner />
      </>,
    );
    expect(await screen.findByRole("button", { name: "Finish setup" })).toBeTruthy();
    await waitFor(() => expect(calls.some((call) => call.key === "GET /api/secrets")).toBe(true));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.queryByRole("button", { name: "Review" })).toBeNull();
  });
});
