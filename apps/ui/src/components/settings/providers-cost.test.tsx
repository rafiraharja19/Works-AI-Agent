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

  it("shows a cost label on every registered model and on a role entry the registry does not know", async () => {
    stub(["big", "gemini-2.5-flash"]);
    renderWithApp(<ProvidersSection />);
    expect(await screen.findByText("Free")).toBeTruthy();
    expect(screen.getAllByText("Cheap").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Paid").length).toBeGreaterThan(0);
    expect(screen.getAllByText("No price set").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Built-in default").length).toBeGreaterThan(0); // gemini-2.5-flash tidak terdaftar
  });

  it("only rearranges the draft; nothing is saved until Save order", async () => {
    const calls = stub(["big", "small", "local"]);
    renderWithApp(<ProvidersSection />);
    const role = (await screen.findByText("Chat")).closest("li") as HTMLElement;
    fireEvent.click(within(role).getByRole("button", { name: "Fallbacks" }));
    const names = () => within(role).getAllByRole("listitem").map((item) => item.textContent ?? "").filter((text) => /^\d|1st/.test(text)).map((text) => text.replace(/^(1st|\d+)/, "").replace(/(Free|Cheap|Paid|No price set|Built-in default).*$/, ""));
    expect(names()).toEqual(["big", "small", "local"]);
    fireEvent.click(within(role).getByRole("button", { name: "Order by cost" }));
    await waitFor(() => expect(names()).toEqual(["local", "small", "big"]));
    expect(calls.some((call) => call.key === "PUT /api/roles/agent_step")).toBe(false);
    expect((within(role).getByRole("button", { name: "Order by cost" }) as HTMLButtonElement).disabled).toBe(true); // sudah berurutan
    fireEvent.click(within(role).getByRole("button", { name: "Save order" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/roles/agent_step")?.body).toMatchObject({ models: ["local", "small", "big"] }));
  });

  it("shows no cost labels and keeps Order by cost off until the model list has loaded", async () => {
    stubBackend({ "GET /api/providers": { providers: [] }, "GET /api/roles": { roles: { agent_step: ["big", "small"] } } }); // GET /api/models -> 404
    renderWithApp(<ProvidersSection />);
    const role = (await screen.findByText("Chat")).closest("li") as HTMLElement;
    fireEvent.click(within(role).getByRole("button", { name: "Fallbacks" }));
    expect(within(role).queryByText("Built-in default")).toBeNull();
    expect((within(role).getByRole("button", { name: "Order by cost" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("is disabled for a role with fewer than two models", async () => {
    stub(["big"]);
    renderWithApp(<ProvidersSection />);
    const role = (await screen.findByText("Chat")).closest("li") as HTMLElement;
    fireEvent.click(within(role).getByRole("button", { name: "Fallbacks" }));
    expect((within(role).getByRole("button", { name: "Order by cost" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
