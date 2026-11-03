import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchTtsAudioInfo, parseSseChunks, stopTask, streamAskUserResponse, streamChat } from "./chat-sse";

describe("parseSseChunks", () => {
  it("membaca frame yang diawali baris id (Last-Event-ID) dari backend", () => {
    const { frames, rest } = parseSseChunks(
      'id: 1\ndata: {"type": "status", "stage": "context"}\n\nid: 2\ndata: {"type": "token", "text": "Halo"}\n\n',
    );
    expect(frames).toEqual([
      { type: "status", stage: "context" },
      { type: "token", text: "Halo" },
    ]);
    expect(rest).toBe("");
  });

  it("tetap membaca frame tanpa id dan menahan frame yang belum lengkap", () => {
    const { frames, rest } = parseSseChunks('data: {"type": "token", "text": "a"}\n\ndata: {"type": "tok');
    expect(frames).toEqual([{ type: "token", text: "a" }]);
    expect(rest).toBe('data: {"type": "tok');
  });

  it("mengabaikan komentar, frame korup, dan menerima CRLF", () => {
    const { frames } = parseSseChunks(': ping\n\ndata: {bukan json}\n\nid: 3\r\ndata: {"type": "done"}\r\n\n');
    expect(frames).toEqual([{ type: "done" }]);
  });
});

describe("sambung ulang SSE dan stop", () => {
  function sse(...chunks: string[]) {
    const encoder = new TextEncoder();
    return new ReadableStream<Uint8Array>({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
        controller.close();
      },
    });
  }

  function response(body: ReadableStream<Uint8Array>, taskId: string | null = "t-1") {
    return new Response(body, { status: 200, headers: taskId ? { "X-Task-Id": taskId } : {} });
  }

  async function collect(iterable: AsyncGenerator<unknown>) {
    const out: unknown[] = [];
    for await (const item of iterable) out.push(item);
    return out;
  }

  beforeEach(() => {
    vi.stubGlobal("window", { localStorage: { getItem: () => JSON.stringify({ apiBase: "http://127.0.0.1:8000", token: "tok" }), setItem: () => {}, removeItem: () => {} } });
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("stream putus tanpa frame penutup disambung dari id terakhir dan tidak menghilangkan frame", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      calls.push(url);
      if (calls.length === 1)
        return response(sse('id: 1\ndata: {"type": "status", "stage": "generating"}\n\nid: 2\ndata: {"type": "token", "text": "Ha"}\n\n'));
      return response(sse('id: 3\ndata: {"type": "token", "text": "lo"}\n\nid: 4\ndata: {"type": "done", "message": "Halo"}\n\n'));
    });
    const seen: string[] = [];
    const frames = await collect(streamAskUserResponse({ pendingId: "p", answers: [], onTaskId: (id) => seen.push(id) }));
    expect(frames.map((f) => (f as { type: string }).type)).toEqual(["status", "token", "token", "done"]);
    expect(seen).toEqual(["t-1"]);
    expect(calls[1]).toBe("http://127.0.0.1:8000/api/tasks/t-1/events?after=2");
  });

  it("tidak menyambung ulang bila frame penutup sudah diterima", async () => {
    const fetchMock = vi.fn(async () => response(sse('id: 1\ndata: {"type": "done", "message": "x"}\n\n')));
    vi.stubGlobal("fetch", fetchMock);
    await collect(streamAskUserResponse({ pendingId: "p", answers: [] }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("tanpa X-Task-Id stream yang putus berakhir apa adanya (perilaku lama)", async () => {
    const fetchMock = vi.fn(async () => response(sse('data: {"type": "token", "text": "a"}\n\n'), null));
    vi.stubGlobal("fetch", fetchMock);
    const frames = await collect(streamAskUserResponse({ pendingId: "p", answers: [] }));
    expect(frames).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("berhenti setelah batas sambung ulang bila backend terus memutus", async () => {
    const fetchMock = vi.fn(async () => response(sse(": keepalive\n\n")));
    vi.stubGlobal("fetch", fetchMock);
    const done = collect(streamAskUserResponse({ pendingId: "p", answers: [] }));
    await vi.advanceTimersByTimeAsync(30_000); // lewati jeda antar-percobaan
    await done;
    expect(fetchMock.mock.calls.length).toBeLessThanOrEqual(8);
    expect(fetchMock.mock.calls.length).toBeGreaterThan(1);
  });

  it("stopTask memanggil POST /api/tasks/{id}/stop dengan token dan menelan galat", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 409 }));
    vi.stubGlobal("fetch", fetchMock);
    await stopTask("t 1");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://127.0.0.1:8000/api/tasks/t%201/stop");
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("Authorization")).toBe("Bearer tok");
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("offline");
    });
    await expect(stopTask("t")).resolves.toBeUndefined();
  });
});

describe("fetchTtsAudioInfo", () => {
  beforeEach(() => {
    vi.stubGlobal("window", { localStorage: { getItem: () => JSON.stringify({ apiBase: "http://127.0.0.1:8000", token: "tok" }), setItem: () => {}, removeItem: () => {} } });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("menandai audio yang hanya membacakan bagian awal", async () => {
    vi.stubGlobal("fetch", async () => new Response("RIFF", { status: 200, headers: { "X-TTS-Truncated": "1" } }));
    expect((await fetchTtsAudioInfo("teks panjang")).truncated).toBe(true);
  });

  it("tanpa header berarti seluruh teks dibacakan", async () => {
    vi.stubGlobal("fetch", async () => new Response("RIFF", { status: 200 }));
    expect((await fetchTtsAudioInfo("teks pendek")).truncated).toBe(false);
  });
});

describe("streamChat model awal (14b.10a-R)", () => {
  const run = async (extra: Record<string, unknown>) => {
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode(["id: 1", 'data: {"type": "done", "message": "x"}', "", ""].join("\n")));
        controller.close();
      },
    });
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response(body, { status: 200, headers: { "X-Task-Id": "t-1" } }));
    vi.stubGlobal("window", { localStorage: { getItem: () => JSON.stringify({ apiBase: "http://127.0.0.1:8000", token: "tok" }), setItem: () => {}, removeItem: () => {} } });
    vi.stubGlobal("fetch", fetchMock);
    const frames: unknown[] = [];
    for await (const frame of streamChat({ message: "halo", conversationId: null, incognito: false, userName: "u", ...extra })) frames.push(frame);
    return fetchMock.mock.calls[0]![1]!.body as FormData;
  };

  it("mengirim field model hanya bila diberikan", async () => {
    expect((await run({ model: "claude-x" })).get("model")).toBe("claude-x");
    expect((await run({})).get("model")).toBeNull();
  });
});
