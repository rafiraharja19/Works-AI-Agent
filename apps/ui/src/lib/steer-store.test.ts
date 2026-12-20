// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

let calls: Array<{ url: string; method: string }>;
let nextStatus: number;

beforeEach(() => {
  vi.resetModules();
  calls = [];
  nextStatus = 200;
  localStorage.setItem("works.connection", JSON.stringify({ apiBase: "http://127.0.0.1:8000", token: "t" }));
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url: String(url), method: init?.method ?? "GET" });
    if (nextStatus !== 200) return new Response(JSON.stringify({ detail: { code: nextStatus === 409 ? "no_active_run" : "steer_not_found", message: "x" } }), { status: nextStatus });
    return new Response(JSON.stringify({ id: "s1", text: "Use 2026", removed: true }), { status: 200 });
  }));
});

async function load() {
  const store = await import("@/lib/steer-store");
  const view = renderHook(() => store.useSteerNotes("c1"));
  return { store, view };
}

describe("steer-store (14c-6)", () => {
  it("catatan diterima server menunggu; frame disisipkan memindahkannya ke transkrip", async () => {
    const { store, view } = await load();
    await act(async () => { expect(await store.sendSteer("c1", "Use 2026")).toBe(true); });
    expect(view.result.current).toEqual([{ id: "s1", text: "Use 2026", state: "waiting" }]);
    act(() => store.settleSteer("c1", "s1"));
    expect(view.result.current).toEqual([]);
  });

  it("409 no_active_run: tidak menunggu, pemanggil mengantre biasa", async () => {
    nextStatus = 409;
    const { store, view } = await load();
    await act(async () => { expect(await store.sendSteer("c1", "x")).toBe(false); });
    expect(view.result.current).toEqual([]);
  });

  it("Stop menandai yang menunggu 'stopped'; giliran baru melepasnya", async () => {
    const { store, view } = await load();
    await act(async () => { await store.sendSteer("c1", "Use 2026"); });
    act(() => store.markSteerStopped("c1"));
    expect(view.result.current[0]?.state).toBe("stopped");
    act(() => store.clearSteer("c1"));
    expect(view.result.current).toEqual([]);
  });

  it("giliran selesai sebelum disisipkan: teks dikembalikan untuk dikirim biasa dan hilang dari daftar", async () => {
    const { store, view } = await load();
    await act(async () => { await store.sendSteer("c1", "Use 2026"); });
    let texts: string[] = [];
    act(() => { texts = store.takeUnusedSteer("c1", [{ id: "s1", text: "Use 2026" }]); });
    expect(texts).toEqual(["Use 2026"]);
    expect(view.result.current).toEqual([]);
    const heard = vi.fn();
    store.onSteerUnused(heard);
    store.emitSteerUnused(texts);
    expect(heard).toHaveBeenCalledWith(["Use 2026"], null);
  });

  it("Remove: DELETE ke server, daftar bersih; 404 (sudah disisipkan) = false", async () => {
    const { store, view } = await load();
    await act(async () => { await store.sendSteer("c1", "Use 2026"); });
    await act(async () => { expect(await store.removeSteer("c1", "s1")).toBe(true); });
    expect(calls.at(-1)).toMatchObject({ method: "DELETE" });
    expect(view.result.current).toEqual([]);
    nextStatus = 404;
    await act(async () => { expect(await store.removeSteer("c1", "s1")).toBe(false); });
  });
});
