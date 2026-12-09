// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KeysSection, formatCompactTokens } from "@/components/settings/keys-section";
import { previewKeyImport } from "@/components/settings/key-import-dialog";
import { ConfirmHost } from "@/lib/confirm";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const SECRETS = { secrets: [], storage: "Windows Credential Manager" };

describe("Add another key (T16-14)", () => {
  it("saves a key under a custom name for secret: references", async () => {
    const calls = stubBackend({ "GET /api/secrets": SECRETS, "PUT /api/secrets/openrouter_api_key": { ok: true } });
    renderWithApp(<KeysSection />);
    fireEvent.click(await screen.findByRole("button", { name: "Advanced" }));
    fireEvent.change(await screen.findByLabelText("New key name"), { target: { value: "openrouter_api_key" } });
    fireEvent.change(screen.getByLabelText("New key value"), { target: { value: "sk-or-test-value" } });
    fireEvent.click(screen.getByRole("button", { name: "Add key" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/secrets/openrouter_api_key")?.body).toEqual({ value: "sk-or-test-value" }));
  });

  it("rejects names that the backend would refuse", async () => {
    stubBackend({ "GET /api/secrets": SECRETS });
    renderWithApp(<KeysSection />);
    fireEvent.click(await screen.findByRole("button", { name: "Advanced" }));
    fireEvent.change(await screen.findByLabelText("New key name"), { target: { value: "OpenRouter Key" } });
    fireEvent.change(screen.getByLabelText("New key value"), { target: { value: "x" } });
    expect((screen.getByRole("button", { name: "Add key" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/lowercase letters, digits and _/, { selector: "p.text-destructive-text" })).toBeTruthy();
  });
});

describe("Key groups (22.2-r)", () => {
  const key = (name: string, label: string) => ({ name, label, known: true, source: "none", stored: false, decryptable: true, last4: null, env_name: name.toUpperCase(), env_present: false });
  const LIST = { secrets: [key("gemini_api_key", "Google Gemini"), key("tavily_api_key", "Tavily (web search)"), key("claude_code_oauth_token", "Claude Code token for the reviewer"), key("telegram_bot_token", "Telegram bot"), { ...key("google_picker_api_key", "google_picker_api_key"), known: false }, { ...key("drive_refresh_token", "drive_refresh_token"), known: false }, { ...key("openrouter_api_key", "openrouter_api_key"), known: false }], storage: "Windows Credential Manager" };

  it("groups keys by purpose, hides the Telegram token and Google/Drive internal secrets, and keeps Add another key under Advanced", async () => {
    stubBackend({ "GET /api/secrets": LIST });
    renderWithApp(<KeysSection />);
    const ai = await screen.findByRole("group", { name: "AI models" });
    expect(within(ai).getByText("Google Gemini")).toBeTruthy();
    // 30.5b: kunci penyedia model berlogo; Tavily dan token Claude Code berlogo merek
    expect(within(ai).getByText("Google Gemini").querySelector('[data-provider-logo="gemini"]')).not.toBeNull();
    expect(document.querySelectorAll("[data-provider-logo]")).toHaveLength(3);
    for (const id of ["tavily", "claude"]) expect(document.querySelector(`[data-provider-logo="${id}"]`), id).not.toBeNull();
    expect(within(ai).getByText("openrouter_api_key")).toBeTruthy(); // kunci buatan sendiri masuk AI models
    expect(within(screen.getByRole("group", { name: "Web search" })).getByText("Tavily")).toBeTruthy();
    expect(within(screen.getByRole("group", { name: "Coding agents" })).getByText("Claude Code token")).toBeTruthy();
    expect(screen.queryByText(/Telegram/)).toBeNull();
    expect(screen.queryByText(/google_picker_api_key/)).toBeNull();
    expect(screen.queryByText(/drive_refresh_token/)).toBeNull();
    expect(screen.queryByLabelText("New key name")).toBeNull();
    expect(screen.getByRole("button", { name: "Advanced" }).getAttribute("aria-expanded")).toBe("false");
  });

  it("keeps the paste field closed until Add key is pressed", async () => {
    const calls = stubBackend({ "GET /api/secrets": LIST, "PUT /api/secrets/gemini_api_key": { ok: true } });
    renderWithApp(<KeysSection />);
    expect(screen.queryByLabelText("Google Gemini API key")).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: "Add key for Google Gemini" }));
    fireEvent.change(await screen.findByLabelText("Google Gemini API key"), { target: { value: "AIza-test" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/secrets/gemini_api_key")?.body).toEqual({ value: "AIza-test" }));
  });
});

describe("Key list (L3.10)", () => {
  const SAVED = { name: "groq_api_key", label: "Groq", source: "gui", stored: true, decryptable: true, last4: "abcd", env_name: "GROQ_API_KEY", env_present: false };
  const FROM_ENV = { name: "gemini_api_key", label: "Gemini", source: "env", stored: false, decryptable: true, last4: null, env_name: "GEMINI_API_KEY", env_present: true };
  const LIST = { secrets: [SAVED, FROM_ENV], storage: "Windows Credential Manager" };
  const menu = async (label: string) => {
    fireEvent.pointerDown(await screen.findByRole("button", { name: `More actions for ${label}` }), { button: 0, ctrlKey: false });
  };

  it("shows a masked tail and the ⋯ menu, never the key; internal names and .env only in Developer mode", async () => {
    window.localStorage.setItem("works.developerMode", "0");
    stubBackend({ "GET /api/secrets": LIST });
    renderWithApp(<KeysSection />);
    expect(await screen.findByText("…abcd")).toBeTruthy();
    expect(screen.queryByText("groq_api_key")).toBeNull();
    expect(screen.queryByText(/\.env/)).toBeNull();
    expect(screen.getByText("Set outside the app")).toBeTruthy();
    expect(screen.queryByDisplayValue(/./)).toBeNull();
  });

  it("shows the internal name and the .env note in Developer mode", async () => {
    window.localStorage.setItem("works.developerMode", "1");
    stubBackend({ "GET /api/secrets": LIST });
    renderWithApp(<KeysSection />);
    expect(await screen.findByText("groq_api_key")).toBeTruthy();
    expect(screen.getByText(/Using GEMINI_API_KEY from the .env file/)).toBeTruthy();
    window.localStorage.setItem("works.developerMode", "0");
  });

  it("Replace opens a paste field and saves under the same name", async () => {
    const calls = stubBackend({ "GET /api/secrets": LIST, "PUT /api/secrets/groq_api_key": { ok: true } });
    renderWithApp(<KeysSection />);
    expect(screen.queryByLabelText("Groq API key")).toBeNull();
    await menu("Groq");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Replace" }));
    fireEvent.change(await screen.findByLabelText("Groq API key"), { target: { value: "gsk-new-value" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Save" })[0]);
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/secrets/groq_api_key")?.body).toEqual({ value: "gsk-new-value" }));
  });
});

// --- 25.9: UI daftar kunci pool + sheet Import keys (D1) ---------------------------------------------------------------

const fakeGeminiKey = (suffix: string) => `AIza${"A".repeat(31)}${suffix}`;

function makeKey(index: number, overrides: Partial<Record<string, unknown>> = {}) {
  const suffix = String(index + 1).padStart(4, "0");
  return {
    ref: index === 0 ? "env:GEMINI_API_KEY" : `secret:gemini_k_${suffix}`,
    primary: index === 0,
    state: "active",
    reason: null,
    cooldown_seconds: 0,
    cooldown_until: null,
    has_key: true,
    hint: `…${suffix}`,
    calls: 100 + index,
    tokens: index === 0 ? 1_200_000 : 12_300,
    last_error_code: null,
    ...overrides,
  };
}

function makeGeminiProvider(keys: Array<Record<string, unknown>>, overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: "gemini",
    kind: "gemini",
    name: "Google Gemini",
    base_url: null,
    api_key_ref: (keys[0]?.ref as string) ?? "env:GEMINI_API_KEY",
    extra_key_refs: keys.slice(1).map((k) => k.ref as string),
    key_strategy: "priority",
    enabled: true,
    daily_request_limit: null,
    builtin: true,
    has_key: keys.some((k) => Boolean(k.has_key)),
    usage_today: { requests: 0, input_tokens: 0, output_tokens: 0 },
    keys,
    ...overrides,
  };
}

describe("Provider key pool list (25.9)", () => {
  it("formats compact token counts", () => {
    expect(formatCompactTokens(0)).toBe("0");
    expect(formatCompactTokens(950)).toBe("950");
    expect(formatCompactTokens(1_200)).toBe("1.2K");
    expect(formatCompactTokens(1_200_000)).toBe("1.2M");
    expect(formatCompactTokens(2_000_000)).toBe("2M");
  });

  it("expands provider row into key list with statuses, metrics, 8-row pagination, and no aria-live on countdown", async () => {
    const future42 = new Date(Date.now() + 42_000).toISOString();
    const keys = Array.from({ length: 12 }, (_, i) => {
      if (i === 0) return makeKey(i, { state: "cooldown", cooldown_seconds: 42, cooldown_until: future42, calls: 412, tokens: 1_200_000, hint: "…a1b2" });
      if (i === 1) return makeKey(i, { state: "disabled", reason: "http_401", calls: 0, tokens: 0, hint: "…c3d4" });
      return makeKey(i);
    });
    stubBackend({
      "GET /api/secrets": {
        secrets: [
          { name: "gemini_api_key", label: "Google Gemini", known: true, source: "gui", stored: true, decryptable: true, last4: "a1b2", env_name: "GEMINI_API_KEY", env_present: false },
          { name: "gemini_k_0002", label: "gemini_k_0002", known: false, source: "gui", stored: true, decryptable: true, last4: "c3d4", env_name: null, env_present: false },
          { name: "tavily_api_key", label: "Tavily", known: true, source: "gui", stored: true, decryptable: true, last4: "c0de", env_name: "TAVILY_API_KEY", env_present: false },
        ],
        storage: "Windows Credential Manager",
      },
      "GET /api/providers": { providers: [makeGeminiProvider(keys)] },
    });

    renderWithApp(<KeysSection />);
    const ai = await screen.findByRole("group", { name: "AI models" });
    // Rahasia milik pool provider tidak duplikat sebagai baris SecretRow terpisah
    expect(within(ai).queryByText("gemini_k_0002")).toBeNull();
    expect(within(ai).getByText("1 disabled")).toBeTruthy();

    const toggle = within(ai).getByRole("button", { name: /^Google Gemini/ });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");

    const region = await screen.findByRole("region", { name: "Keys for Google Gemini" });
    expect(within(region).getByText(/Cooling down · \d+s/)).toBeTruthy();
    expect(within(region).getByText("Disabled · key rejected")).toBeTruthy();
    expect(within(region).getByText("Ready · in use")).toBeTruthy();
    expect(within(region).getByText("…a1b2")).toBeTruthy();
    expect(within(region).getByText("412 calls")).toBeTruthy();
    expect(within(region).getByText("1.2M tokens")).toBeTruthy();
    expect(within(region).getByText("Calls and tokens since Works started")).toBeTruthy();
    // Hitung mundur tidak boleh memakai aria-live agar pembaca layar tidak berisik
    expect(region.querySelector("[aria-live]")).toBeNull();

    // 8 baris awal lalu tombol Show all 12 keys
    expect(within(region).getAllByRole("listitem")).toHaveLength(8);
    const showAllBtn = within(region).getByRole("button", { name: /Show all 12 keys/ });
    fireEvent.click(showAllBtn);
    expect(within(region).getAllByRole("listitem")).toHaveLength(12);
    expect(within(region).getByRole("button", { name: /Show fewer/ })).toBeTruthy();
  });

  it("shows fallback callout when all keys are cooling down and resets cooldowns via POST /keys/reset", async () => {
    const future38 = new Date(Date.now() + 38_000).toISOString();
    const future55 = new Date(Date.now() + 55_000).toISOString();
    const provider = makeGeminiProvider([
      makeKey(0, { state: "cooldown", cooldown_seconds: 38, cooldown_until: future38, hint: "…a1b2" }),
      makeKey(1, { state: "cooldown", cooldown_seconds: 55, cooldown_until: future55, hint: "…c3d4" }),
    ]);
    const calls = stubBackend({
      "GET /api/secrets": SECRETS,
      "GET /api/providers": { providers: [provider] },
      "POST /api/providers/gemini/keys/reset": { provider: makeGeminiProvider([makeKey(0), makeKey(1)]) },
    });

    renderWithApp(<KeysSection />);
    fireEvent.click(await screen.findByRole("button", { name: /^Google Gemini/ }));
    const region = await screen.findByRole("region", { name: "Keys for Google Gemini" });
    expect(within(region).getByText(/All 2 keys are at their limit\. Chat uses the fallback model from Roles until a key is ready, in about \d+ seconds\./)).toBeTruthy();

    const resetBtn = within(region).getByRole("button", { name: "Reset cooldowns" }) as HTMLButtonElement;
    expect(resetBtn.disabled).toBe(false);
    fireEvent.click(resetBtn);
    await waitFor(() => expect(calls.some((c) => c.key === "POST /api/providers/gemini/keys/reset")).toBe(true));
  });

  it("disables Reset cooldowns when no key is cooling down", async () => {
    stubBackend({
      "GET /api/secrets": SECRETS,
      "GET /api/providers": { providers: [makeGeminiProvider([makeKey(0)])] },
    });
    renderWithApp(<KeysSection />);
    fireEvent.click(await screen.findByRole("button", { name: /^Google Gemini/ }));
    const region = await screen.findByRole("region", { name: "Keys for Google Gemini" });
    expect((within(region).getByRole("button", { name: "Reset cooldowns" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("removes a key from the pool via the row ⋯ menu after confirmation", async () => {
    const provider = makeGeminiProvider([makeKey(0, { hint: "…a1b2" }), makeKey(1, { hint: "…c3d4" })]);
    const calls = stubBackend({
      "GET /api/secrets": SECRETS,
      "GET /api/providers": { providers: [provider] },
      "PUT /api/providers/gemini": { provider: makeGeminiProvider([makeKey(0, { hint: "…a1b2" })]) },
      "DELETE /api/secrets/gemini_k_0002": { removed: true },
    });
    renderWithApp(
      <>
        <ConfirmHost />
        <KeysSection />
      </>,
    );
    fireEvent.click(await screen.findByRole("button", { name: /^Google Gemini/ }));
    fireEvent.pointerDown(await screen.findByRole("button", { name: "More actions for key …c3d4" }), { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Remove…" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Remove API key?")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(calls.find((c) => c.key === "PUT /api/providers/gemini")?.body).toMatchObject({ api_key_ref: "env:GEMINI_API_KEY", extra_key_refs: [] }));
    await waitFor(() => expect(calls.some((c) => c.key === "DELETE /api/secrets/gemini_k_0002")).toBe(true));
  });
});

describe("Import keys sheet (25.9)", () => {
  it("computes live preview counts matching backend patterns for gemini (AIza and AQ.), anthropic, and openai_compat", () => {
    const k1 = fakeGeminiKey("1111");
    const k2 = fakeGeminiKey("2222");
    const aq1 = "AQ.Ab8RN6Kq3sVxH2mPz0LwYc9TfEeJu4Gi7DnB1oQx2";
    expect(previewKeyImport(`\ufeff  ${k1}\n${k2}\n${aq1}\n${k1}\nAQ.short123\nAQ.bad!char_1234567890123\nnot a key\n\n`, "gemini", 12)).toEqual({
      found: 3,
      duplicates: 1,
      invalid: 3,
      total: 15,
      tooLarge: false,
      nonEmptyLines: 7,
    });
    expect(previewKeyImport(aq1, "gemini", 0)).toMatchObject({ found: 1, duplicates: 0, invalid: 0, total: 1 });
    expect(previewKeyImport("sk-ant-12345678901234567890\nbad", "anthropic", 0)).toMatchObject({ found: 1, invalid: 1, total: 1 });
    expect(previewKeyImport("gsk_12345678\nshort\nhas space here", "openai_compat", 3)).toMatchObject({ found: 1, invalid: 2, total: 4 });
  });

  it("detects AQ. Gemini key as 1 key found in Import keys dialog (25c.1)", async () => {
    const aqKey = "AQ.Ab8RN6Kq3sVxH2mPz0LwYc9TfEeJu4Gi7DnB1oQx2";
    const provider = makeGeminiProvider([makeKey(0)]);
    const calls = stubBackend({
      "GET /api/secrets": SECRETS,
      "GET /api/providers": { providers: [provider] },
      "POST /api/providers/gemini/keys/import": { found: 1, duplicates: 0, invalid: 0, total: 2, provider: makeGeminiProvider([makeKey(0), makeKey(1, { hint: "…oQx2" })]) },
    });

    renderWithApp(<KeysSection />);
    fireEvent.click(await screen.findByRole("button", { name: /^Google Gemini/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Import keys" }));
    const dialog = await screen.findByRole("dialog");
    const box = within(dialog).getByLabelText("Keys, one per line") as HTMLTextAreaElement;
    expect(dialog.querySelector('[data-provider-logo="gemini"]')).not.toBeNull(); // 30.5b: logo di judul dialog
    expect(box.placeholder).toContain("AIza…");
    expect(box.placeholder).toContain("AQ.…");
    expect(dialog.textContent).toContain("Works accepts both Gemini key forms: AIza… and AQ.…");
    fireEvent.change(box, { target: { value: aqKey } });
    expect(within(dialog).getByText("1 key found")).toBeTruthy();
    const submit = within(dialog).getByRole("button", { name: "Import 1 key" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(false);
    fireEvent.click(submit);
    await waitFor(() => expect(calls.some((c) => c.key === "POST /api/providers/gemini/keys/import")).toBe(true));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.body.textContent).not.toContain(aqKey);
  });

  it("shows live preview, blocks when total exceeds 50, and imports valid keys clearing the textarea", async () => {
    const existing = Array.from({ length: 49 }, (_, i) => makeKey(i));
    const provider = makeGeminiProvider(existing);
    const k1 = fakeGeminiKey("9901");
    const k2 = fakeGeminiKey("9902");
    const calls = stubBackend({
      "GET /api/secrets": SECRETS,
      "GET /api/providers": { providers: [provider] },
      "POST /api/providers/gemini/keys/import": { found: 1, duplicates: 1, invalid: 1, total: 50, provider: makeGeminiProvider([...existing, makeKey(49, { hint: "…9901" })]) },
    });

    renderWithApp(<KeysSection />);
    fireEvent.click(await screen.findByRole("button", { name: /^Google Gemini/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Import keys" }));

    const dialog = await screen.findByRole("dialog");
    const box = within(dialog).getByLabelText("Keys, one per line") as HTMLTextAreaElement;

    // 49 saved + 2 new = 51 -> melewati batas 50
    fireEvent.change(box, { target: { value: `${k1}\n${k2}` } });
    expect(within(dialog).getByText(/49 saved \+ 2 new = 51\. The limit is 50 keys per provider\. Remove 1 key to import\./)).toBeTruthy();
    expect((within(dialog).getByRole("button", { name: "Import 2 keys" }) as HTMLButtonElement).disabled).toBe(true);

    // 49 saved + 1 new + 1 duplikat + 1 baris rusak = 50 -> boleh impor
    fireEvent.change(box, { target: { value: `${k1}\n${k1}\nnotes from my email` } });
    expect(within(dialog).getByText("1 key found · 1 duplicate skipped · 1 line is not a key")).toBeTruthy();
    expect(within(dialog).getByText("49 saved + 1 new = 50 of 50")).toBeTruthy();
    const submit = within(dialog).getByRole("button", { name: "Import 1 key" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(false);
    fireEvent.click(submit);

    await waitFor(() => expect(calls.some((c) => c.key === "POST /api/providers/gemini/keys/import")).toBe(true));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    // Pastikan nilai kunci mentah tidak tertinggal di DOM
    expect(document.body.textContent).not.toContain(k1);
  });

  it("hides Gemini key-form hint and keeps provider-specific placeholder for non-Gemini providers (L-25c-3)", async () => {
    const provider = makeGeminiProvider([makeKey(0)], { id: "anthropic", name: "Anthropic", kind: "anthropic" });
    stubBackend({ "GET /api/secrets": SECRETS, "GET /api/providers": { providers: [provider] } });

    renderWithApp(<KeysSection />);
    fireEvent.click(await screen.findByRole("button", { name: /^Anthropic/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Import keys" }));

    const dialog = await screen.findByRole("dialog");
    const box = within(dialog).getByLabelText("Keys, one per line") as HTMLTextAreaElement;
    expect(box.placeholder).toBe("sk-ant-…");
    expect(dialog.textContent).not.toContain("Works accepts both Gemini key forms");
  });

  it("displays server 409 key_limit error cleanly without leaking key values", async () => {
    const provider = makeGeminiProvider([makeKey(0)]);
    const secretVal = fakeGeminiKey("8888");
    stubBackend({
      "GET /api/secrets": SECRETS,
      "GET /api/providers": { providers: [provider] },
      "POST /api/providers/gemini/keys/import": new Response(
        JSON.stringify({ detail: { code: "key_limit", message: "Too many keys", found: 2, duplicates: 0, invalid: 0, total: 51 } }),
        { status: 409, headers: { "Content-Type": "application/json" } },
      ),
    });

    renderWithApp(<KeysSection />);
    fireEvent.click(await screen.findByRole("button", { name: /^Google Gemini/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Import keys" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Keys, one per line"), { target: { value: secretVal } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Import 1 key" }));

    const alert = await within(dialog).findByRole("alert");
    expect(alert.textContent).toContain("49 saved + 2 new = 51");
    expect(alert.textContent).not.toContain(secretVal);
  });
});
