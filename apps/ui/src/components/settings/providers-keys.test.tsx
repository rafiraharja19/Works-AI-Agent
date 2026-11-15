// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProvidersSection } from "@/components/settings/providers-section";
import { renderWithApp, stubBackend } from "@/test/render";
import { pickOption, selectedLabel } from "@/test/pick-option";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const BASE = {
  id: "groq",
  kind: "openai_compat",
  name: "Groq",
  base_url: "https://api.groq.test/v1",
  enabled: true,
  daily_request_limit: null,
  builtin: false,
  usage_today: { requests: 2, input_tokens: 10, output_tokens: 5 },
  has_key: true,
};

const POOL = {
  ...BASE,
  api_key_ref: "env:GROQ_KEY",
  extra_key_refs: ["env:GROQ_KEY_2", "secret:groq_three"],
  keys: [
    { ref: "env:GROQ_KEY", primary: true, state: "active", reason: null, cooldown_seconds: 0, has_key: true },
    { ref: "env:GROQ_KEY_2", primary: false, state: "cooldown", reason: null, cooldown_seconds: 42, has_key: true },
    { ref: "secret:groq_three", primary: false, state: "disabled", reason: "http_401", cooldown_seconds: 0, has_key: true },
  ],
};

const SINGLE = { ...BASE, id: "solo", name: "Solo", api_key_ref: "env:SOLO", extra_key_refs: [], keys: [{ ref: "env:SOLO", primary: true, state: "active", reason: null, cooldown_seconds: 0, has_key: true }] };

describe("Provider key order (15.10-d)", () => {
  it("shows the saved key order and sends the new choice when saving", async () => {
    const calls = stubBackend({
      "GET /api/providers": { providers: [{ ...POOL, key_strategy: "round_robin" }] },
      "GET /api/models": { models: [] },
      "GET /api/roles": { roles: {} },
      "PUT /api/providers/groq": { provider: POOL },
    });
    renderWithApp(<ProvidersSection />);
    const row = (await screen.findByText("Groq")).closest("li") as HTMLElement;
    fireEvent.click(within(row).getByRole("button", { name: "Edit" }));
    await screen.findByRole("combobox", { name: "Key order" });
    expect(selectedLabel("Key order")).toBe("Take turns");
    fireEvent.click(screen.getByRole("combobox", { name: "Key order" }));
    expect(within(screen.getByRole("listbox")).getAllByRole("option").map((option) => option.querySelector("span.truncate")?.textContent)).toEqual(["Take turns", "Main key first"]);
    fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: /Main key first/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/providers/groq")?.body).toMatchObject({ key_strategy: "priority" }));
  });

  it("defaults to taking turns for a provider that does not report an order yet", async () => {
    stubBackend({ "GET /api/providers": { providers: [POOL] }, "GET /api/models": { models: [] }, "GET /api/roles": { roles: {} } });
    renderWithApp(<ProvidersSection />);
    const row = (await screen.findByText("Groq")).closest("li") as HTMLElement;
    fireEvent.click(within(row).getByRole("button", { name: "Edit" }));
    await screen.findByRole("combobox", { name: "Key order" });
    expect(selectedLabel("Key order")).toBe("Take turns");
  });
});

describe("Provider key pool", () => {
  it("shows the state of every key of a pool, never a key value", async () => {
    stubBackend({ "GET /api/providers": { providers: [POOL, SINGLE] }, "GET /api/models": { models: [] }, "GET /api/roles": { roles: {} } });
    renderWithApp(<ProvidersSection />);
    expect(await screen.findByText("Cooling down (42 s)")).toBeTruthy();
    expect(screen.getByText("Disabled (HTTP 401)")).toBeTruthy();
    expect(screen.queryByText("env:GROQ_KEY_2")).toBeNull(); // ref env: hanya di Developer mode (L3.10)
    expect(screen.getByText("Key 2")).toBeTruthy();
    expect(screen.getByText("secret:groq_three")).toBeTruthy();
    expect(screen.getAllByText("Re-enable keys")).toHaveLength(1); // hanya provider yang punya kunci tidak aktif
  });

  it("shows env: references in Developer mode only", async () => {
    window.localStorage.setItem("works.developerMode", "1");
    stubBackend({ "GET /api/providers": { providers: [POOL] }, "GET /api/models": { models: [] }, "GET /api/roles": { roles: {} } });
    renderWithApp(<ProvidersSection />);
    expect(await screen.findByText("env:GROQ_KEY_2")).toBeTruthy();
    window.localStorage.setItem("works.developerMode", "0");
  });

  it("re-enables the keys of a provider", async () => {
    const calls = stubBackend({
      "GET /api/providers": { providers: [POOL] },
      "GET /api/models": { models: [] },
      "GET /api/roles": { roles: {} },
      "POST /api/providers/groq/keys/reset": { provider: POOL },
    });
    renderWithApp(<ProvidersSection />);
    fireEvent.click(await screen.findByRole("button", { name: "Re-enable keys" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/providers/groq/keys/reset")).toBe(true));
  });

  it("edits the extra keys one per line and sends them as a list", async () => {
    const calls = stubBackend({
      "GET /api/providers": { providers: [POOL] },
      "GET /api/models": { models: [] },
      "GET /api/roles": { roles: {} },
      "PUT /api/providers/groq": { provider: POOL },
    });
    renderWithApp(<ProvidersSection />);
    const row = (await screen.findByText("Groq")).closest("li") as HTMLElement;
    fireEvent.click(within(row).getByRole("button", { name: "Edit" }));
    const box = (await screen.findByLabelText(/Extra keys/)) as HTMLTextAreaElement;
    expect(box.value).toBe("env:GROQ_KEY_2\nsecret:groq_three");
    fireEvent.change(box, { target: { value: "env:GROQ_KEY_2\n\n  env:GROQ_KEY_3  \n" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/providers/groq")?.body).toMatchObject({ extra_key_refs: ["env:GROQ_KEY_2", "env:GROQ_KEY_3"] }));
  });
});

describe("Models & keys pane (8.2b)", () => {
  const REJECTED = { ...SINGLE, id: "anthropic", name: "Anthropic", keys: [{ ref: "env:A", primary: true, state: "disabled", reason: "http_401", cooldown_seconds: 0, has_key: true }] };
  const MODEL = { model_id: "alpha/one", provider_id: "solo", remote_name: "alpha/one", capabilities: { max_output_tokens: 1000 }, input_usd_per_mtok: null, output_usd_per_mtok: null };

  it("counts connected providers and flags a rejected key with a Replace key button", async () => {
    stubBackend({ "GET /api/providers": { providers: [POOL, SINGLE, REJECTED] }, "GET /api/models": { models: [] }, "GET /api/roles": { roles: {} } });
    renderWithApp(<ProvidersSection />);
    expect(await screen.findByText("· 2 connected")).toBeTruthy();
    expect(screen.getByText("Key rejected. Replace it to use Anthropic models.")).toBeTruthy();
    expect(screen.getByText("1 key")).toBeTruthy();
    expect(screen.getByText("3 keys · rotates on limit")).toBeTruthy();
    const row = screen.getByText("Anthropic").closest("li") as HTMLElement;
    fireEvent.click(within(row).getByRole("button", { name: "Replace key" }));
    expect(await screen.findByRole("button", { name: "Save changes" })).toBeTruthy();
  });

  it("toggles the Vision switch and keeps other capabilities", async () => {
    const calls = stubBackend({ "GET /api/providers": { providers: [SINGLE] }, "GET /api/models": { models: [MODEL] }, "GET /api/roles": { roles: {} }, "PUT /api/models/alpha/one": {} });
    renderWithApp(<ProvidersSection />);
    const toggle = await screen.findByRole("switch", { name: "Vision" });
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(toggle);
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/models/alpha/one")?.body).toMatchObject({ capabilities: { vision: false, max_output_tokens: 1000 } }));
  });

  it("picks the first model of a role and keeps the old ones as fallbacks", async () => {
    const calls = stubBackend({
      "GET /api/providers": { providers: [SINGLE] },
      "GET /api/models": { models: [MODEL, { ...MODEL, model_id: "beta/two", remote_name: "beta/two" }] },
      "GET /api/roles": { roles: { agent_step: ["alpha/one"] } },
      "PUT /api/roles/agent_step": { models: [] },
    });
    renderWithApp(<ProvidersSection />);
    await screen.findByRole("combobox", { name: "Chat model" });
    pickOption("Chat model", "beta/two");
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/roles/agent_step")?.body).toMatchObject({ models: ["beta/two", "alpha/one"] }));
  });
});

describe("Model capabilities list (L3.3)", () => {
  const MODEL = { model_id: "alpha/one", provider_id: "solo", remote_name: "alpha/one", capabilities: { max_output_tokens: 8192 }, input_usd_per_mtok: null, output_usd_per_mtok: null };
  it("shows capabilities as label + value rows, not raw JSON", async () => {
    stubBackend({ "GET /api/providers": { providers: [SINGLE] }, "GET /api/models": { models: [MODEL] }, "GET /api/roles": { roles: {} } });
    renderWithApp(<ProvidersSection />);
    const group = await screen.findByRole("group", { name: "Capabilities" });
    expect(within(group).getByText("Vision")).toBeTruthy();
    expect(within(group).getByRole("switch", { name: "Vision" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.queryByText(/Click to toggle/)).toBeNull();
    expect(screen.getByText("What this model can do.")).toBeTruthy();
    expect(within(group).getByText("Max output")).toBeTruthy();
    expect(within(group).getByText("8192")).toBeTruthy();
    expect(group.textContent).not.toContain("{");
  });
});
