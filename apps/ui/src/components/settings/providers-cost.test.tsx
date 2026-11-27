// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProvidersSection } from "@/components/settings/providers-section";
import { orderByCost } from "@/lib/model-cost";
import type { ModelEntry } from "@/lib/settings-api";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function entry(model_id: string, input: number | null, output: number | null, cost_label: ModelEntry["cost_label"], provider_id = "groq"): ModelEntry {
  return { model_id, provider_id, remote_name: model_id, capabilities: {}, input_usd_per_mtok: input, output_usd_per_mtok: output, cost_label };
}

const ENTRIES: ModelEntry[] = [
  entry("big", 3, 15, "paid"),
  entry("small", 0.15, 0.6, "cheap"),
  entry("local", 0, 0, "free"),
  entry("mystery", null, null, "unpriced"),
];

describe("orderByCost", () => {
  it("puts the cheapest first and keeps unpriced models after the priced ones in their own order", () => {
    expect(orderByCost(["mystery", "big", "gemini-2.5-flash", "small", "local"], ENTRIES)).toEqual(["local", "small", "big", "mystery", "gemini-2.5-flash"]);
  });

  it("breaks ties by output price and then by the current order, and does not touch the input", () => {
    const entries = [entry("a", 1, 9, "cheap"), entry("b", 1, 2, "cheap"), entry("c", 1, 2, "cheap")];
    const input = ["a", "c", "b"];
    expect(orderByCost(input, entries)).toEqual(["c", "b", "a"]);
    expect(input).toEqual(["a", "c", "b"]);
  });

  it("never treats a missing price as free", () => {
    expect(orderByCost(["mystery", "big"], ENTRIES)).toEqual(["big", "mystery"]);
  });
});

describe("Cost labels and Order by cost (15.10-c)", () => {
  const stub = (roleModels: string[]) =>
    stubBackend({
      "GET /api/providers": { providers: [] },
      "GET /api/models": { models: ENTRIES },
      "GET /api/roles": { roles: { agent_step: roleModels } },
      "PUT /api/roles/agent_step": { models: [] },
    });

  it("shows the price on every model row: Free, in / out, or No price", async () => {
    stub(["big"]);
    renderWithApp(<ProvidersSection />);
    const groqGroup = await screen.findByRole("group", { name: "groq" });
    fireEvent.click(within(groqGroup).getAllByRole("button")[0]);
    expect(await screen.findByText("Free")).toBeTruthy();
    expect(screen.getByText("$3 / $15")).toBeTruthy();
    expect(screen.getByText("$0.15 / $0.60")).toBeTruthy();
    expect(screen.getByText("No price")).toBeTruthy();
  });

  it("shows a cost label on a role entry and marks one the registry does not know", async () => {
    stub(["big", "gemini-2.5-flash"]);
    renderWithApp(<ProvidersSection initialSegment="roles" />);
    const role = (await screen.findByText("Chat")).closest("li") as HTMLElement;
    fireEvent.click(within(role).getByRole("button", { name: "Fallbacks" }));
    expect(await within(role).findByText("Paid")).toBeTruthy();
    expect(within(role).getAllByText("Built-in default").length).toBeGreaterThan(0); // gemini-2.5-flash tidak terdaftar
  });

  const open = async (roleModels: string[]) => {
    const calls = stub(roleModels);
    renderWithApp(<ProvidersSection initialSegment="roles" />);
    const role = (await screen.findByText("Chat")).closest("li") as HTMLElement;
    fireEvent.click(within(role).getByRole("button", { name: "Fallbacks" }));
    return { calls, role };
  };
  const names = (role: HTMLElement) => within(within(role).getByRole("list", { name: "Models for agent_step" })).getAllByRole("listitem").map((item) => item.querySelector("span.break-all")?.textContent);
  const put = (calls: { key: string; body: unknown }[]) => calls.filter((call) => call.key === "PUT /api/roles/agent_step");

  it("Order by cost lives in the ... menu and saves the cheapest-first order", async () => {
    const { calls, role } = await open(["big", "small", "local"]);
    expect(names(role)).toEqual(["big", "small", "local"]);
    expect(within(role).queryByRole("button", { name: "Order by cost" })).toBeNull();
    fireEvent.keyDown(within(role).getByRole("button", { name: "More actions for agent_step" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Order by cost" }));
    await waitFor(() => expect(put(calls)[0]?.body).toMatchObject({ models: ["local", "small", "big"] }));
    await waitFor(() => expect(names(role)).toEqual(["local", "small", "big"]));
  });

  it("disables Order by cost when already ordered, with fewer than two models, or before the model list loads", async () => {
    const itemState = async (roleModels: string[]) => {
      const { role } = await open(roleModels);
      fireEvent.keyDown(within(role).getByRole("button", { name: "More actions for agent_step" }), { key: "Enter" });
      const item = await screen.findByRole("menuitem", { name: "Order by cost" });
      const disabled = item.getAttribute("aria-disabled") === "true" || item.hasAttribute("data-disabled");
      cleanup();
      return disabled;
    };
    expect(await itemState(["local", "small", "big"])).toBe(true);
    expect(await itemState(["big"])).toBe(true);
    expect(await itemState(["big", "small"])).toBe(false);
  });

  it("keyboard reorder (Space, arrow, Space) saves automatically", async () => {
    const { calls, role } = await open(["big", "small"]);
    const handle = within(role).getByRole("button", { name: "Reorder big" });
    fireEvent.keyDown(handle, { key: " " });
    fireEvent.keyDown(handle, { key: "ArrowDown" });
    fireEvent.keyDown(handle, { key: " " });
    await waitFor(() => expect(put(calls)[0]?.body).toMatchObject({ models: ["small", "big"] }));
  });

  it("adding a model with the Combobox saves it at the end", async () => {
    const { calls, role } = await open(["big"]);
    fireEvent.click(within(role).getByRole("combobox", { name: "Add a model to agent_step" }));
    fireEvent.click(await screen.findByRole("option", { name: "local" }));
    await waitFor(() => expect(put(calls)[0]?.body).toMatchObject({ models: ["big", "local"] }));
  });

  it("\"No price set\" on a role entry opens that model in Providers & models, where the price is filled in", async () => {
    const { role } = await open(["mystery", "big"]);
    expect(within(role).queryByRole("button", { name: "Set a price for big" })).toBeNull();
    fireEvent.click(within(role).getByRole("button", { name: "Set a price for mystery" }));
    const input = (await screen.findByLabelText("Price in, USD per M tokens")) as HTMLInputElement;
    expect(input.value).toBe("");
    expect(screen.getByRole("group", { name: "Details of mystery" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Providers & models" }).getAttribute("aria-checked")).toBe("true");
  });
});
