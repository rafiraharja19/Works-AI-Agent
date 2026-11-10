// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProvidersSection } from "@/components/settings/providers-section";
import { McpForm } from "@/components/settings/access-section";
import { renderWithApp, stubBackend } from "@/test/render";
import { pickOption, selectedLabel } from "@/test/pick-option";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const PROVIDER = { id: "groq", kind: "openai_compat", name: "Groq", base_url: "https://api.groq.test/v1", api_key_ref: "env:K", extra_key_refs: [], keys: [], key_strategy: "round_robin", enabled: true, daily_request_limit: null, builtin: false, usage_today: { requests: 0, input_tokens: 0, output_tokens: 0 }, has_key: true };

describe("Providers pane controls (14b.17b)", () => {
  it("offers the Gemini type as disabled with its reason as a tooltip, and saves the Enabled switch", async () => {
    const calls = stubBackend({ "GET /api/providers": { providers: [PROVIDER] }, "GET /api/models": { models: [] }, "GET /api/roles": { roles: {} }, "PUT /api/providers/groq": { provider: PROVIDER } });
    renderWithApp(<ProvidersSection />);
    const row = (await screen.findByText("Groq")).closest("li") as HTMLElement;
    fireEvent.click(within(row).getByRole("button", { name: "Edit" }));
    fireEvent.click(await screen.findByRole("combobox", { name: "Type" }));
    const gemini = within(screen.getByRole("listbox")).getByRole("option", { name: /Google Gemini/ });
    expect(gemini.getAttribute("aria-disabled")).toBe("true");
    expect(gemini.getAttribute("title")).toMatch(/built-in/);
    fireEvent.click(gemini);
    expect(selectedLabel("Type")).toMatch(/OpenAI-compatible/);
    fireEvent.keyDown(screen.getByRole("listbox"), { key: "Escape" });
    const enabled = screen.getByRole("switch", { name: "Enabled" });
    expect(enabled.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(enabled);
    expect(enabled.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/providers/groq")?.body).toMatchObject({ enabled: false, kind: "openai_compat" }));
  });

  it("adds a registered model to a role through the searchable list", async () => {
    stubBackend({
      "GET /api/providers": { providers: [PROVIDER] },
      "GET /api/models": { models: [{ model_id: "alpha/one", provider_id: "groq", remote_name: "alpha/one", capabilities: {}, input_usd_per_mtok: null, output_usd_per_mtok: null }, { model_id: "beta/two", provider_id: "groq", remote_name: "beta/two", capabilities: {}, input_usd_per_mtok: null, output_usd_per_mtok: null }] },
      "GET /api/roles": { roles: { light: [] } },
    });
    renderWithApp(<ProvidersSection />);
    const light = (await screen.findByText("Fast tasks, titles and risk check")).closest("li") as HTMLElement;
    fireEvent.click(within(light).getByRole("button", { name: "Fallbacks" }));
    await screen.findByRole("combobox", { name: "Add a model to light" });
    expect(selectedLabel("Add a model to light")).toBe("Add a model…");
    expect((within(light).getByRole("button", { name: "Add" }) as HTMLButtonElement).disabled).toBe(true);
    pickOption("Add a model to light", "beta/two", { filter: "beta" });
    expect(selectedLabel("Add a model to light")).toBe("beta/two");
    fireEvent.click(within(light).getByRole("button", { name: "Add" }));
    expect(await screen.findByLabelText("Remove beta/two")).toBeTruthy();
    expect(selectedLabel("Add a model to light")).toBe("Add a model…");
  });
});

describe("Access pane controls (14b.17b)", () => {
  it("chooses the transport and trust with Select and the OAuth requirement with a switch", async () => {
    stubBackend({});
    renderWithApp(<McpForm onDone={() => {}} />);
    await screen.findByRole("combobox", { name: "Transport" });
    pickOption("Transport", "Remote URL (HTTP)");
    const oauth = await screen.findByRole("switch", { name: "This server needs me to sign in (OAuth)" });
    expect(oauth.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(oauth);
    expect(oauth.getAttribute("aria-checked")).toBe("true");
    pickOption("Trust", "Allow read-only tools");
    expect(selectedLabel("Trust")).toBe("Allow read-only tools");
  });
});
