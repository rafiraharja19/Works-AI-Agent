import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import { parseResearchJob, researchElapsed } from "../src/lib/research/types.ts";
import type { ResearchTransport } from "../src/lib/research/api.ts";
import type { ResearchBridge } from "../src/lib/research/controller.ts";
const output = await build({
  stdin: {
    contents:
      'export * from "./src/lib/research/controller.ts"; export * from "./src/lib/research/api.ts";',
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
  plugins: [
    {
      name: "offline-auth",
      setup(plugin) {
        plugin.onResolve({ filter: /^@\/lib\/chat-sse$/ }, () => ({
          path: "auth",
          namespace: "offline",
        }));
        plugin.onLoad({ filter: /.*/, namespace: "offline" }, () => ({
          contents:
            "export const CHAT_API_BASE = 'http://offline.invalid'; export const getAuthHeaders = async () => ({Authorization:'Bearer test'});",
        }));
      },
    },
  ],
});
const { ResearchController, ResearchEventParser, createResearchTransport } = (await import(
  "data:text/javascript;base64," + Buffer.from(output.outputFiles[0].text).toString("base64")
)) as typeof import("../src/lib/research/controller.ts") &
  typeof import("../src/lib/research/api.ts");
const raw = (status = "queued", conversationId = "A", id = "job") => ({
  id,
  conversation_id: conversationId,
  query: "Teliti energi",
  request_message_id: "request",
  status,
  progress: { completed: 3, stage: "reading" },
  created_at: "2026-10-09T01:00:00Z",
  completed_at: "2026-10-09T01:01:05Z",
  result_message_id: status === "done" ? "answer" : null,
});
const job = (status = "queued", conversationId = "A") =>
  parseResearchJob(raw(status, conversationId));
const flush = async () => {
  for (let i = 0; i < 5; i++) await new Promise<void>((resolve) => setImmediate(resolve));
};
function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (error: Error) => void;
  const promise = new Promise<T>((a, b) => {
    resolve = a;
    reject = b;
  });
  return { promise, resolve, reject };
}
const idleWait = (_ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    signal.addEventListener("abort", () => resolve(), { once: true });
    if (signal.aborted) resolve();
  });
function harness(
  overrides: Partial<ResearchTransport> = {},
  bridgeOverrides: Partial<ResearchBridge> = {},
) {
  const calls = {
    creates: [] as string[],
    cancel: 0,
    refresh: [] as Array<[string, string | null]>,
    gets: 0,
  };
  const transport: ResearchTransport = {
    capability: async () => true,
    list: async () => [],
    create: async (_id, _query, key) => {
      calls.creates.push(key);
      return "job";
    },
    get: async () => {
      calls.gets++;
      return job();
    },
    cancel: async () => {
      calls.cancel++;
    },
    events: async () => {
      throw new Error("SSE unavailable");
    },
    ...overrides,
  };
  const bridge: ResearchBridge = {
    prepare: async () => "A",
    refresh: async (id, result) => {
      calls.refresh.push([id, result]);
      return true;
    },
    ...bridgeOverrides,
  };
  const controller = new ResearchController(transport, idleWait, () => "stable-key");
  const scope = (conversationId: string | null = "A", userId = "u") =>
    controller.setContext({ userId, conversationId, incognito: false }, bridge);
  const stop = () => controller.setContext(null, bridge);
  return { controller, calls, scope, stop, bridge };
}

await test("status uses active job stage; saved stage counter is clamped to eight", () => {
  assert.equal(job("quality").status, "quality");
  assert.equal(job("quality").completed, 3);
  assert.equal(parseResearchJob({ ...raw(), progress: { completed: 90 } }).completed, 8);
  assert.throws(() => parseResearchJob({ ...raw(), status: "invented" }));
  assert.throws(() => parseResearchJob({ ...raw(), conversation_id: null }));
});
await test("source URLs deduplicate and reject script/data/credentials; notes reserved is not completed", () => {
  const parsed = parseResearchJob({
    ...raw("noting"),
    checkpoint: {
      material: {
        plan: {
          subquestions: [
            { id: "a", question: "A" },
            { id: "b", question: "B" },
            { id: "c", question: "C" },
          ],
        },
        notes: {
          a: { state: "reserved" },
          b: { state: "completed" },
          c: { reason: "No evidence" },
        },
        read_sources: [
          { url: "https://example.com/x#citation", title: "<img>" },
          { url: "javascript:alert(1)" },
          { url: "https://user:password@example.com" },
        ],
        search_candidates: [{ url: "https://example.com/x" }, { url: "data:text/html,x" }],
      },
    },
  });
  assert.deepEqual(
    parsed.questions.map((q) => q.state),
    ["working", "done", "partial"],
  );
  assert.equal(parsed.sources.length, 1);
  assert.equal(parsed.sources[0].title, "<img>");
  assert.equal(parsed.partial, true);
});
await test("elapsed terminal time stops at completed_at and missing timestamps remain unknown", () => {
  assert.equal(researchElapsed(job("done"), Date.now()), "1:05");
  assert.equal(researchElapsed({ ...job(), createdAt: null }, Date.now()), "—");
});
await test("terminal unfinished subquestions are limited, never shown as still running", () => {
  const parsed = parseResearchJob({
    ...raw("done"),
    checkpoint: {
      material: {
        plan: { subquestions: [{ id: "q", question: "Question" }] },
        notes: { q: { state: "reserved" } },
      },
    },
  });
  assert.equal(parsed.questions[0].state, "partial");
  assert.equal(parsed.partial, true);
});
await test("SSE split CRLF, multiline JSON, comment keepalive, marker and malformed payload", () => {
  const parser = new ResearchEventParser();
  assert.deepEqual(parser.push(": keepalive\r\n\r\nid: mark\r"), []);
  const value = JSON.stringify(raw("reading"));
  const split = value.indexOf('"query"');
  const frames = parser.push(
    "\nevent: progress\r\ndata: " +
      value.slice(0, split) +
      "\r\ndata: " +
      value.slice(split) +
      "\r\n\r\n",
  );
  assert.equal(frames[0].marker, "mark");
  assert.equal(frames[0].job.status, "reading");
  assert.throws(() => parser.push("data: {invalid}\n\n"));
});
await test("transport uses Bearer headers, encoded discovery, stable POST key and no implicit POST retry", async () => {
  const requests: Array<{ url: string; init: RequestInit }> = [];
  const fetcher: typeof fetch = async (url, init = {}) => {
    requests.push({ url: String(url), init });
    const response = String(url).endsWith("/health")
      ? { features: { deep_research: true } }
      : init.method === "POST"
        ? { job_id: "job" }
        : { jobs: [raw()] };
    return Response.json(response);
  };
  const api = createResearchTransport(
    fetcher,
    async () => ({ Authorization: "Bearer user" }),
    "http://local",
  );
  const signal = new AbortController().signal;
  assert.equal(await api.capability(signal), true);
  await api.list("A & B", signal);
  await api.create("A", "query", "key", signal);
  await api.cancel("job", signal);
  assert.ok(requests[1].url.endsWith("conversation_id=A%20%26%20B"));
  assert.equal((requests[2].init.headers as Record<string, string>).Authorization, "Bearer user");
  assert.equal(JSON.parse(requests[2].init.body as string).idempotency_key, "key");
  const broken = createResearchTransport(
    async () => new Response("", { status: 503 }),
    async () => ({}),
    "http://local",
  );
  await assert.rejects(broken.create("A", "query", "key", signal));
});
await test("SSE fetch decodes split Unicode with Last-Event-ID and closes reader", async () => {
  const bytes = new TextEncoder().encode(
    "id: next\nevent: progress\ndata: " +
      JSON.stringify({ ...raw("done"), query: "🧭 riset" }) +
      "\n\n",
  );
  let headers: Record<string, string> = {};
  const api = createResearchTransport(
    async (_url, init) => {
      headers = init!.headers as Record<string, string>;
      return new Response(
        new ReadableStream({
          start(stream) {
            for (const byte of bytes) stream.enqueue(Uint8Array.of(byte));
            stream.close();
          },
        }),
        { headers: { "content-type": "text/event-stream" } },
      );
    },
    async () => ({ Authorization: "Bearer user" }),
    "http://local",
  );
  let query = "";
  await api.events("job", "previous", new AbortController().signal, (value) => {
    query = value.query;
  });
  assert.equal(headers["Last-Event-ID"], "previous");
  assert.equal(query, "🧭 riset");
});
await test("capability absent/off keeps toggle hidden and does no discovery/create", async () => {
  const h = harness({
    capability: async () => false,
    list: async () => {
      throw new Error("must not call");
    },
  });
  h.scope();
  await flush();
  h.controller.setSelected(true);
  assert.equal(h.controller.getSnapshot().available, false);
  assert.equal(await h.controller.start("query"), false);
  assert.equal(h.calls.creates.length, 0);
  h.stop();
});
await test("incognito performs no network and disabled selection rejects start", async () => {
  const h = harness({
    capability: async () => {
      throw new Error("must not call");
    },
  });
  h.controller.setContext({ userId: "u", conversationId: "A", incognito: true }, h.bridge);
  assert.equal(await h.controller.start("query"), false);
  h.stop();
});
await test("discovery failure after advertised capability locks only that conversation and retries", async () => {
  let fail = true;
  const h = harness({
    list: async () => {
      if (fail) throw new Error("offline");
      return [];
    },
  });
  h.scope();
  await flush();
  assert.equal(h.controller.isBusy("A"), true);
  assert.equal(h.controller.isBusy("B"), false);
  assert.equal(h.controller.getSnapshot().error, "restore");
  fail = false;
  await h.controller.retry();
  assert.equal(h.controller.isBusy("A"), false);
  h.stop();
});
await test("foreign conversation discovery fails closed and is never refreshed", async () => {
  const h = harness({ list: async () => [job("queued", "B")] });
  h.scope();
  await flush();
  assert.equal(h.controller.getSnapshot().error, "restore");
  assert.equal(h.calls.refresh.length, 0);
  h.stop();
});
await test("reload discovers active job, SSE failure falls back to GET without create", async () => {
  const h = harness({ list: async () => [job("reading")] });
  h.scope();
  await flush();
  assert.equal(h.controller.getSnapshot().connection, "polling");
  assert.ok(h.calls.gets > 0);
  assert.equal(h.calls.creates.length, 0);
  assert.equal(h.controller.isBusy("A"), true);
  h.stop();
});
await test("reload terminal result loads persisted path and preserves off-path indication", async () => {
  const h = harness({ list: async () => [job("done")] }, { refresh: async () => false });
  h.scope();
  await flush();
  assert.equal(h.controller.getSnapshot().resultVisible, false);
  assert.equal(h.controller.isBusy("A"), false);
  h.stop();
});
await test("final reload error locks mutations until successful explicit data retry", async () => {
  let fail = true;
  const h = harness(
    { list: async () => [job("done")] },
    {
      refresh: async () => {
        if (fail) throw new Error("offline");
        return true;
      },
    },
  );
  h.scope();
  await flush();
  assert.equal(h.controller.getSnapshot().error, "result");
  assert.equal(h.controller.isBusy("A"), true);
  fail = false;
  await h.controller.retry();
  assert.equal(h.controller.isBusy("A"), false);
  h.stop();
});
await test("late discovery from old account/conversation is revoked", async () => {
  const pending = deferred<ReturnType<typeof job>[]>();
  const h = harness({ list: (id) => (id === "A" ? pending.promise : Promise.resolve([])) });
  h.scope();
  await flush();
  h.scope("B", "other-user");
  await flush();
  pending.resolve([job("done")]);
  await flush();
  assert.equal(h.controller.getSnapshot().job, null);
  assert.equal(h.calls.refresh.length, 0);
  h.stop();
});
await test("double start creates once; new conversation adopts scope before completion", async () => {
  const pending = deferred<string>();
  const h = harness({
    create: async (_id, _query, key) => {
      h.calls.creates.push(key);
      return pending.promise;
    },
  });
  h.scope(null);
  await flush();
  h.controller.setSelected(true);
  const first = h.controller.start("query");
  await flush();
  assert.equal(await h.controller.start("query"), false);
  h.scope("A"); // React effect after prepare adopts this same scope, not a cancellation.
  pending.resolve("job");
  assert.equal(await first, true);
  assert.equal(h.calls.creates.length, 1);
  assert.equal(h.controller.isBusy("A"), true);
  h.stop();
});
await test("prepare publishes the new scope before resolving without revoking the first POST", async () => {
  const h = harness(
    {},
    {
      prepare: async (adopt) => {
        adopt?.("A");
        h.scope("A"); // Synchronous React effect triggered by the store notification.
        return "A";
      },
    },
  );
  h.scope(null);
  await flush();
  h.controller.setSelected(true);
  assert.equal(await h.controller.start("query"), true);
  assert.deepEqual(h.calls.creates, ["stable-key"]);
  assert.equal(h.controller.isBusy("A"), true);
  h.stop();
});
await test("navigation during prepare still revokes adoption and sends no POST", async () => {
  const h = harness(
    {},
    {
      prepare: async (adopt) => {
        h.scope("B", "other-user");
        adopt?.("A");
        return "A";
      },
    },
  );
  h.scope(null);
  await flush();
  h.controller.setSelected(true);
  assert.equal(await h.controller.start("query"), false);
  assert.equal(h.calls.creates.length, 0);
  assert.equal(h.controller.matches("other-user", "B", false), true);
  h.stop();
});
await test("unknown POST keeps mutation lock and key; explicit retry reuses key/query", async () => {
  let fail = true;
  const h = harness({
    create: async (_id, _query, key) => {
      h.calls.creates.push(key);
      if (fail) throw new Error("timeout");
      return "job";
    },
  });
  h.scope();
  await flush();
  h.controller.setSelected(true);
  assert.equal(await h.controller.start("query"), false);
  assert.equal(h.controller.isBusy("A"), true);
  fail = false;
  assert.equal(await h.controller.retry(), true);
  assert.deepEqual(h.calls.creates, ["stable-key", "stable-key"]);
  h.stop();
});
await test("accepted POST with failed initial GET does not resubmit and stays active", async () => {
  const h = harness({
    get: async () => {
      throw new Error("offline");
    },
  });
  h.scope();
  await flush();
  h.controller.setSelected(true);
  assert.equal(await h.controller.start("query"), true);
  await flush();
  assert.equal(h.calls.creates.length, 1);
  assert.equal(h.controller.isBusy("A"), true);
  assert.equal(h.controller.getSnapshot().error, "connection");
  h.stop();
});
await test("scope change during POST does not refresh or overwrite next conversation", async () => {
  const pending = deferred<string>();
  const h = harness({ create: async () => pending.promise });
  h.scope();
  await flush();
  h.controller.setSelected(true);
  const started = h.controller.start("query");
  await flush();
  h.scope("B");
  await flush();
  pending.resolve("job");
  assert.equal(await started, false);
  assert.equal(h.calls.refresh.length, 0);
  assert.equal(h.controller.getSnapshot().job, null);
  h.stop();
});
await test("cancel remains cooperative, click twice posts once, failed cancellation can retry", async () => {
  let fail = true;
  const h = harness({
    list: async () => [job("reading")],
    cancel: async () => {
      h.calls.cancel++;
      if (fail) throw new Error("offline");
    },
  });
  h.scope();
  await flush();
  await h.controller.cancel();
  assert.equal(h.controller.getSnapshot().error, "cancel");
  assert.equal(h.controller.getSnapshot().job?.status, "queued");
  fail = false;
  await h.controller.retry();
  await h.controller.cancel();
  assert.equal(h.calls.cancel, 2);
  assert.equal(h.controller.getSnapshot().job?.cancelRequested, true);
  assert.notEqual(h.controller.getSnapshot().job?.status, "cancelled");
  h.stop();
});
await test("terminal SSE refreshes once and never auto-generates a follow-up job", async () => {
  const h = harness({
    list: async () => [job("reading")],
    events: async (_id, _marker, _signal, onJob) => onJob(job("done"), "end"),
  });
  h.scope();
  await flush();
  assert.deepEqual(h.calls.refresh, [["A", "answer"]]);
  assert.equal(h.calls.creates.length, 0);
  assert.equal(h.controller.getSnapshot().resultVisible, true);
  h.stop();
});
await test("completion keeps lock and switches progress when another tab has an active job", async () => {
  const next = { ...job("reading"), id: "second-job" };
  let lists = 0;
  const h = harness({
    list: async () => (++lists === 1 ? [job("reading")] : [job("done"), next]),
    get: async () => next,
    events: async (id, _marker, signal, onJob) => {
      if (id === "job") onJob(job("done"), "done-first");
      else await idleWait(0, signal);
    },
  });
  h.scope();
  await flush();
  assert.equal(h.controller.getSnapshot().job?.id, "second-job");
  assert.equal(h.controller.isBusy("A"), true);
  assert.equal(h.calls.creates.length, 0);
  h.stop();
});
await test("late completion discovery cannot overwrite a newer conversation", async () => {
  const pending = deferred<ReturnType<typeof job>[]>();
  let lists = 0;
  const h = harness({ list: async () => (++lists === 1 ? [job("done")] : pending.promise) });
  h.scope();
  await flush();
  h.stop();
  pending.resolve([job("reading")]);
  await flush();
  assert.equal(h.controller.getSnapshot().job, null);
});
await test("text limits, !commands and missing opt-in reject before persistence", async () => {
  const h = harness();
  h.scope();
  await flush();
  assert.equal(await h.controller.start("query"), false);
  h.controller.setSelected(true);
  for (const text of [" ", "!tugas", "x".repeat(20_001)])
    assert.equal(await h.controller.start(text), false);
  assert.equal(h.calls.creates.length, 0);
  h.stop();
});
