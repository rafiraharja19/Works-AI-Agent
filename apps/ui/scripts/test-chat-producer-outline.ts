import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { build } from "esbuild";
import {
  ResponseOutlineGate,
  outlineEntries,
  sanitizeResponseOutline,
} from "../src/lib/chat/outline.ts";

// Fixtures are exported by the actual backend pipeline with offline model/DB
// adapters. This test replaces transport/auth only, retaining SSE and store code.
const fixtures = ["normal-v1", "normal-v2", "resume-v1", "resume-v2"].map((name) => ({
  name,
  wire: readFileSync(resolve(`scripts/fixtures/response-outline-${name}.sse`), "utf8"),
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
    "export const getConversation = id => globalThis.__outlineContract.meta(id);",
    "export const createConversation = () => globalThis.__outlineContract.meta('offline-conversation');",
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
Object.assign(globalThis, { __outlineContract: { meta } });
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
      name: "offline-producer-contract",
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
  await test(`backend ${name}: actual parser preserves all wire split boundaries`, () => {
    const expected = sse.parseSseChunks(wire).frames;
    assert.equal(sse.parseSseChunks(wire).rest, "");
    const outline = expected.find((frame) => frame.type === "response_outline");
    assert.ok(sanitizeResponseOutline(outline));
    assert.equal(expected.filter((frame) => frame.type === "response_outline").length, 1);
    for (let i = 1; i < wire.length; i++) {
      const first = sse.parseSseChunks(wire.slice(0, i));
      const second = sse.parseSseChunks(first.rest + wire.slice(i));
      assert.deepEqual([...first.frames, ...second.frames], expected, `split ${i}`);
    }
    const gate = new ResponseOutlineGate();
    let accepted = 0;
    for (const frame of expected) if (gate.receive(sse.normalizeV2Frame(frame))) accepted++;
    assert.equal(accepted, 1);
    assert.equal(gate.receive(outline), undefined);
  });

  await test(`backend ${name}: real transport and store retain outline then complete answer`, async () => {
    let calls = 0;
    const seen: ReturnType<typeof snapshot>["messages"] = [];
    globalThis.fetch = async (url, options) => {
      calls++;
      assert.ok(String(url).startsWith("http://offline.invalid/api/chat/"));
      assert.ok(options?.signal);
      const bytes = new TextEncoder().encode(wire);
      return new Response(
        new ReadableStream({
          start(controller) {
            // UTF-8 byte boundaries deliberately differ from SSE boundaries.
            for (let i = 0; i < bytes.length; i += 17) controller.enqueue(bytes.slice(i, i + 17));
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
      let completed: boolean;
      if (name.startsWith("resume")) {
        seedQuestion();
        completed = await store.respondToAskUserQuestion([]);
      } else {
        completed = await store.sendChatMessage({
          text: "Jelaskan fotosintesis",
          userName: "Offline",
          errorText: "offline error",
        });
      }
      assert.equal(completed, true);
      assert.equal(calls, 1);
      const expectedFrames = sse.parseSseChunks(wire).frames.map(sse.normalizeV2Frame);
      const final = expectedFrames.findLast((f) => f.type === "done");
      assert.ok(final && final.type === "done");
      const last = snapshot().messages.at(-1)!;
      assert.equal(last.streamStatus, "final");
      assert.equal(last.text, final.message);
      if (name.endsWith("v2")) {
        assert.ok(seen.some((m) => m.streamStatus === "partial" && m.text.includes("Pengertian")));
        assert.deepEqual(last.segments, final.segments);
        assert.equal(last.protocolVersion, 2);
      }
      const outline = sanitizeResponseOutline(
        expectedFrames.find((f) => f.type === "response_outline"),
      )!;
      assert.ok(
        seen.some(
          (m) =>
            m.streaming && !m.text && JSON.stringify(m.responseOutline) === JSON.stringify(outline),
        ),
        "outline must appear before content",
      );
      assert.deepEqual(last.responseOutline, outline);
      assert.ok(
        outlineEntries(outline, []).every((entry) => entry.state === "pending" && !entry.targetId),
      );
      const headings = [...last.text.matchAll(/^## (.+)$/gm)].map((m, i) => ({
        id: `heading-${i}`,
        text: m[1],
      }));
      const entries = outlineEntries(outline, headings);
      assert.ok(
        entries.some((entry) => entry.targetId),
        "fixture model output must actually contain a planned heading",
      );
      store.startNewConversation();
      await store.loadConversation("offline-conversation");
      assert.ok(
        snapshot().messages.every((m) => !m.responseOutline),
        "reload must not persist outline",
      );
    } finally {
      removeObserver();
      store.startNewConversation();
      globalThis.fetch = originalFetch;
    }
  });
}

for (const path of ["normal", "resume"]) {
  await test(`backend ${path} v2 error: real store preserves partial text and terminal error`, async () => {
    const wire = readFileSync(
      resolve(`scripts/fixtures/response-outline-${path}-v2-error.sse`),
      "utf8",
    );
    const frames = sse.parseSseChunks(wire).frames.map(sse.normalizeV2Frame);
    const error = frames.findLast((frame) => frame.type === "error");
    assert.ok(error && error.type === "error");
    let requests = 0;
    globalThis.fetch = async (url) => {
      assert.ok(String(url).startsWith("http://offline.invalid/api/chat/"));
      requests++;
      return new Response(wire, { headers: { "Content-Type": "text/event-stream" } });
    };
    try {
      store.startNewConversation();
      await store.loadConversation("offline-conversation");
      if (path === "resume") seedQuestion();
      const completed =
        path === "resume"
          ? await store.respondToAskUserQuestion([])
          : await store.sendChatMessage({
              text: "Jelaskan cache",
              userName: "Offline",
              errorText: "offline error",
            });
      assert.equal(completed, false);
      assert.equal(requests, 1);
      const last = snapshot().messages.at(-1)!;
      assert.equal(last.streamStatus, "failed");
      assert.equal(last.errorMessage, error.message);
      assert.ok(last.text.includes("Pengertian"), "error must keep actual partial answer");
      assert.ok(last.responseOutline);
      assert.equal(snapshot().pending, false);
    } finally {
      store.startNewConversation();
      globalThis.fetch = originalFetch;
    }
  });
}
