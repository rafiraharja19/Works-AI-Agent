import assert from "node:assert/strict";
import { test } from "node:test";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";
import { build } from "esbuild";
import { createTreeFixture } from "../src/lib/chat/tree-fixtures.ts";

const bundle = await build({
  entryPoints: [resolve("src/lib/chat/pending-question.ts")],
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
  define: { "import.meta.env": '{"VITE_CHAT_API_BASE":"http://offline.invalid"}' },
  plugins: [
    {
      name: "auth-only",
      setup(plugin) {
        plugin.onResolve({ filter: /^@\// }, (args) =>
          args.path === "@/integrations/supabase/client"
            ? { path: args.path, namespace: "auth" }
            : { path: resolve("src", `${args.path.slice(2)}.ts`) },
        );
        plugin.onLoad({ filter: /.*/, namespace: "auth" }, () => ({
          loader: "js",
          contents:
            "export const supabase={auth:{getSession:async()=>({data:{session:globalThis.__pendingAuth?{access_token:'test'}:null}})}};",
        }));
      },
    },
  ],
});
const api: typeof import("../src/lib/chat/pending-question.ts") = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`
);
const tree = createTreeFixture("A");
await test("actual backend ASGI response is accepted by the frontend parser", () => {
  const body = JSON.parse(
    readFileSync(new URL("./fixtures/pending-question-contract.json", import.meta.url), "utf8"),
  );
  const result = api.parsePendingTreeQuestion(body, {
    conversationId: "c1",
    activeLeafId: "a1",
    nodes: [
      {
        id: "u1",
        conversationId: "c1",
        parentId: null,
        role: "user",
        text: "Rencana",
        createdAt: 1,
      },
      { id: "a1", conversationId: "c1", parentId: "u1", role: "bot", text: "Lama", createdAt: 2 },
    ],
  });
  assert.equal(result?.id, "p1");
  assert.equal(result?.parentMessageId, "u1");
  assert.equal(result?.questions[0].question, "Pilih jadwal?");
});
const envelope = () => ({
  conversation_id: "A",
  pending_question: {
    id: "pending",
    conversation_id: "A",
    tool_name: "ask_user_question",
    parent_message_id: "user-1",
    expected_leaf_id: "answer-2",
    questions: [
      {
        question: "Lingkup?",
        header: "Lingkup",
        multiSelect: false,
        options: [
          { label: "Lokal", description: "Dekat", preview: "<img src=x>", state: "private" },
          { label: "Global" },
        ],
      },
    ],
    state: { system_prompt: "never retain" },
    attempt_id: "never retain",
    lease_expires_at: "never retain",
  },
});
await test("safe metadata accepts assistant-leaf regeneration and discards private fields", () => {
  const result = api.parsePendingTreeQuestion(envelope(), tree)!;
  assert.equal(result.parentMessageId, "user-1");
  assert.equal(result.expectedLeafId, "answer-2");
  assert.deepEqual(Object.keys(result).sort(), [
    "conversationId",
    "expectedLeafId",
    "id",
    "parentMessageId",
    "questions",
  ]);
  assert.deepEqual(Object.keys(result.questions[0].options[0]).sort(), [
    "description",
    "label",
    "preview",
  ]);
  assert.equal(result.questions[0].options[0].preview, "<img src=x>");
});
await test("explicit scoped null is valid; missing pending_question is invalid", () => {
  assert.equal(
    api.parsePendingTreeQuestion({ conversation_id: "A", pending_question: null }, tree),
    null,
  );
  assert.throws(() => api.parsePendingTreeQuestion({ conversation_id: "A" }, tree));
});
await test("scope, identifiers and tool mismatch rejected", () => {
  for (const patch of [
    { conversation_id: "B" },
    { id: "" },
    { tool_name: "other" },
    { parent_message_id: 4 },
  ]) {
    const body = envelope();
    Object.assign(body.pending_question, patch);
    assert.throws(() => api.parsePendingTreeQuestion(body, tree));
  }
  assert.throws(() => api.parsePendingTreeQuestion({ ...envelope(), conversation_id: "B" }, tree));
});
await test("stale leaf, off-path parent and assistant parent fail closed", () => {
  for (const patch of [
    { expected_leaf_id: "answer-3" },
    { parent_message_id: "user-2" },
    { parent_message_id: "answer-2" },
  ]) {
    const body = envelope();
    Object.assign(body.pending_question, patch);
    assert.throws(() => api.parsePendingTreeQuestion(body, tree));
  }
});
await test("question and option counts and lengths bounded", () => {
  const body = envelope();
  for (const questions of [
    [],
    new Array(5).fill(body.pending_question.questions[0]),
    [{ ...body.pending_question.questions[0], question: "x".repeat(4001) }],
    [{ ...body.pending_question.questions[0], options: new Array(5).fill({ label: "a" }) }],
    [
      {
        ...body.pending_question.questions[0],
        options: [{ label: "x".repeat(501) }, { label: "ok" }],
      },
    ],
  ])
    assert.throws(() =>
      api.parsePendingTreeQuestion(
        { ...body, pending_question: { ...body.pending_question, questions } },
        tree,
      ),
    );
});
await test("real sanitizer handles free text and truncates header without HTML rendering", () => {
  const body = envelope();
  const questions = [
    { question: "  Nama?  ", header: "0123456789abcdef", input_type: "text", options: [] },
  ];
  const result = api.parsePendingTreeQuestion(
    { ...body, pending_question: { ...body.pending_question, questions } },
    tree,
  )!;
  assert.equal(result.questions[0].question, "Nama?");
  assert.equal(result.questions[0].header, "0123456789ab");
  assert.deepEqual(result.questions[0].options, []);
});
const originalFetch = globalThis.fetch;
Object.assign(globalThis, { __pendingAuth: true });
try {
  await test("GET uses existing Bearer session and encoded conversation path", async () => {
    globalThis.fetch = async (input, init) => {
      assert.equal(String(input), "http://offline.invalid/api/conversations/A/pending-question");
      assert.equal((init!.headers as Record<string, string>).Authorization, "Bearer test");
      assert.equal(init?.body, undefined);
      return Response.json(envelope());
    };
    assert.equal((await api.getPendingTreeQuestion(tree))?.id, "pending");
  });
  await test("401/404/409/503 and malformed JSON never fall back to direct pending reads", async () => {
    for (const status of [401, 404, 409, 503]) {
      globalThis.fetch = async () => new Response(null, { status });
      await assert.rejects(api.getPendingTreeQuestion(tree));
    }
    globalThis.fetch = async () => new Response("bad JSON");
    await assert.rejects(api.getPendingTreeQuestion(tree));
  });
  await test("missing auth rejects before fetch; network failure rejects", async () => {
    let calls = 0;
    globalThis.fetch = async () => {
      calls++;
      throw new Error("network");
    };
    Object.assign(globalThis, { __pendingAuth: false });
    await assert.rejects(api.getPendingTreeQuestion(tree));
    assert.equal(calls, 0);
    Object.assign(globalThis, { __pendingAuth: true });
    await assert.rejects(api.getPendingTreeQuestion(tree));
    assert.equal(calls, 1);
  });
} finally {
  globalThis.fetch = originalFetch;
  Reflect.deleteProperty(globalThis, "__pendingAuth");
}
