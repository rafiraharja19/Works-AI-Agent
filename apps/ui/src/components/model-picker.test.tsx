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
  { id: "claude-sonnet-5-5", provider_id: "anthropic" },
];

async function openMenu() {
  const trigger = await screen.findByRole("button", { name: /^Model:/ });
  fireEvent.keyDown(trigger, { key: "Enter" });
  return trigger;
}

describe("ModelPicker (14b.10a-2)", () => {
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

  it("menampilkan model terpilih, daftar dengan penyedia, centang, dan More models", async () => {
    stubBackend({ "GET /api/conversations/c1/model": { model: "claude-sonnet-5-5", available: AVAILABLE } });
    renderWithApp(<ModelPicker conversationId="c1" />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Model: claude-sonnet-5-5" })).toBeTruthy());
    await openMenu();
    const items = await screen.findAllByRole("menuitem");
    expect(items.map((item) => item.textContent)).toEqual([
      "AutoWorks picks the model for each task",
      "gemini-3.5-progemini",
      "claude-sonnet-5-5anthropic",
      "More models…",
    ]);
    expect(items[2]!.querySelector("svg")).not.toBeNull();
    expect(items[1]!.querySelector("svg")).toBeNull();
    expect(screen.getByRole("menuitem", { name: "More models…" }).getAttribute("href")).toContain("/settings");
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
});
