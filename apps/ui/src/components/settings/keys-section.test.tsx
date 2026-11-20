// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KeysSection } from "@/components/settings/keys-section";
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
  const LIST = { secrets: [key("gemini_api_key", "Google Gemini"), key("tavily_api_key", "Tavily (web search)"), key("claude_code_oauth_token", "Claude Code token for the reviewer"), key("telegram_bot_token", "Telegram bot"), { ...key("openrouter_api_key", "openrouter_api_key"), known: false }], storage: "Windows Credential Manager" };

  it("groups keys by purpose, hides the Telegram token, and keeps Add another key under Advanced", async () => {
    stubBackend({ "GET /api/secrets": LIST });
    renderWithApp(<KeysSection />);
    const ai = await screen.findByRole("group", { name: "AI models" });
    expect(within(ai).getByText("Google Gemini")).toBeTruthy();
    expect(within(ai).getByText("openrouter_api_key")).toBeTruthy(); // kunci buatan sendiri masuk AI models
    expect(within(screen.getByRole("group", { name: "Web search" })).getByText("Tavily")).toBeTruthy();
    expect(within(screen.getByRole("group", { name: "Coding agents" })).getByText("Claude Code token")).toBeTruthy();
    expect(screen.queryByText(/Telegram/)).toBeNull();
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
