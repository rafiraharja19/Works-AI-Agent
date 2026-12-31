import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiFetch, apiJson, getConnection, saveConnection, clearConnection } from "./api";

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
}

beforeEach(() => {
  vi.stubGlobal("window", { localStorage: memoryStorage() });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("getConnection", () => {
  it("memakai alamat bawaan tanpa token", () => {
    expect(getConnection()).toEqual({ apiBase: "http://127.0.0.1:8000", token: null });
  });

  it("window.works (Electron) menang atas localStorage dan membuang garis miring akhir", () => {
    saveConnection({ apiBase: "http://127.0.0.1:9999", token: "dari-storage" });
    (window as unknown as { works: unknown }).works = { apiBase: "http://127.0.0.1:7777/", token: "dari-preload" };
    expect(getConnection()).toEqual({ apiBase: "http://127.0.0.1:7777", token: "dari-preload" });
  });

  it("saveConnection dan clearConnection bekerja lewat localStorage", () => {
    saveConnection({ apiBase: "http://127.0.0.1:1234", token: "t" });
    expect(getConnection()).toEqual({ apiBase: "http://127.0.0.1:1234", token: "t" });
    clearConnection();
    expect(getConnection().token).toBeNull();
  });
});

describe("apiFetch / apiJson", () => {
  it("menambahkan header Bearer dan mengirim JSON", async () => {
    saveConnection({ apiBase: "http://127.0.0.1:8000", token: "rahasia" });
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const body = await apiJson<{ ok: boolean }>("/api/x", { method: "POST", json: { a: 1 } });
    expect(body.ok).toBe(true);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://127.0.0.1:8000/api/x");
    const headers = new Headers(init.headers);
    expect(headers.get("Authorization")).toBe("Bearer rahasia");
    expect(headers.get("Content-Type")).toBe("application/json");
    expect(init.body).toBe('{"a":1}');
  });

  it("401 menjadi ApiError unauthorized dan memberi tahu pendengar", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ detail: { code: "token_required" } }), { status: 401 }));
    await expect(apiFetch("/api/x")).rejects.toMatchObject({ kind: "unauthorized", status: 401, code: "token_required" });
  });

  it("galat HTTP lain membawa status, kode, dan pesan dari detail", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ detail: { code: "archive_conflict", message: "berubah" } }), { status: 409 }));
    const error = await apiFetch("/api/x").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ kind: "http", status: 409, code: "archive_conflict", message: "berubah" });
  });

  it("422 mentah (detail[]) dipetakan per kolom", async () => {
    const detail = [
      { loc: ["body", "name"], msg: "Field required", type: "missing" },
      { loc: ["body", "env", "KEY"], msg: "Too short", type: "x" },
      { loc: ["body", "name"], msg: "Kedua", type: "x" },
      { loc: ["body"], msg: "Bad body", type: "x" },
    ];
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ detail }), { status: 422 }));
    const error = await apiFetch("/api/x").catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 422, code: "validation_error", fields: { name: "Field required", "env.KEY": "Too short", "": "Bad body" } });
  });

  it("422 terbungkus backend ({code, errors}) dipetakan per kolom", async () => {
    const detail = { code: "validation_error", message: "The request is not valid.", errors: [{ loc: ["query", "limit"], msg: "Too big" }] };
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ detail }), { status: 422 }));
    await expect(apiFetch("/api/x")).rejects.toMatchObject({ code: "validation_error", fields: { limit: "Too big" } });
  });

  it("jaringan putus menjadi ApiError offline", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("Failed to fetch");
    });
    await expect(apiFetch("/api/x")).rejects.toMatchObject({ kind: "offline" });
  });
});

// Gerbang remote mengunci sumber setelah 10 token salah/kosong per menit, termasuk untuk token sah sesudahnya.
describe("apiFetch di browser remote", () => {
  const ok = () => new Response("{}", { status: 200 });
  const rejected = () => new Response(JSON.stringify({ detail: { code: "device_token_required" } }), { status: 401 });
  const burst = () => Promise.allSettled(Array.from({ length: 11 }, () => apiFetch("/api/tasks")));
  const pair = (token: string) => saveConnection({ apiBase: "https://laptop.example.ts.net", token });

  beforeEach(() => {
    vi.stubEnv("DEV", false);
    vi.stubGlobal("window", { localStorage: memoryStorage(), location: { protocol: "https:", origin: "https://laptop.example.ts.net" } });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("belum dipasangkan: tidak ada permintaan yang keluar", async () => {
    const fetchMock = vi.fn(async () => rejected());
    vi.stubGlobal("fetch", fetchMock);
    const results = await burst();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(results[0]).toMatchObject({ status: "rejected", reason: { kind: "unauthorized", code: "device_token_required" } });
  });

  it("token basi: hanya satu permintaan keluar, lalu token dibuang", async () => {
    pair("basi-muat-ulang");
    const fetchMock = vi.fn(async () => rejected());
    vi.stubGlobal("fetch", fetchMock);
    await burst();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(getConnection().token).toBeNull();
  });

  it("token dicabut saat tab diam lalu aktif lagi: hanya satu permintaan keluar", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    pair("sah-lalu-dicabut");
    const fetchMock = vi.fn(async () => ok());
    vi.stubGlobal("fetch", fetchMock);
    await apiFetch("/api/tasks");
    fetchMock.mockImplementation(async () => rejected());
    fetchMock.mockClear();
    vi.setSystemTime(Date.now() + 31_000);
    await burst();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("/health (publik) tetap keluar tanpa token dan tidak membuktikan token", async () => {
    const fetchMock = vi.fn(async (url: string) => (url.endsWith("/health") ? ok() : rejected()));
    vi.stubGlobal("fetch", fetchMock);
    await apiFetch("/health");
    pair("basi-setelah-health");
    await apiFetch("/health");
    fetchMock.mockClear();
    await burst();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("token sah: semua permintaan keluar dengan token itu", async () => {
    pair("sah");
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => ok());
    vi.stubGlobal("fetch", fetchMock);
    const results = await burst();
    expect(results.every((result) => result.status === "fulfilled")).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(11);
    expect(new Headers(fetchMock.mock.calls[10][1].headers).get("Authorization")).toBe("Bearer sah");
  });

  it("jawaban 401 untuk token lama tidak membuang token yang baru dipasangkan", async () => {
    pair("lama");
    vi.stubGlobal("fetch", vi.fn(async () => (pair("baru"), rejected())));
    await apiFetch("/api/tasks").catch(() => {});
    expect(getConnection().token).toBe("baru");
  });
});
