// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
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
    fireEvent.change(await screen.findByLabelText("New key name"), { target: { value: "openrouter_api_key" } });
    fireEvent.change(screen.getByLabelText("New key value"), { target: { value: "sk-or-test-value" } });
    fireEvent.click(screen.getByRole("button", { name: "Add key" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/secrets/openrouter_api_key")?.body).toEqual({ value: "sk-or-test-value" }));
  });

  it("rejects names that the backend would refuse", async () => {
    stubBackend({ "GET /api/secrets": SECRETS });
    renderWithApp(<KeysSection />);
    fireEvent.change(await screen.findByLabelText("New key name"), { target: { value: "OpenRouter Key" } });
    fireEvent.change(screen.getByLabelText("New key value"), { target: { value: "x" } });
    expect((screen.getByRole("button", { name: "Add key" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/lowercase letters, digits and _/, { selector: "p.text-destructive-text" })).toBeTruthy();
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
