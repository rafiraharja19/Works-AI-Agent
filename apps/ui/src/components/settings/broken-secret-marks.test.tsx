// @vitest-environment jsdom
import { cleanup, screen, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { BrowserSection } from "@/components/settings/browser-section";
import { EmailCard } from "@/components/settings/email-card";
import { GoogleSection } from "@/components/settings/google-section";
import { KeysSection } from "@/components/settings/keys-section";
import { ProvidersSection } from "@/components/settings/providers-section";
import { RemoteSection } from "@/components/settings/remote-section";
import { WhatsAppCard } from "@/components/settings/whatsapp-card";
import { renderWithApp, stubBackend } from "@/test/render";

// 38.8a: tiap rahasia yang tidak terbuka ditandai di barisnya sendiri; baris lain bersih.

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const MARK = "Cannot be opened. Enter it again.";
const secretItem = (name: string, kind = "secret") => ({ kind, name, label: name });
const secretRow = (name: string, over: Record<string, unknown> = {}) => ({ name, label: name, known: true, env_name: name.toUpperCase(), source: "gui", stored: true, decryptable: true, last4: "abcd", env_present: false, ...over });
const secrets = (unreadable: ReturnType<typeof secretItem>[], rows: unknown[] = []) => ({ secrets: rows, storage: "x", master_key: unreadable.length ? { state: "unreadable", unreadable } : { state: "ok", unreadable: [] } });

const provider = (id: string, name: string, keyOk: boolean) => ({
  id,
  kind: "openai_compat",
  name,
  base_url: `https://${id}.test/v1`,
  api_key_ref: `secret:${id}_api_key`,
  has_key: keyOk,
  extra_key_refs: [],
  keys: [{ ref: `secret:${id}_api_key`, primary: true, state: "active", reason: null, cooldown_seconds: 0, cooldown_until: null, has_key: keyOk, hint: keyOk ? "…abcd" : null, calls: 0, tokens: 0, last_error_code: null }],
  key_strategy: "round_robin",
  enabled: true,
  daily_request_limit: null,
  builtin: false,
  usage_today: null,
  created_at: null,
});

const GROQ = provider("groq", "Groq", false);
const ACME = provider("acme", "Acme", true);
const PROVIDER_STUBS = {
  "GET /api/secrets": secrets([secretItem("groq_api_key")]),
  "GET /api/providers": { providers: [GROQ, ACME] },
  "GET /api/models": { models: [] },
  "GET /api/roles": { roles: {} },
};

const render = (stubs: Record<string, unknown>, element: ReactElement) => {
  stubBackend(stubs);
  return renderWithApp(element);
};

/** Baris kartu yang memuat teks `label`. */
const rowOf = (label: string) => screen.getByText(label).closest("li, button, .flex.items-center") as HTMLElement;

describe("tanda rahasia rusak (38.8a)", () => {
  it("marks only the provider whose key cannot be opened", async () => {
    render(PROVIDER_STUBS, <ProvidersSection />);
    const groq = await screen.findByRole("button", { name: /Groq/ });
    expect(await within(groq).findByText(MARK)).toBeTruthy();
    expect(screen.getAllByText(MARK)).toHaveLength(1);
    // Warna harus token yang ada di styles.css; `text-warning-text` tidak mewarnai apa pun.
    expect(screen.getByText(MARK).className).toContain("text-status-warning-text");
    expect(within(screen.getByRole("button", { name: /Acme/ })).queryByText(MARK)).toBeNull();
  });

  it("marks the unreadable key on the provider page", async () => {
    render(PROVIDER_STUBS, <ProvidersSection providerId="groq" />);
    const region = await screen.findByRole("region", { name: "Keys for Groq" });
    expect(await within(region).findByText(MARK)).toBeTruthy();
    expect(within(region).queryByText("No key")).toBeNull();
  });

  it("marks an unreadable key under Other keys and leaves the others alone", async () => {
    const rows = [secretRow("tavily_api_key", { decryptable: false, source: "none", last4: null }), secretRow("brave_api_key")];
    render({ "GET /api/secrets": secrets([secretItem("tavily_api_key")], rows), "GET /api/providers": { providers: [] } }, <KeysSection />);
    expect(await screen.findByText(MARK)).toBeTruthy();
    expect(screen.getAllByText(MARK)).toHaveLength(1);
    expect(within(rowOf("Tavily").closest("li")!).getByText(MARK)).toBeTruthy();
    expect(screen.queryByText("Not set")).toBeNull();
  });

  const telegram = { enabled: false, token_set: false, allowed_ids: [], running: false, error: null, voice_replies: "off", progress: "detail" };
  const remote = { enabled: false, hostname: "", new_devices_can_approve: true, listener: { running: false, port: 0, error: null, ui_available: true }, devices: [], tailscale: { installed: false }, url: null };

  it("marks the Telegram token in Remote", async () => {
    render({ "GET /api/secrets": secrets([secretItem("telegram_bot_token")]), "GET /api/telegram": telegram, "GET /api/remote": remote, "GET /api/remote/devices": { devices: [] } }, <RemoteSection />);
    expect((await screen.findByText("Saved bot token")).parentElement!.textContent).toContain(MARK);
    expect(screen.getAllByText(MARK)).toHaveLength(1);
  });

  const whatsapp = { enabled: false, acknowledged: false, allowed_numbers: [], progress: "detail", supported: true, unsupported_reason: null, component_installed: false, running: false, state: "stopped", qr: null, jid: "", error: null };

  it("marks the WhatsApp session", async () => {
    render({ "GET /api/secrets": secrets([secretItem("session", "whatsapp")]), "GET /api/whatsapp": whatsapp }, <WhatsAppCard />);
    expect(await screen.findByText("WhatsApp session")).toBeTruthy();
    expect(screen.getByText(MARK)).toBeTruthy();
  });

  const email = { enabled: false, allowed_senders: [], running: false, error: null, address: "", google: { client_configured: true, connected: false, login_in_progress: false, error: null } };

  it("marks the Gmail sign-in", async () => {
    render({ "GET /api/secrets": secrets([secretItem("gmail_refresh_token")]), "GET /api/email": email }, <EmailCard />);
    expect(await screen.findByText("Saved Gmail sign-in")).toBeTruthy();
    expect(screen.getByText(MARK)).toBeTruthy();
  });

  it("marks each Google secret", async () => {
    const google = {
      oauth_client: { configured: false, hint: null, used_by: [] },
      gmail: { client_configured: false, connected: false },
      drive: { configured: false, picker_key_configured: false, picker_key_hint: null, app_id: null, connected: false, login_in_progress: false, save_folder: null, error: null },
    };
    render({ "GET /api/secrets": secrets(["gmail_oauth_client_id", "gmail_oauth_client_secret", "drive_refresh_token", "google_picker_api_key"].map((name) => secretItem(name))), "GET /api/google": google }, <GoogleSection />);
    expect(await screen.findByText("Saved OAuth client")).toBeTruthy();
    expect(screen.getByText("Saved Google Drive sign-in")).toBeTruthy();
    expect(screen.getByText("Saved Picker API key")).toBeTruthy();
    expect(screen.getAllByText(MARK)).toHaveLength(3);
  });

  it("marks only the vault entry that cannot be opened", async () => {
    const entry = (name: string) => ({ name, domain: `${name}.test`, created_at: "2026-10-26T01:00:00+00:00", updated_at: "2026-10-26T01:00:00+00:00", last_used_at: null });
    render({ "GET /api/secrets": secrets([secretItem("bank", "vault")]), "GET /api/vault": { entries: [entry("bank"), entry("shop")], limit: 50 } }, <BrowserSection />);
    expect(await screen.findByText(MARK)).toBeTruthy();
    expect(screen.getAllByText(MARK)).toHaveLength(1);
    expect(screen.getByText("bank.test", { exact: false }).textContent).toContain(MARK);
  });

  it("shows no mark while every secret opens", async () => {
    render({ "GET /api/secrets": secrets([]), "GET /api/whatsapp": whatsapp, "GET /api/email": email }, <><WhatsAppCard /><EmailCard /></>);
    await screen.findByLabelText("Enable the Email channel");
    await screen.findByLabelText("Enable the WhatsApp channel");
    expect(screen.queryByText(MARK)).toBeNull();
  });
});
