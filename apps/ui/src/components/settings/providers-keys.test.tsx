// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProvidersSection } from "@/components/settings/providers-section";
import { ConfirmHost } from "@/lib/confirm";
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
    // Re-enable keys ada di menu ⋯ dan hanya untuk provider yang punya kunci tidak aktif; baris paling banyak dua tombol.
    expect(screen.queryByText("Re-enable keys")).toBeNull();
    const rowButtons = (name: string) => within(screen.getByText(name).closest("li") as HTMLElement).getAllByRole("button").length;
    expect(rowButtons("Groq")).toBeLessThanOrEqual(2);
    expect(rowButtons("Solo")).toBeLessThanOrEqual(2);
    fireEvent.keyDown(screen.getByRole("button", { name: "More actions for Groq" }), { key: "Enter" });
    expect(await screen.findByRole("menuitem", { name: "Re-enable keys" })).toBeTruthy();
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
    fireEvent.keyDown(await screen.findByRole("button", { name: "More actions for Groq" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Re-enable keys" }));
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

  it("turns off Reads images in the model details and keeps other capabilities when saving", async () => {
    const calls = stubBackend({ "GET /api/providers": { providers: [SINGLE] }, "GET /api/models": { models: [MODEL] }, "GET /api/roles": { roles: {} }, "PUT /api/models/alpha/one": {} });
    renderWithApp(<ProvidersSection />);
    const soloGroup = await screen.findByRole("group", { name: "Solo" });
    fireEvent.click(within(soloGroup).getAllByRole("button")[0]);
    fireEvent.click(await screen.findByRole("button", { name: /alpha\/one/ }));
    const toggle = await screen.findByRole("switch", { name: "Reads images" });
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/models/alpha/one")?.body).toMatchObject({ capabilities: { vision: false, max_output_tokens: 1000 } }));
  });

  it("picks the first model of a role and keeps the old ones as fallbacks", async () => {
    const calls = stubBackend({
      "GET /api/providers": { providers: [SINGLE] },
      "GET /api/models": { models: [MODEL, { ...MODEL, model_id: "beta/two", remote_name: "beta/two" }] },
      "GET /api/roles": { roles: { agent_step: ["alpha/one"] } },
      "PUT /api/roles/agent_step": { models: [] },
    });
    renderWithApp(<ProvidersSection initialSegment="roles" />);
    await screen.findByRole("combobox", { name: "Chat model" });
    pickOption("Chat model", "beta/two");
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/roles/agent_step")?.body).toMatchObject({ models: ["beta/two", "alpha/one"] }));
  });
});

describe("Model details (L3.3, 22.2-r)", () => {
  const MODEL = { model_id: "alpha/one", provider_id: "solo", remote_name: "alpha/one", capabilities: { max_output_tokens: 8192 }, input_usd_per_mtok: null, output_usd_per_mtok: null };
  it("shows labelled fields and who uses the model, not raw JSON or filler text", async () => {
    stubBackend({ "GET /api/providers": { providers: [SINGLE] }, "GET /api/models": { models: [MODEL] }, "GET /api/roles": { roles: { agent_step: ["alpha/one"] } } });
    renderWithApp(<ProvidersSection />);
    const soloGroup = await screen.findByRole("group", { name: "Solo" });
    fireEvent.click(within(soloGroup).getAllByRole("button")[0]);
    fireEvent.click(await screen.findByRole("button", { name: /alpha\/one/ }));
    const group = await screen.findByRole("group", { name: "Details of alpha/one" });
    expect((within(group).getByLabelText("Max output tokens") as HTMLInputElement).value).toBe("8192");
    expect(within(group).getByText("Used by: Chat")).toBeTruthy();
    expect(screen.queryByText("What this model can do.")).toBeNull();
    expect(group.textContent).not.toContain("{");
  });
});

describe("Setup status invalidation on provider mutations", () => {
  it("invalidates setup-status when saving or deleting a provider", async () => {
    const calls = stubBackend({
      "GET /api/providers": { providers: [SINGLE] },
      "GET /api/models": { models: [] },
      "GET /api/roles": { roles: {} },
      "PUT /api/providers/solo": { provider: SINGLE },
      "DELETE /api/providers/solo": { ok: true },
    });
    const { client } = renderWithApp(
      <>
        <ConfirmHost />
        <ProvidersSection />
      </>,
    );
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const row = (await screen.findByText("Solo")).closest("li") as HTMLElement;
    fireEvent.click(within(row).getByRole("button", { name: "Edit" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(calls.some((call) => call.key === "PUT /api/providers/solo")).toBe(true));
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ["setup-status"] }));

    invalidate.mockClear();
    fireEvent.keyDown(screen.getByRole("button", { name: "More actions for Solo" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Delete…" }));
    fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
    await waitFor(() => expect(calls.some((call) => call.key === "DELETE /api/providers/solo")).toBe(true));
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ["setup-status"] }));
  });
});
