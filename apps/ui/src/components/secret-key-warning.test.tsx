// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SecretKeyBanner, SecretKeyWarning } from "@/components/secret-key-warning";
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
      <SecretKeyWarning />
      <ConfirmHost />
    </>,
  );

describe("SecretKeyWarning", () => {
  it("says which secrets cannot be opened and starts a new key only after confirming", async () => {
    const calls = stubBackend({ "GET /api/secrets": list("missing", [GEMINI, VAULT]), "POST /api/secrets/master-key/new": { state: "unreadable", unreadable: [GEMINI, VAULT] } });
    show();
    expect(await screen.findByText("The encryption key for your saved secrets is missing.")).toBeTruthy();
    expect(screen.getByText(/Google Gemini, Vault entry github/)).toBeTruthy();
    expect(screen.getByText(/Settings › Browser/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Start with a new key" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(calls.some((call) => call.key.startsWith("POST"))).toBe(false);
    fireEvent.click(within(dialog).getByRole("button", { name: "Start new key" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/secrets/master-key/new")).toBe(true));
  });

  it("offers no new key when the key changed, and resets phone notifications on request", async () => {
    const calls = stubBackend({ "GET /api/secrets": list("changed", [PHONE]), "DELETE /api/secrets/webpush_vapid_private": { ok: true } });
    show();
    expect(await screen.findByText("The encryption key on this computer has changed.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Start with a new key" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Reset phone notifications" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Reset" }));
    await waitFor(() => expect(calls.some((call) => call.key === "DELETE /api/secrets/webpush_vapid_private")).toBe(true));
  });

  it("names the page where each secret is entered again", async () => {
    const google = { kind: "secret", name: "gmail_oauth_client_secret", label: "Google OAuth client secret" };
    const telegram = { kind: "secret", name: "telegram_bot_token", label: "Telegram bot" };
    stubBackend({ "GET /api/secrets": list("unreadable", [google, telegram]) });
    show();
    expect(await screen.findByText(/Google in Settings › Google/)).toBeTruthy();
    expect(screen.getByText(/the Telegram token in Settings › Remote/)).toBeTruthy();
    expect(screen.queryByText(/API keys on this page/)).toBeNull();
  });

  it("stays hidden while every secret opens", async () => {
    const calls = stubBackend({ "GET /api/secrets": list("ok") });
    const { container } = show();
    await waitFor(() => expect(calls.length).toBeGreaterThan(0));
    expect(container.querySelector("[data-warning-card]")).toBeNull();
  });

  it("warns above the chat and opens Models & keys", async () => {
    stubBackend({ "GET /api/secrets": list("unreadable", [GEMINI]) });
    const { router } = renderWithApp(<SecretKeyBanner />);
    fireEvent.click(await screen.findByRole("button", { name: "Review" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/settings"));
    expect(router.state.location.search).toMatchObject({ section: "models" });
  });
});
