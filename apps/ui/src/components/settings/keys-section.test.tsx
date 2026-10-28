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
