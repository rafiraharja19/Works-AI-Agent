import assert from "node:assert/strict";
import { test } from "node:test";
import { resolve } from "node:path";
import { build, type Plugin } from "esbuild";
import { treePath, treeSiblings, branchLeaf, type ConversationTree } from "../src/lib/chat/tree.ts";
import { createTreeFixture } from "../src/lib/chat/tree-fixtures.ts";

const fixture = createTreeFixture("A");
await test("jalur aktif mengabaikan saudara dan saudara dihitung dari seluruh graf", () => {
  assert.deepEqual(
    treePath(fixture).map((node) => node.id),
    ["user-1", "answer-2"],
  );
  assert.equal(treeSiblings(fixture, "answer-2").length, 3);
  assert.equal(treeSiblings(fixture, "user-1").length, 2);
  assert.equal(branchLeaf(fixture, "answer-1"), "follow-answer");
  assert.equal(branchLeaf(fixture, "user-2"), "edited-answer");
});
await test("graf lintas percakapan, siklus, induk/leaf hilang dan ID duplikat ditolak", () => {
  const corrupt = (patch: Partial<ConversationTree>) =>
    assert.throws(() => treePath({ ...fixture, ...patch }));
  corrupt({
    nodes: fixture.nodes.map((node, index) =>
      index === 0 ? { ...node, conversationId: "B" } : node,
    ),
  });
  corrupt({
    nodes: fixture.nodes.map((node, index) =>
      index === 0 ? { ...node, parentId: "answer-1" } : node,
    ),
  });
  corrupt({ nodes: fixture.nodes.filter((node) => node.id !== "user-1") });
  corrupt({ activeLeafId: "missing" });
  corrupt({ activeLeafId: null });
  corrupt({ nodes: [...fixture.nodes, fixture.nodes[0]] });
  assert.deepEqual(treePath({ conversationId: "A", nodes: [], activeLeafId: null }), []);
});
await test("urutan saudara memakai created_at lalu ID, input tetap utuh", () => {
  const tree = { ...fixture, nodes: fixture.nodes.map((node) => ({ ...node, createdAt: 1 })) };
  const before = JSON.stringify(tree);
  assert.deepEqual(
    treeSiblings(tree, "answer-2").map((node) => node.id),
    ["answer-1", "answer-2", "answer-3"],
  );
  assert.equal(JSON.stringify(tree), before);
});

let server = createTreeFixture("A");
let legacySchema = false;
let rpcError: { code: string; message: string } | null = null;
let readError: { code: string; message: string } | null = null;
let post: (operation: string, id: string) => Promise<Response>;
let download: () => Promise<unknown>;
let stream: (options: Record<string, unknown>) => AsyncGenerator<Record<string, unknown>>;
let pendingQuestion: () => Promise<Response>;
const deletes: string[] = [];
const requests: Record<string, unknown>[] = [];
const notices: string[] = [];
const ranges: number[] = [];
let latest: string | null = null;
let accountChange: (event: string, session: { user: { id: string } } | null) => void = () => {};
const toRow = (node: (typeof server.nodes)[number]) => ({
  id: node.id,
  parent_id: node.parentId,
  conversation_id: node.conversationId,
  role: node.role === "bot" ? "assistant" : "user",
  content: node.text,
  created_at: new Date(node.createdAt).toISOString(),
  attachments:
    node.attachments?.map((item) => ({
      name: item.name,
      mime_type: item.mimeType,
      file_id: item.fileId,
      stored: Boolean(item.fileId),
    })) ?? null,
});
const dataQuery = () => {
  const query = {
    select: () => query,
    eq: () => query,
    order: () => query,
    range: async (from: number, to: number) => {
      ranges.push(from);
      return { data: server.nodes.slice(from, to + 1).map(toRow), error: readError };
    },
  };
  return query;
};
const mock = {
  rpc: async () => ({ data: rpcError ? null : treePath(server).map(toRow), error: rpcError }),
  from: dataQuery,
  metadata: async (id: string) => ({
    id,
    title: id,
    archived: false,
    updated_at: "2026-10-09T01:00:00Z",
    user_id: "owner",
  }),
  list: async () =>
    server.nodes
      .map(toRow)
      .map((row) =>
        legacySchema
          ? Object.fromEntries(Object.entries(row).filter(([key]) => key !== "parent_id"))
          : row,
      ),
  delete: (id: string) => {
    deletes.push(id);
  },
  download: () => download(),
  stream: (options: Record<string, unknown>) => stream(options),
  notice: (text: string) => {
    notices.push(text);
  },
  latest: () => (latest ? mock.metadata(latest) : null),
  watchAuth: (callback: typeof accountChange) => {
    accountChange = callback;
  },
};
Object.assign(globalThis, { __treeTest: mock });
const modules: Record<string, string> = {
  react: "export const useSyncExternalStore = (_s, get) => get();",
  sonner:
    "export const toast = { error: text => globalThis.__treeTest.notice(text), info: text => globalThis.__treeTest.notice(text), success: () => {} };",
  "@/lib/i18n": "export const getActionPromptTranslations = key => [key,key];",
  "@/lib/db/app-supabase":
    "export const appSupabase = { rpc: (...args) => globalThis.__treeTest.rpc(...args), from: (...args) => globalThis.__treeTest.from(...args), auth: { onAuthStateChange: callback => globalThis.__treeTest.watchAuth(callback) } };",
  "@/lib/account-memory": "export const notifyPreferenceSaved = () => {};",
  "@/lib/chat-notifications":
    "export const notifyResponseReady = () => {}; export const requestNotificationPermissionOnce = () => {}; export const truncateAnswerSnippet = text => text;",
  "@/lib/compress": "export const detectKind = () => 'document';",
  "@/lib/chat-compress": "export const compressForChat = async file => ({file});",
  "@/lib/chat-sse":
    "export const CHAT_API_BASE = 'http://offline.invalid'; export const getAuthHeaders = async () => ({Authorization:'Bearer test'}); export class ChatUploadError extends Error {} export const streamChat = options => globalThis.__treeTest.stream(options); export const streamAskUserResponse = streamChat; export const sanitizeAskUserQuestions = raw => Array.isArray(raw) ? raw : []; export const submitActionResponse = async () => ({results:[]});",
  "@/lib/conversations": [
    "export const createConversation = async () => globalThis.__treeTest.metadata('new-research');",
    "export const listMessages = id => globalThis.__treeTest.list(id);",
    "export const getConversation = id => globalThis.__treeTest.metadata(id);",
    "export const deleteMessagesFrom = id => globalThis.__treeTest.delete(id);",
    "export const downloadChatFile = () => globalThis.__treeTest.download();",
    "export const getLatestConversation = async () => globalThis.__treeTest.latest(); export const listConversations = async () => []; export const getPendingToolCall = async () => null;",
    "export class ArchiveConflictError extends Error {}",
    ...[
      "deleteAllConversations",
      "deleteConversation",
      "deletePendingToolCall",
      "renameConversation",
      "setConversationPinned",
      "setConversationArchived",
      "setAllConversationsArchived",
      "setConversationUnread",
    ].map((name) => `export const ${name} = async () => {};`),
  ].join("\n"),
};
const transportPlugin: Plugin = {
  name: "transport-only",
  setup(plugin) {
    plugin.onResolve({ filter: /^(react|sonner|@\/)/ }, (args) =>
      modules[args.path]
        ? { path: args.path, namespace: "mock" }
        : args.path.startsWith("@/")
          ? { path: resolve("src", `${args.path.slice(2)}.ts`) }
          : undefined,
    );
    plugin.onLoad({ filter: /.*/, namespace: "mock" }, (args) => ({
      contents: modules[args.path],
      loader: "js",
    }));
  },
};
const bundle = await build({
  entryPoints: [resolve("src/lib/chat-store.ts"), resolve("src/lib/chat/tree-api.ts")],
  bundle: true,
  write: false,
  outdir: "unused",
  format: "esm",
  platform: "node",
  define: {
    "import.meta.env":
      '{"DEV":true,"VITE_WORKS_RELEASE_STAGE":"tree","VITE_CONVERSATION_TREE":"true"}',
  },
  footer: { js: "" },
  plugins: [transportPlugin],
});
const importBundle = async (suffix: string) =>
  import(
    `data:text/javascript;base64,${Buffer.from(bundle.outputFiles.find((file) => file.path.endsWith(suffix))!.text + (suffix === "chat-store.js" ? "\nexport { applyConversationChange as __testRealtime };" : "")).toString("base64")}`
  );
const store: typeof import("../src/lib/chat-store.ts") & {
  __testRealtime: (payload: { eventType: string; new: unknown; old: unknown }) => void;
} = await importBundle("chat-store.js");
const api: typeof import("../src/lib/chat/tree-api.ts") = await importBundle("tree-api.js");
assert.equal(api.treeOptIn(), true, "gate tree harus aktif hanya pada release stage tree");
const foundationBundle = await build({
  entryPoints: [resolve("src/lib/chat/tree-api.ts")],
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
  define: {
    "import.meta.env":
      '{"DEV":false,"VITE_WORKS_RELEASE_STAGE":"foundation","VITE_CONVERSATION_TREE":"true"}',
  },
  plugins: [transportPlugin],
});
const foundationApi = (await import(
  `data:text/javascript;base64,${Buffer.from(foundationBundle.outputFiles[0].text).toString("base64")}`
)) as typeof import("../src/lib/chat/tree-api.ts");
assert.equal(
  foundationApi.treeOptIn(),
  false,
  "foundation harus menahan flag tree hosting yang masih aktif",
);
const fetchBefore = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const operation = String(input).split("/").at(-1)!;
  if (operation === "pending-question") {
    assert.equal(init?.method, undefined);
    assert.equal((init?.headers as Record<string, string>).Authorization, "Bearer test");
    return pendingQuestion();
  }
  assert.equal(init?.method, "POST");
  assert.equal((init.headers as Record<string, string>).Authorization, "Bearer test");
  return post(operation, JSON.parse(String(init?.body)).message_id);
};
const snapshot = () => store.useChatStore();
const send = { userName: "test", errorText: "failed" };
function reset() {
  store.cancelStream();
  store.startNewConversation();
  server = createTreeFixture("A");
  legacySchema = false;
  rpcError = null;
  readError = null;
  deletes.length = 0;
  requests.length = 0;
  notices.length = 0;
  ranges.length = 0;
  latest = null;
  pendingQuestion = async () =>
    Response.json({ conversation_id: server.conversationId, pending_question: null });
  download = async () => ({ blob: new Blob(["file"]) });
  stream = async function* (options) {
    requests.push(options);
    yield* [];
    throw new Error("offline provider");
  };
  post = async (operation, id) => {
    if (operation === "active-branch") {
      server.activeLeafId = branchLeaf(server, id);
      return Response.json({ conversation_id: "A", active_leaf_id: server.activeLeafId });
    }
    return Response.json({ conversation_id: "fork", attachments_copied: false });
  };
}
await test("adapter RPC dan graf RLS memuat metadata lengkap tetapi menampilkan jalur aktif saja", async () => {
  reset();
  const loaded = await api.readConversationChat("A");
  assert.equal(loaded.tree?.nodes.length, 8);
  assert.deepEqual(
    loaded.messages.map((node) => node.id),
    ["user-1", "answer-2"],
  );
  assert.deepEqual(ranges, [0]);
});
await test("RPC belum ada memakai legacy; jaringan dan izin RLS tetap gagal", async () => {
  reset();
  rpcError = { code: "PGRST202", message: "missing RPC" };
  legacySchema = true;
  assert.equal((await api.readConversationChat("A")).tree, null);
  for (const code of ["42501", "PGRST301", "NETWORK"]) {
    rpcError = { code, message: "denied" };
    await assert.rejects(() => api.readConversationChat("A"));
  }
});
await test("paginasi lebih dari 1000 pesan mempertahankan seluruh saudara", async () => {
  reset();
  const parent = server.nodes[0];
  server.nodes.push(
    ...Array.from({ length: 1001 }, (_, index) => ({
      ...server.nodes[1],
      id: `extra-${index}`,
      parentId: parent.id,
    })),
  );
  const loaded = await api.readConversationChat("A");
  assert.equal(loaded.tree?.nodes.length, 1009);
  assert.deepEqual(ranges, [0, 500, 1000]);
});
await test("pindah cabang memuat lanjutan tanpa DELETE dan mengosongkan referensi lama", async () => {
  reset();
  await store.loadConversation("A");
  store.__devSeedChatState({ fileReferences: ["old-branch"] });
  assert.equal(await store.selectConversationBranch("answer-1"), true);
  assert.deepEqual(
    snapshot().messages.map((node) => node.id),
    ["user-1", "answer-1", "follow-user", "follow-answer"],
  );
  assert.deepEqual(snapshot().fileReferences, []);
  assert.deepEqual(deletes, []);
});
await test("409 tidak memicu fallback penghapusan dan memblokir send sebelum reload", async () => {
  reset();
  await store.loadConversation("A");
  post = async () => Response.json({ detail: { code: "tree_disabled" } }, { status: 409 });
  assert.equal(await store.selectConversationBranch("answer-1"), false);
  assert.equal(snapshot().treeStale, true);
  assert.equal(await store.sendChatMessage({ text: "next", ...send }), false);
  assert.deepEqual(deletes, []);
  assert.equal(requests.length, 0);
  await store.loadConversation("A");
  assert.equal(snapshot().treeStale, false);
});
await test("regenerasi setelah reload menargetkan assistant tanpa duplikasi user atau penghapusan", async () => {
  reset();
  await store.loadConversation("A");
  assert.equal(snapshot().lastRequest, null);
  await store.retryChatMessage({ messageId: "answer-2", ...send });
  assert.equal(requests[0]?.regenerateOf, "answer-2");
  assert.equal(requests[0]?.editOf, undefined);
  assert.equal(snapshot().messages.filter((node) => node.role === "user").length, 1);
  assert.equal(server.nodes.length, 8);
  assert.deepEqual(deletes, []);
});
await test("edit user pertama memakai edit_of dan mempertahankan cabang lama", async () => {
  reset();
  await store.loadConversation("A");
  await store.editAndResend({ messageId: "user-1", newText: "edited", ...send });
  assert.equal(requests[0]?.editOf, "user-1");
  assert.equal(requests[0]?.regenerateOf, undefined);
  assert.equal(snapshot().messages[0].text, "edited");
  assert.equal(server.nodes.length, 8);
  assert.deepEqual(deletes, []);
});
await test("lampiran kedaluwarsa menghentikan edit tanpa mengubah pesan", async () => {
  reset();
  server.nodes[0].attachments = [{ name: "lost.pdf", mimeType: "application/pdf" }];
  await store.loadConversation("A");
  const before = JSON.stringify(snapshot().messages);
  const result = await store.editAndResend({ messageId: "user-1", newText: "edit", ...send });
  assert.deepEqual(result, { ok: false, reason: "attachment_expired", name: "lost.pdf" });
  assert.equal(JSON.stringify(snapshot().messages), before);
  assert.equal(requests.length, 0);
  assert.deepEqual(deletes, []);
});
await test("pindah percakapan saat download membatalkan edit dan stream", async () => {
  reset();
  server.nodes[0].attachments = [
    { name: "saved.pdf", mimeType: "application/pdf", fileId: "file" },
  ];
  await store.loadConversation("A");
  let release!: (value: unknown) => void;
  download = () =>
    new Promise((resolve) => {
      release = resolve;
    });
  const edit = store.editAndResend({ messageId: "user-1", newText: "edit", ...send });
  store.startNewConversation();
  release({ blob: new Blob(["file"]) });
  assert.deepEqual(await edit, { ok: false, reason: "scope_changed" });
  assert.equal(snapshot().conversationId, null);
  assert.equal(requests.length, 0);
});
await test("pindah cabang lambat tidak menimpa percakapan baru dan menolak operasi ganda", async () => {
  reset();
  await store.loadConversation("A");
  let release!: () => void;
  post = () =>
    new Promise((resolve) => {
      release = () => resolve(Response.json({ conversation_id: "A", active_leaf_id: "answer-1" }));
    });
  const first = store.selectConversationBranch("answer-1");
  assert.equal(await store.selectConversationBranch("answer-3"), false);
  store.startNewConversation();
  release();
  assert.equal(await first, false);
  assert.equal(snapshot().conversationId, null);
});
await test("pencarian pesan cabang tersembunyi mengaktifkan jalurnya sebelum fokus", async () => {
  reset();
  await store.loadConversation("A", "follow-user");
  assert.deepEqual(
    snapshot().messages.map((node) => node.id),
    ["user-1", "answer-1", "follow-user", "follow-answer"],
  );
});
await test("incognito menolak mutasi pohon dan fork memberi tahu berkas tidak disalin", async () => {
  reset();
  await store.loadConversation("A");
  store.toggleIncognito(true);
  assert.equal(await store.forkConversationAt("user-1"), false);
  assert.equal(await store.selectConversationBranch("user-1"), false);
  store.toggleIncognito(false);
  await store.loadConversation("A");
  await store.forkConversationAt("user-1");
  assert.ok(notices.includes("bot.treeForkFiles"));
  assert.deepEqual(deletes, []);
});
await test("stream final menambah saudara persisten lalu memuat jalur kanonik dan metadata lengkap", async () => {
  reset();
  await store.loadConversation("A");
  let streamedRenderKey: string | undefined;
  stream = async function* (options) {
    streamedRenderKey = snapshot().messages.at(-1)?.renderKey;
    requests.push(options);
    server.nodes.push({
      ...server.nodes[1],
      id: "answer-new",
      text: "Jawaban baru",
      createdAt: Date.now(),
    });
    server.activeLeafId = "answer-new";
    yield {
      type: "done",
      conversation_id: "A",
      message_id: "answer-new",
      message: "Jawaban baru",
      sources: null,
      web_sources: null,
      images: null,
      model: "fixture",
      route: "TEXT",
      file_uris: ["signed-local"],
      memory_used: true,
    };
  };
  assert.equal(await store.retryChatMessage({ messageId: "answer-2", ...send }), true);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(snapshot().tree?.nodes.length, 9);
  assert.equal(snapshot().messages.at(-1)?.id, "answer-new");
  assert.equal(snapshot().messages.at(-1)?.memoryUsed, true);
  assert.ok(streamedRenderKey);
  assert.equal(snapshot().messages.at(-1)?.renderKey, streamedRenderKey);
  assert.deepEqual(snapshot().fileReferences, ["signed-local"]);
  assert.deepEqual(deletes, []);
  assert.equal(server.nodes.filter((node) => node.role === "user").length, 3);
});
await test("stream selesai tidak merebut kembali leaf yang sudah dipilih tab lain", async () => {
  reset();
  await store.loadConversation("A");
  stream = async function* () {
    server.nodes.push({
      ...server.nodes[1],
      id: "late-answer",
      text: "Jawaban terlambat",
      createdAt: Date.now(),
    });
    server.activeLeafId = "edited-answer";
    yield {
      type: "done",
      conversation_id: "A",
      message_id: "late-answer",
      message: "Jawaban terlambat",
      sources: null,
      web_sources: null,
      images: null,
      file_uris: ["wrong-branch"],
    };
  };
  await store.retryChatMessage({ messageId: "answer-2", ...send });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(snapshot().tree?.activeLeafId, "edited-answer");
  assert.deepEqual(
    snapshot().messages.map((node) => node.id),
    ["user-2", "edited-answer"],
  );
  assert.deepEqual(snapshot().fileReferences, []);
});
await test("stream detached tetap menulis slice A tanpa mengisi percakapan baru", async () => {
  reset();
  await store.loadConversation("A");
  let release!: () => void;
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  stream = async function* () {
    await wait;
    yield {
      type: "done",
      conversation_id: "A",
      message_id: "late",
      message: "final",
      sources: null,
      web_sources: null,
      images: null,
    };
  };
  const task = store.retryChatMessage({ messageId: "answer-2", ...send });
  await new Promise((resolve) => setImmediate(resolve));
  store.startNewConversation();
  release();
  await task;
  assert.equal(snapshot().conversationId, null);
  assert.deepEqual(snapshot().messages, []);
});
await test("respons active-branch dari percakapan lain ditolak dan send tetap diblokir", async () => {
  reset();
  await store.loadConversation("A");
  post = async () => Response.json({ conversation_id: "B", active_leaf_id: "foreign" });
  assert.equal(await store.selectConversationBranch("answer-1"), false);
  assert.equal(snapshot().conversationId, "A");
  assert.equal(snapshot().treeStale, true);
});
await test("ask_user aktif dan status pending mengunci operasi cabang", async () => {
  reset();
  await store.loadConversation("A");
  store.__devSeedChatState({ pending: true });
  assert.equal(await store.selectConversationBranch("answer-1"), false);
  assert.equal(await store.forkConversationAt("user-1"), false);
  store.__devSeedChatState({
    pending: false,
    activeQuestion: {
      pendingId: "q",
      conversationId: "A",
      botMessageId: "bot",
      questions: [],
      pinned: false,
    },
  });
  assert.equal(await store.selectConversationBranch("answer-1"), false);
  assert.equal(await store.retryChatMessage({ messageId: "answer-2", ...send }), false);
});
await test("RPC hilang pada skema bercabang tidak membuka semua cabang sebagai legacy", async () => {
  reset();
  rpcError = { code: "PGRST202", message: "missing RPC" };
  await assert.rejects(() => api.readConversationChat("A"), /Incomplete tree schema/);
});
await test("fork berhasil membuka percakapan baru dengan jalur salinan dan tanpa DELETE", async () => {
  reset();
  await store.loadConversation("A");
  const original = JSON.stringify(server);
  post = async (operation, id) => {
    assert.equal(operation, "fork");
    const path = treePath(server, id);
    server = {
      conversationId: "fork",
      activeLeafId: `fork-${id}`,
      nodes: path.map((node) => ({
        ...node,
        id: `fork-${node.id}`,
        parentId: node.parentId ? `fork-${node.parentId}` : null,
        conversationId: "fork",
      })),
    };
    return Response.json({ conversation_id: "fork", attachments_copied: false });
  };
  assert.equal(await store.forkConversationAt("answer-2"), true);
  assert.equal(snapshot().conversationId, "fork");
  assert.deepEqual(
    snapshot().messages.map((node) => node.id),
    ["fork-user-1", "fork-answer-2"],
  );
  assert.deepEqual(deletes, []);
  assert.equal(JSON.parse(original).nodes.length, 8);
});
await test("hasil Realtime lebih lama tidak menimpa leaf dari event terbaru", async () => {
  reset();
  await store.loadConversation("A");
  const rpcBefore = mock.rpc;
  let release!: () => void;
  let count = 0;
  mock.rpc = async () => {
    const first = ++count === 1;
    const data = treePath({ ...server, activeLeafId: first ? "answer-1" : "answer-3" }).map(toRow);
    if (first)
      await new Promise<void>((resolve) => {
        release = resolve;
      });
    return { data, error: null };
  };
  store.__testRealtime({
    eventType: "UPDATE",
    new: { id: "A", active_leaf_id: "answer-1" },
    old: {},
  });
  store.__testRealtime({
    eventType: "UPDATE",
    new: { id: "A", active_leaf_id: "answer-3" },
    old: {},
  });
  await new Promise((resolve) => setImmediate(resolve));
  release();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(snapshot().tree?.activeLeafId, "answer-3");
  mock.rpc = rpcBefore;
});
const restoredEnvelope = () => ({
  conversation_id: server.conversationId,
  pending_question: {
    id: "pending-A",
    conversation_id: server.conversationId,
    tool_name: "ask_user_question",
    parent_message_id: "user-1",
    expected_leaf_id: server.activeLeafId,
    questions: [
      {
        question: "Pilih lingkup",
        header: "Lingkup",
        multiSelect: false,
        options: [{ label: "Lokal" }, { label: "Global" }],
      },
    ],
  },
});
const settleTree = async () => {
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
};
await test("reload tree memulihkan kartu terikat parent termasuk regenerate di leaf assistant", async () => {
  reset();
  pendingQuestion = async () => Response.json(restoredEnvelope());
  await store.loadConversation("A");
  assert.equal(snapshot().activeQuestion?.treeParentId, "user-1");
  assert.equal(snapshot().activeQuestion?.treeExpectedLeafId, "answer-2");
  assert.equal(snapshot().messages.at(-1)?.streamStatus, "awaiting_input");
  assert.equal(await store.selectConversationBranch("answer-1"), false);
  await store.loadConversation("A");
  assert.equal(snapshot().messages.filter((m) => m.streamStatus === "awaiting_input").length, 1);
});
await test("init terakhir memulihkan pertanyaan pada jalur yang diverifikasi", async () => {
  reset();
  store.__devSeedChatState({ initialized: false });
  latest = "A";
  pendingQuestion = async () => Response.json(restoredEnvelope());
  await store.initChat();
  assert.equal(snapshot().conversationId, "A");
  assert.equal(snapshot().activeQuestion?.pendingId, "pending-A");
});
await test("pesan tampil sebelum discovery backend selesai; kirim ditahan sampai selesai", async () => {
  reset();
  let release!: (value: Response) => void;
  pendingQuestion = () =>
    new Promise((resolve) => {
      release = resolve;
    });
  const loading = store.loadConversation("A");
  await settleTree();
  assert.equal(snapshot().conversationId, "A");
  assert.ok(snapshot().messages.length > 0);
  assert.equal(snapshot().treeBusy, true);
  assert.equal(await store.sendChatMessage({ text: "terlalu cepat", ...send }), false);
  release(Response.json({ conversation_id: "A", pending_question: null }));
  await loading;
  assert.equal(snapshot().treeBusy, false);
  assert.equal(snapshot().treeStale, false);
  assert.ok(snapshot().messages.length > 0);
});
await test("init terakhir juga menampilkan pesan lebih dulu saat backend lambat", async () => {
  reset();
  store.__devSeedChatState({ initialized: false });
  latest = "A";
  let release!: (value: Response) => void;
  pendingQuestion = () =>
    new Promise((resolve) => {
      release = resolve;
    });
  const loading = store.initChat();
  await settleTree();
  assert.equal(snapshot().conversationId, "A");
  assert.ok(snapshot().messages.length > 0);
  assert.equal(snapshot().treeBusy, true);
  release(Response.json(restoredEnvelope()));
  await loading;
  assert.equal(snapshot().treeBusy, false);
  assert.equal(snapshot().activeQuestion?.pendingId, "pending-A");
  assert.equal(snapshot().messages.at(-1)?.streamStatus, "awaiting_input");
});
await test("pindah percakapan saat discovery berjalan tidak menyisakan treeBusy atau kartu lama", async () => {
  reset();
  let release!: (value: Response) => void;
  pendingQuestion = () =>
    new Promise((resolve) => {
      release = resolve;
    });
  const loading = store.loadConversation("A");
  await settleTree();
  store.startNewConversation();
  release(Response.json(restoredEnvelope()));
  await loading;
  assert.equal(snapshot().conversationId, null);
  assert.equal(snapshot().treeBusy, false);
  assert.equal(snapshot().activeQuestion, null);
  assert.deepEqual(snapshot().messages, []);
});
await test("metadata leaf basi atau parent off-path mengunci tree tanpa fallback legacy", async () => {
  for (const patch of [{ expected_leaf_id: "answer-1" }, { parent_message_id: "user-2" }]) {
    reset();
    const envelope = restoredEnvelope();
    Object.assign(envelope.pending_question, patch);
    pendingQuestion = async () => Response.json(envelope);
    await store.loadConversation("A");
    assert.equal(snapshot().activeQuestion, null);
    assert.equal(snapshot().treeStale, true);
    assert.equal(await store.sendChatMessage({ text: "blocked", ...send }), false);
    assert.equal(requests.length, 0);
  }
});
await test("API discovery gagal menahan send, reload sukses membuka guard", async () => {
  reset();
  pendingQuestion = async () => new Response(null, { status: 503 });
  await store.loadConversation("A");
  assert.equal(snapshot().treeStale, true);
  pendingQuestion = async () => Response.json({ conversation_id: "A", pending_question: null });
  await store.loadConversation("A");
  assert.equal(snapshot().treeStale, false);
});
await test("hasil discovery lambat tidak memasukkan kartu ke tujuan lain", async () => {
  reset();
  const envelope = restoredEnvelope();
  let release!: (value: Response) => void;
  pendingQuestion = () =>
    new Promise((resolve) => {
      release = resolve;
    });
  const loading = store.loadConversation("A");
  await settleTree();
  store.startNewConversation();
  release(Response.json(envelope));
  await loading;
  assert.equal(snapshot().conversationId, null);
  assert.equal(snapshot().activeQuestion, null);
  assert.deepEqual(snapshot().messages, []);
});
await test("account switch mencabut discovery pending lama sebelum restore", async () => {
  reset();
  Object.assign(globalThis, { window: {} });
  await store.initChat();
  Reflect.deleteProperty(globalThis, "window");
  accountChange("SIGNED_IN", { user: { id: "owner" } });
  const envelope = restoredEnvelope();
  let release!: (value: Response) => void;
  pendingQuestion = () =>
    new Promise((resolve) => {
      release = resolve;
    });
  const loading = store.loadConversation("A");
  await settleTree();
  accountChange("SIGNED_OUT", null);
  release(Response.json(envelope));
  await loading;
  assert.equal(snapshot().conversationId, null);
  assert.equal(snapshot().activeQuestion, null);
});
await test("research refresh tidak menimpa kartu restored aktif", async () => {
  reset();
  pendingQuestion = async () => Response.json(restoredEnvelope());
  await store.loadConversation("A");
  const before = snapshot().activeQuestion;
  assert.equal(await store.refreshResearchConversation("A", "research-result"), false);
  assert.equal(snapshot().activeQuestion, before);
  assert.equal(snapshot().messages.at(-1)?.id, before?.botMessageId);
});
await test("pilih cabang memulihkan hanya kartu milik jalur baru mengikuti kebijakan prefill existing", async () => {
  reset();
  await store.loadConversation("A");
  store.__devSeedChatState({ prefill: "draft bertahan" });
  pendingQuestion = async () => Response.json(restoredEnvelope());
  assert.equal(await store.selectConversationBranch("answer-1"), true);
  assert.equal(snapshot().activeQuestion?.treeExpectedLeafId, "follow-answer");
  // Existing branch-switch policy clears prefill; the metadata lookup does not clear it again.
  assert.equal(snapshot().tree?.activeLeafId, "follow-answer");
  assert.equal(snapshot().prefill, null);
});
await test("Realtime idle memulihkan pending dan leaf baru mencabut kartu cabang lama", async () => {
  reset();
  await store.loadConversation("A");
  store.__devSeedChatState({ prefill: "draft idle" });
  pendingQuestion = async () => Response.json(restoredEnvelope());
  store.__testRealtime({
    eventType: "UPDATE",
    new: { id: "A", ai_status: "awaiting_input" },
    old: {},
  });
  await settleTree();
  assert.equal(snapshot().activeQuestion?.treeExpectedLeafId, "answer-2");
  assert.equal(snapshot().prefill, "draft idle");
  const oldBubble = snapshot().activeQuestion!.botMessageId;
  server.activeLeafId = "answer-3";
  pendingQuestion = async () => Response.json({ conversation_id: "A", pending_question: null });
  store.__testRealtime({
    eventType: "UPDATE",
    new: { id: "A", active_leaf_id: "answer-3" },
    old: {},
  });
  assert.equal(snapshot().activeQuestion, null);
  await settleTree();
  assert.equal(snapshot().tree?.activeLeafId, "answer-3");
  assert.equal(
    snapshot().messages.some((m) => m.id === oldBubble),
    false,
  );
});
await test("resume kartu restored memakai ID pending dan bubble sama tanpa prompt baru", async () => {
  reset();
  pendingQuestion = async () => Response.json(restoredEnvelope());
  await store.loadConversation("A");
  const bubble = snapshot().activeQuestion!.botMessageId;
  stream = async function* (options) {
    requests.push(options);
    yield { type: "token", text: "Jawaban lanjutan" };
    yield {
      type: "ask_user_question",
      pending_id: "pending-next",
      conversation_id: "A",
      questions: restoredEnvelope().pending_question.questions,
    };
  };
  assert.equal(
    await store.respondToAskUserQuestion([{ question: "Pilih lingkup", selected: ["Lokal"] }]),
    true,
  );
  assert.equal(requests[0].pendingId, "pending-A");
  assert.equal(snapshot().activeQuestion?.botMessageId, bubble);
  assert.equal(snapshot().activeQuestion?.pendingId, "pending-next");
});
globalThis.fetch = fetchBefore;

// Transport SSE ASLI: hanya Auth dan fetch yang ditiru; FormData/negosiasi/reader adalah source aplikasi.
const wireBundle = await build({
  entryPoints: [resolve("src/lib/chat-sse.ts")],
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
  define: { "import.meta.env": "{}" },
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
          contents:
            "export const supabase = { auth: { getSession: async () => ({data:{session:{access_token:'test'}}}) } };",
          loader: "js",
        }));
      },
    },
  ],
});
const wire: typeof import("../src/lib/chat-sse.ts") = await import(
  `data:text/javascript;base64,${Buffer.from(wireBundle.outputFiles[0].text).toString("base64")}`
);
await test("FormData SSE mengirim regenerate_of/edit_of tanpa parameter silang", async () => {
  const bodies: FormData[] = [];
  globalThis.fetch = async (_input, init) => {
    bodies.push(init!.body as FormData);
    return new Response('data: {"type":"done","message":"ok"}\n\n', {
      headers: { "Content-Type": "text/event-stream" },
    });
  };
  for (const params of [{ regenerateOf: "assistant" }, { editOf: "user" }])
    for await (const _frame of wire.streamChat({
      message: "prompt",
      userName: "test",
      conversationId: "A",
      incognito: false,
      ...params,
    })) {
      assert.equal(_frame.type, "done");
    }
  assert.equal(bodies[0].get("regenerate_of"), "assistant");
  assert.equal(bodies[0].has("edit_of"), false);
  assert.equal(bodies[1].get("edit_of"), "user");
  assert.equal(bodies[1].has("regenerate_of"), false);
  assert.equal(bodies[0].get("conversation_id"), "A");
});
await test("transport menolak target ganda dan incognito sebelum fetch", async () => {
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    throw Error("unexpected");
  };
  for (const params of [
    { regenerateOf: "a", editOf: "u", incognito: false },
    { regenerateOf: "a", incognito: true },
  ])
    await assert.rejects(async () => {
      for await (const _frame of wire.streamChat({
        message: "p",
        userName: "t",
        conversationId: "A",
        ...params,
      }))
        void _frame;
    });
  assert.equal(calls, 0);
});
globalThis.fetch = fetchBefore;
Reflect.deleteProperty(globalThis, "__treeTest");
