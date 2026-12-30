import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AnswerRequestError, fetchTtsAudioInfo, findLiveChatTask, parseSseChunks, stopTask, streamAskUserResponse, streamChat, streamTaskEvents } from "./chat-sse";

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

  it("penolakan sebelum stream membawa code backend, atau http_<status>", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ detail: { code: "pending_branch_changed" } }), { status: 409 }));
    await expect(collect(streamAskUserResponse({ pendingId: "p", answers: [] }))).rejects.toMatchObject({ status: 409, code: "pending_branch_changed" });
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ detail: "no" }), { status: 404 }));
    const err = await collect(streamAskUserResponse({ pendingId: "p", answers: [] })).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AnswerRequestError);
    expect((err as AnswerRequestError).code).toBe("http_404");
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

  it("putus → reconnecting=true sebelum percobaan ulang, lalu false begitu frame berikutnya tiba (14b.9a)", async () => {
    let calls = 0;
    vi.stubGlobal("fetch", async () => {
      calls += 1;
      if (calls === 1) return response(sse('id: 1\ndata: {"type": "token", "text": "Ha"}\n\n'));
      return response(sse('id: 2\ndata: {"type": "done", "message": "Ha"}\n\n'));
    });
    const states: boolean[] = [];
    const frames = await collect(streamAskUserResponse({ pendingId: "p", answers: [], onReconnecting: (value) => states.push(value) }));
    expect(frames).toHaveLength(2);
    expect(states).toEqual([true, false]);
  });

  it("tanpa putus tidak pernah melaporkan reconnecting", async () => {
    vi.stubGlobal("fetch", async () => response(sse('id: 1\ndata: {"type": "done", "message": "x"}\n\n')));
    const states: boolean[] = [];
    await collect(streamAskUserResponse({ pendingId: "p", answers: [], onReconnecting: (value) => states.push(value) }));
    expect(states).toEqual([]);
  });

  it("penyambungan yang menyerah mengembalikan reconnecting ke false", async () => {
    vi.stubGlobal("fetch", async () => response(sse(": keepalive\n\n")));
    const states: boolean[] = [];
    const done = collect(streamAskUserResponse({ pendingId: "p", answers: [], onReconnecting: (value) => states.push(value) }));
    await vi.advanceTimersByTimeAsync(30_000);
    await done;
    expect(states[0]).toBe(true);
    expect(states.at(-1)).toBe(false);
  });

  it("task_status dan frame keadaan giliran lewat apa adanya dan menutup giliran", async () => {
    const fetchMock = vi.fn(async () =>
      response(
        sse(
          'id: 1\ndata: {"type": "todo_update", "items": [{"content": "a", "status": "pending"}]}\n\n',
          'id: 2\ndata: {"type": "goal_update", "phase": "active", "step": 1, "max_steps": 5, "reason": ""}\n\n',
          'id: 3\ndata: {"type": "background_update", "id": "b1", "title": "x", "status": "running"}\n\n',
          'id: 4\ndata: {"type": "task_status", "status": "budget_exceeded", "message": "limit"}\n\n',
        ),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const frames = await collect(streamAskUserResponse({ pendingId: "p", answers: [] }));
    expect(frames.map((f) => (f as { type: string }).type)).toEqual(["todo_update", "goal_update", "background_update", "task_status"]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("muat ulang: findLiveChatTask memilih run chat yang berjalan dan streamTaskEvents memutar ulang dari after=0", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      calls.push(url);
      if (url.includes("/api/tasks?")) {
        return new Response(
          JSON.stringify({
            tasks: [
              { id: "old", kind: "chat", status: "completed", conversation_id: "c1" },
              { id: "bg", kind: "background", status: "running", conversation_id: "c1" },
              { id: "live", kind: "chat", status: "running", conversation_id: "c1" },
            ],
          }),
          { status: 200 },
        );
      }
      return response(sse('id: 1\ndata: {"type": "token", "text": "a"}\n\n', 'id: 2\ndata: {"type": "done", "message": "a"}\n\n'), "live");
    });
    const live = await findLiveChatTask("c1");
    expect(live).toEqual({ id: "live", conversation_id: "c1" });
    expect(calls[0]).toBe("http://127.0.0.1:8000/api/tasks?conversation_id=c1&limit=10");
    const frames = await collect(streamTaskEvents({ taskId: "live" }));
    expect(frames).toHaveLength(2);
    expect(calls[1]).toBe("http://127.0.0.1:8000/api/tasks/live/events?after=0");
  });

  it("findLiveChatTask: tanpa run hidup atau galat jaringan menghasilkan null", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ tasks: [{ id: "x", kind: "chat", status: "completed" }] }), { status: 200 }));
    await expect(findLiveChatTask("c1")).resolves.toBeNull();
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("offline");
    });
    await expect(findLiveChatTask("c1")).resolves.toBeNull();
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

  it("mengirim satu field `skills` per nama dan memetakan penolakan skill ke ChatSkillError (38.2b1)", async () => {
    expect((await run({ skills: ["pdf", "docx"] })).getAll("skills")).toEqual(["pdf", "docx"]);
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ detail: { code: "skill_disabled", message: "Off." } }), { status: 400 }));
    await expect(streamChat({ message: "x", conversationId: null, incognito: false, userName: "u", skills: ["pdf"] }).next()).rejects.toMatchObject({ name: "ChatSkillError", message: "Off." });
  });
});
