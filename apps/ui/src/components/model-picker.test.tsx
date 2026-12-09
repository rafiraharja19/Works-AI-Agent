// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ModelPicker } from "@/components/model-picker";
import { peekPendingModel, setPendingModel } from "@/lib/pending-model";
import { renderWithApp, stubBackend } from "@/test/render";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

afterEach(() => {
  setPendingModel(null);
  cleanup();
  vi.unstubAllGlobals();
});

const AVAILABLE = [
  { id: "gemini-3.5-pro", provider_id: "gemini" },
  { id: "gemini-3-flash", provider_id: "gemini" },
  { id: "claude-sonnet-5-5", provider_id: "anthropic" },
  { id: "my-custom-model", provider_id: "acme-proxy" },
];

async function openMenu() {
  const trigger = await screen.findByRole("button", { name: /^Model:/ });
  fireEvent.keyDown(trigger, { key: "Enter" });
  return trigger;
}

describe("ModelPicker (14b.10a-2 & 25d.3)", () => {
  it("tanpa percakapan tersimpan tetap bisa dipilih dan pilihannya disimpan untuk pesan pertama", async () => {
    stubBackend({ "GET /api/models": { models: [], selectable: AVAILABLE } });
    renderWithApp(<ModelPicker conversationId={null} />);
    const trigger = await screen.findByRole("button", { name: "Model: Auto" });
    expect((trigger as HTMLButtonElement).disabled).toBe(false);
    fireEvent.keyDown(trigger, { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: /claude-sonnet-5-5/ }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Model: claude-sonnet-5-5" })).toBeTruthy());
    expect(peekPendingModel()).toBe("claude-sonnet-5-5");
    fireEvent.keyDown(screen.getByRole("button", { name: /^Model:/ }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: /^Auto/ }));
    await waitFor(() => expect(peekPendingModel()).toBeNull());
  });

  it("mengelompokkan model per provider dengan logo lokal/cadangan, menghilangkan provider_id per baris, dan menampilkan Manage models", async () => {
    stubBackend({ "GET /api/conversations/c1/model": { model: "claude-sonnet-5-5", available: AVAILABLE } });
    renderWithApp(<ModelPicker conversationId="c1" />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Model: claude-sonnet-5-5" })).toBeTruthy());
    await openMenu();

    const groups = document.querySelectorAll("[data-provider-group]");
    expect([...groups].map((g) => g.getAttribute("data-provider-group"))).toEqual(["gemini", "anthropic", "acme-proxy"]);
    expect(screen.getByText("Google Gemini")).toBeTruthy();
    expect(screen.getByText("Anthropic")).toBeTruthy();
    expect(screen.getByText("acme-proxy")).toBeTruthy();

    const items = await screen.findAllByRole("menuitem");
    // Setiap baris model hanya berisi id model (provider_id mentah hilang dari baris), bukan "gemini-3.5-progemini"
    expect(items.map((item) => item.textContent)).toEqual([
      "AutoWorks picks the model for each task",
      "gemini-3.5-pro",
      "gemini-3-flash",
      "claude-sonnet-5-5",
      "Amy-custom-model",
      "Manage models…",
    ]);

    // Ikon untuk provider dikenal, cadangan huruf awal untuk provider tanpa SVG
    expect(items[1]!.querySelector('[data-provider-logo="gemini"][data-provider-logo-kind="img"] img')).not.toBeNull();
    expect(items[3]!.querySelector('[data-provider-logo="anthropic"][data-provider-logo-kind="svg"] svg')).not.toBeNull();
    expect(items[4]!.querySelector('[data-provider-logo="acme-proxy"][data-provider-logo-kind="fallback"]')?.textContent).toBe("A");

    // Centang hanya pada model aktif (direct child svg di DropdownMenuItem)
    expect(items[3]!.querySelector(":scope > svg")).not.toBeNull();
    expect(items[1]!.querySelector(":scope > svg")).toBeNull();

    const manage = screen.getByRole("menuitem", { name: "Manage models…" });
    expect(manage.getAttribute("href")).toContain("/settings");
  });

  it("membungkus daftar model dalam wadah gulir max-h-[300px] sementara Manage models berada di luar area gulir", async () => {
    const many = Array.from({ length: 14 }, (_, i) => ({
      id: `model-${i + 1}`,
      provider_id: i < 5 ? "gemini" : i < 10 ? "openai" : "ollama",
    }));
    stubBackend({ "GET /api/conversations/c1/model": { model: null, available: many } });
    renderWithApp(<ModelPicker conversationId="c1" />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Model: Auto" })).toBeTruthy());
    await openMenu();

    const scrollList = document.querySelector("[data-model-picker-list]") as HTMLElement | null;
    expect(scrollList).not.toBeNull();
    expect(scrollList!.className).toContain("max-h-[300px]");
    expect(scrollList!.className).toContain("overflow-y-auto");

    const manage = screen.getByRole("menuitem", { name: "Manage models…" });
    expect(scrollList!.contains(manage)).toBe(false);
  });

  it("memilih model memanggil PUT dengan id model, memilih Auto mengirim null", async () => {
    const calls = stubBackend({
      "GET /api/conversations/c1/model": { model: null, available: AVAILABLE },
      "PUT /api/conversations/c1/model": { model: "gemini-3.5-pro", cache_reset: true },
    });
    renderWithApp(<ModelPicker conversationId="c1" />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Model: Auto" })).toBeTruthy());
    await openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: /gemini-3.5-pro/ }));
    await waitFor(() => expect(calls.some((call) => call.key === "PUT /api/conversations/c1/model")).toBe(true));
    expect(calls.find((call) => call.key === "PUT /api/conversations/c1/model")?.body).toEqual({ model: "gemini-3.5-pro" });
  });

  it("pemicu menampilkan logo penyedia model terpilih di kiri nama; cadangan untuk penyedia tak dikenal; tanpa logo untuk Auto", async () => {
    stubBackend({ "GET /api/conversations/c1/model": { model: "claude-sonnet-5-5", available: AVAILABLE } });
    renderWithApp(<ModelPicker conversationId="c1" />);
    const trigger = await screen.findByRole("button", { name: "Model: claude-sonnet-5-5" });
    const logo = trigger.querySelector('[data-provider-logo="anthropic"]');
    expect(logo?.getAttribute("aria-hidden")).toBe("true");
    expect(logo?.nextElementSibling?.textContent).toBe("claude-sonnet-5-5");
    cleanup();

    stubBackend({ "GET /api/conversations/c1/model": { model: "my-custom-model", available: AVAILABLE } });
    renderWithApp(<ModelPicker conversationId="c1" />);
    const custom = await screen.findByRole("button", { name: "Model: my-custom-model" });
    expect(custom.querySelector('[data-provider-logo="acme-proxy"][data-provider-logo-kind="fallback"]')?.textContent).toBe("A");
    cleanup();

    stubBackend({ "GET /api/conversations/c1/model": { model: "ghost", available: [{ id: "ghost", provider_id: "" }] } });
    renderWithApp(<ModelPicker conversationId="c1" />);
    const empty = await screen.findByRole("button", { name: "Model: ghost" });
    expect(empty.querySelector('[data-provider-logo="unknown"]')?.textContent).toBe("?");
    cleanup();

    stubBackend({ "GET /api/conversations/c1/model": { model: null, available: AVAILABLE } });
    renderWithApp(<ModelPicker conversationId="c1" />);
    const auto = await screen.findByRole("button", { name: "Model: Auto" });
    expect(auto.querySelector("[data-provider-logo]")).toBeNull();
  });
});
