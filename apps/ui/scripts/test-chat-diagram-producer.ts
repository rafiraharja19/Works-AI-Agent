import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { build } from "esbuild";

// Fixtures are exported by the actual backend pipeline with offline model/DB
// adapters. This test replaces transport/auth only, retaining SSE and store code.
const fixtures = [
  "normal-v1-valid",
  "normal-v2-valid",
  "resume-v1-valid",
  "resume-v2-valid",
  "normal-v2-tag",
  "normal-v2-prefix-only",
  "normal-v2-plan-only",
  "normal-v2-flagoff",
  "normal-v2-repair",
].map((name) => ({
  name,
  wire: readFileSync(resolve(`scripts/fixtures/r01-diagram-${name}.sse`), "utf8"),
}));
const meta = (id: string) => ({
  id,
  archived: false,
  pinned: false,
  title: id,
  user_id: "offline-owner",
  updated_at: "2026-10-10T00:00:00Z",
});
const modules: Record<string, string> = {
  react: "export const useSyncExternalStore = (_subscribe, snapshot) => snapshot();",
  sonner: "export const toast = { error: () => {}, success: () => {} };",
  "@/lib/research/session": "export const researchSession = {isBusy: () => false};",
  "@/lib/i18n": "export const getActionPromptTranslations = key => [key,key];",
  "@/lib/db/app-supabase": "export const appSupabase = {auth:{onAuthStateChange: () => {}}};",
  "@/integrations/supabase/client":
    "export const supabase = {auth:{getSession:async()=>({data:{session:{access_token:'offline-token'}},error:null})}};",
  "@/lib/account-memory": "export const notifyPreferenceSaved = () => {};",
  "@/lib/chat-notifications":
    "export const notifyResponseReady=()=>{}; export const requestNotificationPermissionOnce=()=>{}; export const truncateAnswerSnippet=text=>text;",
  "@/lib/compress": "export const detectKind = () => 'document';",
  "@/lib/chat-compress": "export const compressForChat = async file => ({file});",
  "@/lib/conversations": [
    "export const getConversation = id => globalThis.__diagramContract.meta(id);",
    "export const createConversation = () => globalThis.__diagramContract.meta('offline-conversation');",
    "export const listMessages = async () => []; export const listConversations = async () => []; export const getLatestConversation = async () => null; export const getPendingToolCall = async () => null;",
    "export class ArchiveConflictError extends Error {}",
    ...[
      "deleteAllConversations",
      "deleteConversation",
      "deleteMessagesFrom",
      "deletePendingToolCall",
      "renameConversation",
      "setConversationPinned",
      "setConversationArchived",
      "setAllConversationsArchived",
      "setConversationUnread",
      "downloadChatFile",
    ].map((name) => `export const ${name} = async () => {};`),
  ].join("\n"),
};
Object.assign(globalThis, { __diagramContract: { meta } });
const bundle = await build({
  entryPoints: [resolve("src/lib/chat-store.ts"), resolve("src/lib/chat-sse.ts")],
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
  outdir: "offline",
  define: {
    "import.meta.env":
      '{"DEV":true,"VITE_CONVERSATION_TREE":"false","VITE_CHAT_API_BASE":"http://offline.invalid"}',
  },
  plugins: [
    {
      name: "offline-diagram-contract",
      setup(api) {
        api.onResolve({ filter: /^(react|sonner|@\/)/ }, (args) =>
          modules[args.path]
            ? { path: args.path, namespace: "mock" }
            : args.path.startsWith("@/")
              ? { path: resolve("src", `${args.path.slice(2)}.ts`) }
              : undefined,
        );
        api.onLoad({ filter: /.*/, namespace: "mock" }, (args) => ({
          contents: modules[args.path],
          loader: "js",
        }));
        api.onLoad({ filter: /chat-store\.ts$/ }, (args) => ({
          contents: readFileSync(args.path, "utf8") + "\nexport { subscribe as __observe };",
          loader: "ts",
        }));
      },
    },
  ],
});
const load = (filename: string) =>
  import(
    `data:text/javascript;base64,${Buffer.from(bundle.outputFiles.find((f) => f.path.endsWith(filename))!.text).toString("base64")}`
  );
const sse: typeof import("../src/lib/chat-sse.ts") = await load("chat-sse.js");
const store: typeof import("../src/lib/chat-store.ts") & {
  __observe: (callback: () => void) => () => void;
} = await load("chat-store.js");
const snapshot = () => store.useChatStore();
const originalFetch = globalThis.fetch;

function seedQuestion() {
  store.__devSeedChatState({
    messages: [
      { id: "ask-bot", role: "bot", text: "", createdAt: 1, streamStatus: "awaiting_input" },
    ],
    activeQuestion: {
      pendingId: "offline-pending",
      conversationId: "offline-conversation",
      botMessageId: "ask-bot",
      questions: [],
      pinned: false,
    },
    pending: false,
  });
}

for (const { name, wire } of fixtures) {
  await test(`R01 ${name}: actual SSE splits preserve diagram lifecycle and payload`, () => {
    const expected = sse.parseSseChunks(wire).frames;
    assert.equal(sse.parseSseChunks(wire).rest, "");
    const hasDiagram = !name.endsWith("plan-only") && !name.endsWith("flagoff");
    const drawing = expected.findIndex(
      (frame) => frame.type === "status" && frame.stage === "drawing_diagram",
    );
    assert.equal(drawing >= 0, hasDiagram);
    if (hasDiagram) {
      assert.ok(
        expected
          .slice(drawing + 1)
          .some((frame) => frame.type === "status" && frame.stage === "generating"),
      );
      const artifact = expected.findIndex(
        (frame) =>
          frame.type === "artifacts" ||
          (frame.type === "segment_complete" && frame.segment.type === "diagram"),
      );
      assert.ok(artifact > drawing, "producer stage must precede diagram payload");
    }
    for (let split = 1; split < wire.length; split++) {
      const first = sse.parseSseChunks(wire.slice(0, split));
      const second = sse.parseSseChunks(first.rest + wire.slice(split));
      assert.deepEqual([...first.frames, ...second.frames], expected, `split ${split}`);
    }
  });

  await test(`R01 ${name}: transport/store retain real stages and canonical diagram`, async () => {
    const seen: ReturnType<typeof snapshot>["messages"] = [];
    let requests = 0;
    globalThis.fetch = async (url, options) => {
      assert.ok(String(url).startsWith("http://offline.invalid/api/chat/"));
      assert.ok(options?.signal);
      requests++;
      const bytes = new TextEncoder().encode(wire);
      return new Response(
        new ReadableStream({
          start(controller) {
            for (let index = 0; index < bytes.length; index += 17)
              controller.enqueue(bytes.slice(index, index + 17));
            controller.close();
          },
        }),
        { headers: { "Content-Type": "text/event-stream" } },
      );
    };
    const removeObserver = store.__observe(() => {
      const bot = snapshot().messages.at(-1);
      if (bot?.role === "bot") seen.push({ ...bot });
    });
    try {
      store.startNewConversation();
      await store.loadConversation("offline-conversation");
      if (name.startsWith("resume")) seedQuestion();
      const completed = name.startsWith("resume")
        ? await store.respondToAskUserQuestion([])
        : await store.sendChatMessage({
            text: "Jelaskan diagram cache",
            userName: "Offline",
            errorText: "offline error",
          });
      assert.equal(completed, true);
      assert.equal(requests, 1);
      const frames = sse.parseSseChunks(wire).frames.map(sse.normalizeV2Frame);
      const terminal = frames.findLast((frame) => frame.type === "done");
      assert.ok(terminal && terminal.type === "done");
      const final = snapshot().messages.at(-1)!;
      assert.equal(final.streamStatus, "final");
      assert.equal(final.streaming, false);
      assert.equal(final.text, terminal.message);
      const stages = frames.filter((frame) => frame.type === "status").map((frame) => frame.stage);
      assert.deepEqual(final.stages, stages);
      const drawing = seen.findIndex(
        (message) => message.streaming && message.stages?.at(-1) === "drawing_diagram",
      );
      assert.equal(drawing >= 0, stages.includes("drawing_diagram"));
      if (drawing >= 0)
        assert.ok(
          seen.slice(drawing + 1).some((message) => message.stages?.at(-1) !== "drawing_diagram"),
        );
      const artifactFrame = frames.findLast((frame) => frame.type === "artifacts");
      const artifacts =
        terminal.artifacts ?? (artifactFrame?.type === "artifacts" ? artifactFrame.artifacts : []);
      assert.deepEqual(final.artifacts ?? [], artifacts ?? []);
      if (name.includes("v2") && terminal.segments)
        assert.deepEqual(final.segments, terminal.segments);
      store.startNewConversation();
      await store.loadConversation("offline-conversation");
      assert.ok(
        snapshot().messages.every((message) => !message.streaming),
        "reload cannot restore active diagram status",
      );
    } finally {
      removeObserver();
      store.startNewConversation();
      globalThis.fetch = originalFetch;
    }
  });
}

for (const action of ["cancel", "switch"] as const) {
  await test(`R01 ${action} during drawing: real store keeps late progress and diagram scoped`, async () => {
    const wire = fixtures.find((fixture) => fixture.name === "normal-v2-valid")!.wire;
    const parts = wire.split("\n\n");
    const end = parts.findIndex((part) => part.includes('"stage": "drawing_diagram"'));
    assert.ok(end >= 0);
    const prefix = new TextEncoder().encode(parts.slice(0, end + 1).join("\n\n") + "\n\n");
    let fired = false;
    let finishBackground = () => {};
    globalThis.fetch = async (_url, options) =>
      new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(prefix);
            finishBackground = () => {
              controller.enqueue(new TextEncoder().encode(parts.slice(end + 1).join("\n\n")));
              controller.close();
            };
            options?.signal?.addEventListener(
              "abort",
              () => controller.error(new DOMException("Stopped", "AbortError")),
              { once: true },
            );
          },
        }),
        { headers: { "Content-Type": "text/event-stream" } },
      );
    const removeObserver = store.__observe(() => {
      if (!fired && snapshot().messages.at(-1)?.stages?.at(-1) === "drawing_diagram") {
        fired = true;
        if (action === "cancel") store.cancelStream();
        else {
          // Existing store keeps an outgoing conversation's stream in the background.
          store.startNewConversation();
          finishBackground();
        }
      }
    });
    try {
      store.startNewConversation();
      await store.loadConversation("offline-conversation");
      const completed = await store.sendChatMessage({
        text: "Diagram cache",
        userName: "Offline",
        errorText: "offline error",
      });
      assert.ok(fired);
      assert.equal(snapshot().pending, false);
      if (action === "cancel") {
        assert.equal(completed, false);
        const last = snapshot().messages.at(-1)!;
        assert.equal(last.streamStatus, "cancelled");
        assert.equal(last.streaming, false);
        assert.equal(last.artifacts?.length ?? 0, 0);
      } else assert.equal(snapshot().messages.length, 0);
    } finally {
      removeObserver();
      store.startNewConversation();
      globalThis.fetch = originalFetch;
    }
  });
}
