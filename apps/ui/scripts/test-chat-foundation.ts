import assert from "node:assert/strict";
import { test } from "node:test";
import { resolve } from "node:path";
import { build } from "esbuild";
import { matchesSession } from "../src/lib/chat-foundation/session.ts";
import {
  referenceScope,
  readReferences,
  writeReferences,
  moveReferences,
} from "../src/lib/chat-foundation/references.ts";
import {
  acceptArtifactPrompt,
  claimArtifactPrompt,
  artifactDraftAction,
  publishArtifactDraft,
  subscribeArtifactDraft,
} from "../src/lib/chat-foundation/artifact-draft.ts";

// Bundle STORE ASLI. Hanya adapter jaringan/browser yang diganti, tanpa mengubah
// source store. esbuild sudah merupakan dependency Vite; tidak menginstal paket.
const row = (id: string, content = id) => ({
  id,
  role: "user",
  content,
  created_at: "2026-10-09T01:00:00Z",
  artifacts: null,
});
const deleted: string[] = [];
const errors: string[] = [];
const successes: Array<{ action?: { onClick: () => void } }> = [];
const conversation = (id: string, archived = false) => ({
  id,
  archived,
  pinned: true,
  updated_at: "2026-10-09T01:00:00.000Z",
  title: id,
  user_id: "owner",
  ai_status: "generating",
});
let archive: (
  row: ReturnType<typeof conversation>,
  value: boolean,
) => Promise<ReturnType<typeof conversation>> = async (row, archived) => ({
  ...row,
  archived,
  updated_at: "2026-10-09T02:00:00.000Z",
});
let calls = 0;
let researchBusy = false;
let conversationList: () => Promise<unknown[]> = async () => [];
let streamSource: (options: { signal: AbortSignal }) => AsyncGenerator<Record<string, unknown>> =
  async function* () {
    yield* []; // Adapter negatif: tidak menghasilkan frame, lalu menolak provider.
    throw new Error("Unexpected provider call");
  };
let list: (id: string) => Promise<unknown[]> = async (id) => [row(`${id}-user`)];
let remove: (id: string) => Promise<void> = async (id) => {
  deleted.push(id);
};
let download: () => Promise<unknown> = async () => ({ blob: new Blob(["file"]) });
let authCallback: ((event: string, session: unknown) => void) | undefined;
const mock = {
  researchBusy: () => researchBusy,
  list: (id: string) => list(id),
  remove: (id: string) => remove(id),
  download: () => download(),
  error: (value: string) => errors.push(value),
  success: (_value: string, options: { action?: { onClick: () => void } } = {}) =>
    successes.push(options),
  archive: (row: ReturnType<typeof conversation>, value: boolean) => archive(row, value),
  metadata: (id: string) => Promise.resolve(conversation(id)),
  conversations: () => conversationList(),
  stream: (options: { signal: AbortSignal }) => streamSource(options),
  auth: (callback: typeof authCallback) => {
    authCallback = callback;
  },
};
Object.assign(globalThis, { __foundationMock: mock });
const emptyAsync = "async () => {}";
const modules: Record<string, string> = {
  "@/lib/research/session":
    "export const researchSession = { isBusy: () => globalThis.__foundationMock.researchBusy(), setContext: () => {} };",
  react: "export const useSyncExternalStore = (_subscribe, snapshot) => snapshot();",
  sonner:
    "export const toast = { error: value => globalThis.__foundationMock.error(value), success: (...args) => globalThis.__foundationMock.success(...args) };",
  "@/lib/i18n": "export const getActionPromptTranslations = key => [key, key];",
  "@/lib/db/app-supabase":
    "export const appSupabase = { auth: { onAuthStateChange: callback => globalThis.__foundationMock.auth(callback) } };",
  "@/lib/account-memory": "export const notifyPreferenceSaved = () => {};",
  "@/lib/chat-notifications":
    "export const notifyResponseReady = () => {}; export const requestNotificationPermissionOnce = () => {}; export const truncateAnswerSnippet = text => text;",
  "@/lib/compress": "export const detectKind = () => 'document';",
  "@/lib/chat-compress": "export const compressForChat = async file => ({ file });",
  "@/lib/chat-sse":
    "export const CHAT_API_BASE = 'http://offline.invalid'; export const getAuthHeaders = async () => ({}); export class ChatUploadError extends Error {} export const streamChat = options => globalThis.__foundationMock.stream(options); export const streamAskUserResponse = streamChat; export const sanitizeAskUserQuestions = () => []; export const submitActionResponse = async () => ({ok:true}); export const stopTask = async () => {};",
  "@/lib/conversations": [
    "export const createConversation = async () => globalThis.__foundationMock.metadata('new-research');",
    "export const listMessages = id => globalThis.__foundationMock.list(id);",
    "export const deleteMessagesFrom = id => globalThis.__foundationMock.remove(id);",
    "export const downloadChatFile = () => globalThis.__foundationMock.download();",
    "export const getConversation = id => globalThis.__foundationMock.metadata(id);",
    "export const setConversationArchived = (...args) => globalThis.__foundationMock.archive(...args);",
    "export class ArchiveConflictError extends Error {} export const setAllConversationsArchived = async () => 0;",
    "export const listConversations = () => globalThis.__foundationMock.conversations(); export const getLatestConversation = async () => null; export const getPendingToolCall = async () => null;",
    ...[
      "deleteAllConversations",
      "deleteConversation",
      "deletePendingToolCall",
      "renameConversation",
      "setConversationPinned",
      "setConversationUnread",
    ].map((name) => `export const ${name} = ${emptyAsync};`),
  ].join("\n"),
};
const bundled = await build({
  entryPoints: [resolve("src/lib/chat-store.ts")],
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
  define: { "import.meta.env": '{"DEV":true,"VITE_CONVERSATION_TREE":"false"}' },
  // Akses reducer Realtime private HANYA pada bundle test, source produksi tetap private.
  footer: { js: "export { applyConversationChange as __testRealtime };" },
  plugins: [
    {
      name: "offline-foundation-adapters",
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
    },
  ],
});
const store: typeof import("../src/lib/chat-store.ts") & {
  __testRealtime: (payload: { eventType: string; new: unknown; old?: unknown }) => void;
} = await import(
  `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString("base64")}`
);
const snapshot = () => store.useChatStore();
const localAnswer = () => {
  calls++;
  return { text: "local answer" };
};
const send = () =>
  store.sendChatMessage({ text: "new", userName: "Test", errorText: "error", localAnswer });
const edit = () =>
  store.editAndResend({
    messageId: "A-user",
    newText: "edited",
    userName: "Test",
    errorText: "error",
    localAnswer,
  });
function deferred<T>() {
  let resolveValue!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((resolve, fail) => {
    resolveValue = resolve;
    reject = fail;
  });
  return { promise, resolve: resolveValue, reject };
}
function reset() {
  researchBusy = false;
  store.toggleIncognito(false);
  calls = 0;
  deleted.length = 0;
  errors.length = 0;
  successes.length = 0;
  conversationList = async () => [];
  streamSource = async function* () {
    yield* [];
    throw new Error("Unexpected provider call");
  };
  archive = async (row, archived) => ({ ...row, archived, updated_at: "2026-10-09T02:00:00.000Z" });
  list = async (id) => [row(`${id}-user`)];
  remove = async (id) => {
    deleted.push(id);
  };
  download = async () => ({ blob: new Blob(["file"]) });
}

await test("research lock rejects real store send/edit/retry/action before message deletion or provider", async () => {
  reset();
  await store.loadConversation("A");
  researchBusy = true;
  let downloadCalls = 0;
  download = async () => {
    downloadCalls++;
    return { blob: new Blob(["old file"]) };
  };
  store.__devSeedChatState({
    messages: snapshot().messages.map((message) => ({
      ...message,
      attachments: [{ name: "old.txt", fileId: "old-file", mimeType: "text/plain" }],
    })),
  });
  const before = snapshot().messages;
  assert.equal(await send(), false);
  assert.equal((await edit()).ok, false);
  assert.equal(
    await store.retryChatMessage({ messageId: "A-bot", userName: "Test", errorText: "error" }),
    false,
  );
  assert.equal(
    await store.repairDiagramInPlace({
      messageId: "A-bot",
      failedCode: "flowchart LR",
      userName: "Test",
      errorText: "error",
    }),
    false,
  );
  assert.deepEqual(await store.respondToAction({ messageId: "A-bot", decisions: [] }), {
    ok: false,
  });
  assert.equal(calls, 0);
  assert.equal(deleted.length, 0);
  assert.equal(downloadCalls, 0);
  assert.equal(snapshot().messages, before);
  researchBusy = false;
});

await test("real store adopts the first research conversation before publishing its ID", async () => {
  reset();
  store.startNewConversation();
  let adopted: string | null = null;
  const id = await store.prepareResearchConversation((conversationId) => {
    assert.equal(snapshot().conversationId, null);
    adopted = conversationId;
  });
  assert.equal(id, "new-research");
  assert.equal(adopted, id);
  assert.equal(snapshot().conversationId, id);
  assert.equal(calls, 0);
  assert.equal(snapshot().messages.length, 0);
});
await test("research refresh preserves draft/attachments and only reloads the current server path", async () => {
  reset();
  await store.loadConversation("A");
  const attachment = { file: new File(["x"], "draft.txt"), name: "draft.txt", url: null };
  store.__devSeedChatState({ prefill: "draft", attachments: [attachment] });
  assert.equal(await store.refreshResearchConversation("B", "answer"), false);
  list = async () => [row("request"), { ...row("answer"), role: "assistant" }];
  assert.equal(await store.refreshResearchConversation("A", "answer"), true);
  assert.equal(snapshot().prefill, "draft");
  assert.equal(snapshot().attachments[0], attachment);
  assert.equal(await store.refreshResearchConversation("A", "off-path-answer"), false);
});

await test("persisted research stage markers map to renderable labels without exposing job metadata", async () => {
  reset();
  list = async () => [
    {
      ...row("research-result"),
      role: "assistant",
      stages: [{ name: "deep_research", job_id: "private-job" }, "searching", null, { name: {} }],
    },
  ];
  await store.loadConversation("research");
  assert.deepEqual(snapshot().messages[0].stages, ["deep_research", "searching"]);
});
await test("research refresh ignores old conversation resolution after navigation", async () => {
  reset();
  await store.loadConversation("A");
  const pending = deferred<unknown[]>();
  list = (id) => (id === "A" ? pending.promise : Promise.resolve([row("B-user")]));
  const refresh = store.refreshResearchConversation("A", "answer");
  await store.loadConversation("B");
  pending.resolve([row("request"), row("answer")]);
  assert.equal(await refresh, false);
  assert.equal(snapshot().conversationId, "B");
  assert.equal(snapshot().messages[0].id, "B-user");
});

await test("epoch dan tujuan sama-sama wajib cocok", () => {
  const ticket = { epoch: 1, destination: "conversation:A" };
  assert.equal(matchesSession(ticket, { ...ticket, epoch: 2 }), false);
  assert.equal(matchesSession(ticket, { ...ticket, destination: "conversation:B" }), false);
});
await test("load A/B terbalik tidak mengembalikan layar ke A", async () => {
  reset();
  const a = deferred<unknown[]>();
  list = (id) => (id === "A" ? a.promise : Promise.resolve([row("B-user")]));
  const loading = store.loadConversation("A");
  await store.loadConversation("B");
  a.resolve([row("A-user")]);
  await loading;
  assert.equal(snapshot().conversationId, "B");
  assert.equal(snapshot().messages[0].id, "B-user");
});
for (const action of ["new", "incognito", "send"] as const) {
  await test(`load → ${action} membatalkan hasil load lama`, async () => {
    reset();
    const slow = deferred<unknown[]>();
    list = () => slow.promise;
    const loading = store.loadConversation("A");
    if (action === "new") store.startNewConversation();
    else if (action === "incognito") store.toggleIncognito(true);
    else await send();
    slow.resolve([row("A-user")]);
    await loading;
    assert.equal(snapshot().conversationId, null);
    assert.equal(
      snapshot().messages.some((message) => message.id === "A-user"),
      false,
    );
    assert.equal(snapshot().incognito, action === "incognito");
  });
}
await test("referensi A tidak ikut B; referensi sesi normal/incognito tidak bermigrasi silang", async () => {
  reset();
  await store.loadConversation("A");
  store.__devSeedChatState({ fileReferences: ["A-file"] });
  await store.loadConversation("B");
  assert.deepEqual(snapshot().fileReferences, []);
  await store.loadConversation("A");
  assert.deepEqual(snapshot().fileReferences, ["A-file"]);
  store.toggleIncognito(true);
  assert.deepEqual(snapshot().fileReferences, []);
  store.__devSeedChatState({ fileReferences: ["secret"] });
  store.toggleIncognito(false);
  assert.deepEqual(snapshot().fileReferences, []);
});
await test("salinan referensi tidak bisa dimutasi oleh pemanggil; migrasi new → ID tetap utuh", () => {
  const scope = referenceScope(null, false, 1);
  const refs = ["file"];
  const map = writeReferences(new Map(), scope, refs);
  refs.push("other");
  const moved = moveReferences(map, scope, "conversation:A");
  assert.deepEqual(readReferences(moved, "conversation:A"), ["file"]);
  assert.deepEqual(readReferences(moved, scope), []);
  assert.equal(moveReferences(map, "incognito:1", "conversation:A"), map);
});
await test("hapus gagal: pesan dan lampiran tetap utuh, tidak mengirim", async () => {
  reset();
  await store.loadConversation("A");
  const before = snapshot().messages;
  remove = async () => {
    throw new Error("DB unavailable");
  };
  assert.deepEqual(await edit(), { ok: false, reason: "delete_failed", name: undefined });
  assert.equal(snapshot().messages, before);
  assert.equal(calls, 0);
});
await test("edit berhasil hanya menghapus percakapan sumber sebelum mengirim", async () => {
  reset();
  await store.loadConversation("A");
  assert.deepEqual(await edit(), { ok: true });
  assert.deepEqual(deleted, ["A"]);
  assert.equal(calls, 1);
  assert.equal(snapshot().messages[0].text, "edited");
});
await test("pindah saat hapus berlangsung: tidak mengirim atau menimpa B", async () => {
  reset();
  await store.loadConversation("A");
  const slow = deferred<void>();
  remove = async (id) => {
    deleted.push(id);
    await slow.promise;
  };
  const editing = edit();
  await new Promise((resolve) => setTimeout(resolve, 0));
  await store.loadConversation("B");
  slow.resolve();
  assert.equal((await editing).ok, false);
  assert.equal(calls, 0);
  assert.equal(snapshot().conversationId, "B");
  assert.equal(snapshot().messages[0].id, "B-user");
  assert.deepEqual(deleted, ["A"]);
});
await test("pindah saat memulihkan lampiran: tidak menghapus atau memasang lampiran di B", async () => {
  reset();
  await store.loadConversation("A");
  store.__devSeedChatState({
    messages: [
      {
        ...snapshot().messages[0],
        attachments: [{ name: "file", mimeType: null, fileId: "file-id" }],
      },
    ],
  });
  const slow = deferred<unknown>();
  download = () => slow.promise;
  const editing = edit();
  await store.loadConversation("B");
  slow.resolve({ blob: new Blob(["file"]) });
  assert.equal((await editing).ok, false);
  assert.deepEqual(deleted, []);
  assert.equal(calls, 0);
  assert.deepEqual(snapshot().attachments, []);
});
await test("pindah saat mencari timestamp: penghapusan percakapan sumber pun dibatalkan", async () => {
  reset();
  await store.loadConversation("A");
  store.__devSeedChatState({ messages: [{ ...snapshot().messages[0], createdAtIso: undefined }] });
  const slow = deferred<unknown[]>();
  list = (id) => (id === "A" ? slow.promise : Promise.resolve([row("B-user")]));
  const editing = edit();
  await store.loadConversation("B");
  slow.resolve([row("A-user")]);
  await editing;
  assert.deepEqual(deleted, []);
  assert.equal(calls, 0);
  assert.equal(snapshot().conversationId, "B");
});
await test("timestamp tidak ditemukan: tidak mengirim dengan riwayat yang belum dipotong", async () => {
  reset();
  await store.loadConversation("A");
  store.__devSeedChatState({ messages: [{ ...snapshot().messages[0], createdAtIso: undefined }] });
  list = async () => [];
  assert.equal((await edit()).ok, false);
  assert.equal(calls, 0);
  assert.deepEqual(deleted, []);
  assert.equal(snapshot().messages.length, 1);
});
await test("edit ganda dan send selama edit aktif tidak mendahului operasi pertama", async () => {
  reset();
  await store.loadConversation("A");
  const slow = deferred<void>();
  remove = () => slow.promise;
  const first = edit();
  assert.equal((await edit()).ok, false);
  assert.equal(await send(), false);
  slow.resolve();
  assert.equal((await first).ok, true);
  assert.equal(calls, 1);
});
await test("artifact tanpa interaksi/dari lingkup lama ditolak, batas 4000 karakter dan interval 2 detik", () => {
  const base = { text: " hello ", interacted: true, active: true, now: 2000, lastAccepted: null };
  assert.equal(acceptArtifactPrompt({ ...base, interacted: false }), null);
  assert.equal(acceptArtifactPrompt({ ...base, active: false }), null);
  assert.equal(acceptArtifactPrompt({ ...base, lastAccepted: 1 }), null);
  assert.equal(acceptArtifactPrompt({ ...base, lastAccepted: 0 }), "hello");
  assert.equal(acceptArtifactPrompt({ ...base, text: "x".repeat(5000) })?.length, 4000);
  assert.equal(acceptArtifactPrompt({ ...base, text: " " }), null);
});
await test("dua tampilan artifact yang sama berbagi pembatas laju", () => {
  const artifact = {};
  const options = { text: "draft", interacted: true, active: true, now: 1 };
  assert.equal(claimArtifactPrompt(artifact, options), "draft");
  assert.equal(claimArtifactPrompt(artifact, { ...options, now: 500 }), null);
  assert.equal(claimArtifactPrompt(artifact, { ...options, now: 2001 }), "draft");
});
await test("artifact hanya aktif bila objeknya ada di pesan tujuan sekarang", async () => {
  reset();
  await store.loadConversation("A");
  const artifact = { type: "web-app", content: "<p>fixture</p>" };
  store.__devSeedChatState({
    messages: [{ ...snapshot().messages[0], artifacts: [artifact] }],
  });
  const scope = store.getChatDraftScope();
  assert.equal(store.isChatArtifactActive(artifact, scope), true);
  assert.equal(store.isChatArtifactActive({ ...artifact }, scope), false);
  await store.loadConversation("B");
  assert.equal(store.isChatArtifactActive(artifact, scope), false);
  assert.equal(store.isChatArtifactActive(artifact, store.getChatDraftScope()), false);
  store.startNewConversation();
  const fresh = store.getChatDraftScope();
  store.startNewConversation();
  assert.notEqual(store.getChatDraftScope(), fresh);
});
await test("lampiran kedaluwarsa menghentikan edit sebelum hapus dan menjaga draft lampiran", async () => {
  reset();
  await store.loadConversation("A");
  const draft = { file: new File(["draft"], "new.txt"), name: "new.txt", url: null };
  store.__devSeedChatState({
    attachments: [draft],
    messages: [
      {
        ...snapshot().messages[0],
        attachments: [{ name: "old.txt", mimeType: null, fileId: "expired" }],
      },
    ],
  });
  download = async () => ({ error: "expired" });
  assert.deepEqual(await edit(), { ok: false, reason: "attachment_expired", name: "old.txt" });
  assert.deepEqual(deleted, []);
  assert.equal(calls, 0);
  assert.equal(snapshot().messages.length, 1);
  assert.deepEqual(snapshot().attachments, [draft]);
});
await test("draft pengguna (termasuk spasi) membutuhkan konfirmasi; kanal draft tidak mengirim", () => {
  assert.equal(artifactDraftAction(""), "insert");
  assert.equal(artifactDraftAction("mine"), "confirm");
  assert.equal(artifactDraftAction(" "), "confirm");
  let received = "";
  const unsubscribe = subscribeArtifactDraft((draft) => {
    received = draft.text;
  });
  publishArtifactDraft({ text: "suggested", scope: "conversation:A" });
  assert.equal(received, "suggested");
  unsubscribe();
  publishArtifactDraft({ text: "ignored", scope: "conversation:A" });
  assert.equal(received, "suggested");
});

await test("retry lama tidak membocorkan versi, lampiran atau referensi ke pengiriman B", async () => {
  reset();
  await store.loadConversation("A");
  const user = snapshot().messages[0];
  store.__devSeedChatState({
    messages: [
      user,
      { id: "A-bot", role: "bot", text: "old answer", createdAt: 1, streamStatus: "failed" },
    ],
    lastRequest: {
      messageId: "A-bot",
      botMessageId: "A-bot",
      userMessageId: "A-user",
      prompt: "A-user",
      attachments: [],
      fileReferences: ["A-file"],
    },
  });
  const slow = deferred<void>();
  remove = () => slow.promise;
  const retrying = store.retryChatMessage({
    messageId: "A-bot",
    userName: "Test",
    errorText: "error",
    localAnswer,
  });
  await new Promise((resolve) => setTimeout(resolve, 0));
  await store.loadConversation("B");
  await send();
  assert.equal(snapshot().messages.at(-1)?.versionNumber, undefined);
  assert.deepEqual(snapshot().fileReferences, []);
  slow.resolve();
  assert.equal(await retrying, false);
  assert.equal(snapshot().conversationId, "B");
  assert.equal(calls, 1);
});

await test("edit incognito memotong riwayat lokal tanpa menghapus DB", async () => {
  reset();
  store.toggleIncognito(true);
  store.__devSeedChatState({
    messages: [{ id: "A-user", role: "user", text: "old", createdAt: 1 }],
    incognitoHistory: [{ role: "user", text: "old" }],
  });
  assert.equal((await edit()).ok, true);
  assert.deepEqual(deleted, []);
  assert.deepEqual(snapshot().incognitoHistory, []);
  assert.equal(snapshot().messages[0].text, "edited");
});

await test("akun berubah saat edit: operasi lama tidak menghapus atau mengirim", async () => {
  reset();
  Object.assign(globalThis, { window: { setTimeout } });
  await store.initChat();
  assert.ok(authCallback);
  authCallback("SIGNED_IN", { user: { id: "owner" } });
  await store.loadConversation("A");
  store.__devSeedChatState({
    messages: [
      {
        ...snapshot().messages[0],
        attachments: [{ name: "file", mimeType: null, fileId: "stored" }],
      },
    ],
  });
  const slow = deferred<unknown>();
  download = () => slow.promise;
  const editing = edit();
  authCallback("SIGNED_OUT", null);
  slow.resolve({ blob: new Blob(["file"]) });
  assert.equal((await editing).ok, false);
  assert.equal(calls, 0);
  assert.deepEqual(deleted, []);
  assert.deepEqual(snapshot().messages, []);
  assert.deepEqual(snapshot().fileReferences, []);
  Reflect.deleteProperty(globalThis, "window");
});

await test("arsip mempertahankan pesan parsial, pending, referensi dan sematan", async () => {
  reset();
  await store.loadConversation("A");
  const active = conversation("A");
  store.__devSeedChatState({
    conversations: [active as never],
    activeConversation: active as never,
    pending: true,
    fileReferences: ["ref-A"],
  });
  const messages = snapshot().messages;
  const archived = await store.archiveConversation(active as never, true);
  assert.equal(archived?.pinned, true);
  assert.equal(snapshot().activeConversation?.archived, true);
  assert.equal(snapshot().conversations.length, 0);
  assert.equal(snapshot().messages, messages);
  assert.equal(snapshot().pending, true);
  assert.deepEqual(snapshot().fileReferences, ["ref-A"]);
});
await test("arsip lambat tidak mengubah layar percakapan yang baru dibuka", async () => {
  reset();
  await store.loadConversation("A");
  const slow = deferred<ReturnType<typeof conversation>>();
  archive = () => slow.promise;
  const archiving = store.archiveConversation(conversation("A") as never, true);
  await store.loadConversation("B");
  slow.resolve({ ...conversation("A", true), updated_at: "2026-10-09T02:00:00.000Z" });
  await archiving;
  assert.equal(snapshot().conversationId, "B");
  assert.equal(snapshot().activeConversation?.id, "B");
  assert.equal(snapshot().messages[0].id, "B-user");
});
await test("undo memakai timestamp hasil mutasi, bukan timestamp sebelum arsip", async () => {
  reset();
  await store.loadConversation("A");
  const calls: Array<{ timestamp: string; archived: boolean }> = [];
  archive = async (row, archived) => {
    calls.push({ timestamp: row.updated_at, archived });
    return { ...row, archived, updated_at: "2026-10-09T02:00:00.000Z" };
  };
  await store.archiveConversation(conversation("A") as never, true);
  successes[0].action?.onClick();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(calls, [
    { timestamp: "2026-10-09T01:00:00.000Z", archived: true },
    { timestamp: "2026-10-09T02:00:00.000Z", archived: false },
  ]);
  assert.equal(snapshot().activeConversation?.archived, false);
});
await test("respons arsip lama tidak menimpa metadata Realtime yang lebih baru", async () => {
  reset();
  await store.loadConversation("A");
  const slow = deferred<ReturnType<typeof conversation>>();
  archive = () => slow.promise;
  const archiving = store.archiveConversation(conversation("A") as never, true);
  store.__testRealtime({
    eventType: "UPDATE",
    new: {
      ...conversation("A", true),
      title: "Judul tab lain",
      updated_at: "2026-10-09T03:00:00.000Z",
    },
  });
  // Refresh stub tetap memberi row terbaru setelah benturan.
  const prior = mock.metadata;
  mock.metadata = async () => ({
    ...conversation("A", true),
    title: "Judul tab lain",
    updated_at: "2026-10-09T03:00:00.000Z",
  });
  slow.resolve({ ...conversation("A", true), updated_at: "2026-10-09T02:00:00.000Z" });
  assert.equal(await archiving, null);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(snapshot().activeConversation?.title, "Judul tab lain");
  assert.equal(successes.length, 0);
  mock.metadata = prior;
});
await test("Realtime arsip menyembunyikan daftar dan pemulihan mengembalikan sematan", async () => {
  reset();
  await store.loadConversation("A");
  store.__devSeedChatState({ conversations: [conversation("A") as never] });
  store.__testRealtime({ eventType: "UPDATE", new: conversation("A", true) });
  assert.equal(snapshot().conversations.length, 0);
  assert.equal(snapshot().activeConversation?.archived, true);
  store.__testRealtime({ eventType: "UPDATE", new: conversation("A", false) });
  assert.equal(snapshot().conversations[0].pinned, true);
  assert.equal(snapshot().activeConversation?.archived, false);
});

// API asli + adapter PostgREST offline: verifikasi perilaku filter/paginasi/CAS tanpa akun live.
await test("hasil daftar sebelum Realtime arsip tidak mengembalikan row aktif lama", async () => {
  reset();
  await store.loadConversation("A");
  const slow = deferred<unknown[]>();
  conversationList = () => slow.promise;
  const refresh = store.refreshConversationList();
  store.__testRealtime({ eventType: "UPDATE", new: conversation("A", true) });
  slow.resolve([conversation("A")]);
  await refresh;
  assert.deepEqual(snapshot().conversations, []);
  assert.equal(snapshot().activeConversation?.archived, true);
});
await test("arsip selama SSE asli tidak abort run; jawaban lanjut sampai final", async () => {
  reset();
  await store.loadConversation("A");
  const ready = deferred<void>();
  const resume = deferred<void>();
  let signal: AbortSignal | undefined;
  streamSource = async function* (options) {
    signal = options.signal;
    yield { type: "token", text: "Jawaban parsial" };
    ready.resolve();
    await resume.promise;
    yield {
      type: "done",
      conversation_id: "A",
      message_id: "A-final",
      message: "Jawaban parsial sampai selesai",
      artifacts: [],
    };
  };
  const sending = store.sendChatMessage({
    text: "Pertanyaan",
    userName: "Test",
    errorText: "error",
  });
  await ready.promise;
  assert.equal(snapshot().pending, true);
  assert.equal(snapshot().messages.at(-1)?.text, "Jawaban parsial");
  await store.archiveConversation(snapshot().activeConversation!, true);
  assert.equal(signal?.aborted, false);
  assert.equal(snapshot().activeConversation?.archived, true);
  assert.equal(snapshot().messages.at(-1)?.text, "Jawaban parsial");
  resume.resolve();
  assert.equal(await sending, true);
  assert.equal(snapshot().messages.at(-1)?.text, "Jawaban parsial sampai selesai");
  assert.equal(snapshot().messages.at(-1)?.streamStatus, "final");
  assert.equal(snapshot().pending, false);
  store.startNewConversation();
});
await test("akun berganti selama arsip: hasil dan undo lama tidak masuk akun baru", async () => {
  reset();
  assert.ok(authCallback);
  authCallback("SIGNED_IN", { user: { id: "archive-owner" } });
  await store.loadConversation("A");
  const slow = deferred<ReturnType<typeof conversation>>();
  archive = () => slow.promise;
  const archiving = store.archiveConversation(conversation("A") as never, true);
  authCallback("SIGNED_OUT", null);
  slow.resolve(conversation("A", true));
  assert.equal(await archiving, null);
  assert.equal(snapshot().conversationId, null);
  assert.deepEqual(snapshot().messages, []);
  assert.equal(successes.length, 0);
});

const outlineFrame = {
  type: "response_outline",
  version: 1,
  sections: [{ id: "o1", title: "Ringkasan", level: 2, kind: "summary" }],
};
const sendOutlineTest = () =>
  store.sendChatMessage({ text: "Outline test", userName: "Test", errorText: "error" });
for (const first of [
  null,
  { type: "token", text: "partial" },
  { type: "segment_start", segment: { id: "s1", type: "markdown", status: "streaming" } },
]) {
  await test(`outline store: early-only after ${first?.type ?? "no content"}`, async () => {
    reset();
    await store.loadConversation("A");
    streamSource = async function* () {
      if (first) yield first;
      yield outlineFrame;
      assert.equal(Boolean(snapshot().messages.at(-1)?.responseOutline), first === null);
      yield { ...outlineFrame, sections: [{ ...outlineFrame.sections[0], title: "replacement" }] };
      assert.equal(
        snapshot().messages.at(-1)?.responseOutline?.sections[0]?.title,
        first === null ? "Ringkasan" : undefined,
      );
      yield {
        type: "done",
        conversation_id: "A",
        message_id: "outline-final",
        message: "## Ringkasan\nFinal",
        artifacts: [],
      };
      yield { ...outlineFrame, sections: [{ ...outlineFrame.sections[0], title: "late" }] };
    };
    assert.equal(await sendOutlineTest(), true);
    assert.equal(snapshot().messages.at(-1)?.streamStatus, "final");
    assert.notEqual(snapshot().messages.at(-1)?.responseOutline?.sections[0]?.title, "late");
    store.startNewConversation();
  });
}
await test("outline malformed/unknown frame leaves real stream healthy", async () => {
  reset();
  await store.loadConversation("A");
  streamSource = async function* () {
    yield { ...outlineFrame, sections: null };
    yield { type: "future_frame" };
    yield outlineFrame;
    assert.equal(snapshot().messages.at(-1)?.responseOutline?.sections[0]?.title, "Ringkasan");
    yield { type: "token", text: "Body" };
    yield { type: "status", stage: "expanding" };
    yield {
      type: "done",
      conversation_id: "A",
      message_id: "outline-ok",
      message: "Body expanded",
      artifacts: [],
    };
  };
  assert.equal(await sendOutlineTest(), true);
  assert.equal(snapshot().messages.at(-1)?.text, "Body expanded");
  assert.deepEqual(snapshot().messages.at(-1)?.stages, ["expanding"]);
  store.startNewConversation();
});
await test("outline detached run never enters conversation B", async () => {
  reset();
  await store.loadConversation("A");
  const ready = deferred<void>();
  const release = deferred<void>();
  streamSource = async function* () {
    yield { type: "status", stage: "outlining" };
    ready.resolve();
    await release.promise;
    yield outlineFrame;
    yield {
      type: "done",
      conversation_id: "A",
      message_id: "A-outline",
      message: "A final",
      artifacts: [],
    };
  };
  const sending = sendOutlineTest();
  await ready.promise;
  await store.loadConversation("B");
  release.resolve();
  await sending;
  assert.equal(snapshot().conversationId, "B");
  assert.ok(snapshot().messages.every((m) => !m.responseOutline));
  store.startNewConversation();
});
await test("retry starts without old outline; reload never persists it", async () => {
  reset();
  await store.loadConversation("A");
  streamSource = async function* () {
    yield outlineFrame;
    yield {
      type: "done",
      conversation_id: "A",
      message_id: "old-outline",
      message: "Old answer",
      artifacts: [],
    };
  };
  await sendOutlineTest();
  const old = snapshot().messages.at(-1)!;
  assert.ok(old.renderKey);
  assert.notEqual(old.renderKey, old.id);
  store.__devSeedChatState({
    messages: snapshot().messages.map((m) =>
      m.role === "user" ? { ...m, createdAtIso: "2026-10-09T01:00:00Z" } : m,
    ),
  });
  streamSource = async function* () {
    assert.equal(snapshot().messages.at(-1)?.responseOutline, undefined);
    yield {
      type: "done",
      conversation_id: "A",
      message_id: "new-outline",
      message: "New answer",
      artifacts: [],
    };
  };
  assert.equal(
    await store.retryChatMessage({ messageId: old.id, userName: "Test", errorText: "error" }),
    true,
  );
  assert.ok(snapshot().messages.at(-1)?.versions?.length);
  assert.equal(snapshot().messages.at(-1)?.responseOutline, undefined);
  assert.notEqual(snapshot().messages.at(-1)?.renderKey, old.renderKey);
  await store.loadConversation("B");
  await store.loadConversation("A");
  assert.ok(snapshot().messages.every((m) => !m.responseOutline));
  store.startNewConversation();
});

await test("resume outline resets old outline and completes the same bubble", async () => {
  reset();
  await store.loadConversation("A");
  store.__devSeedChatState({
    messages: [
      ...snapshot().messages,
      {
        id: "ask-bot",
        role: "bot",
        text: "",
        createdAt: 1,
        streamStatus: "awaiting_input",
        responseOutline: {
          version: 1,
          sections: [{ id: "old", title: "Old", level: 2, kind: "other" }],
        },
      },
    ],
    activeQuestion: {
      pendingId: "pending",
      conversationId: "A",
      botMessageId: "ask-bot",
      questions: [],
      pinned: false,
    },
    pending: false,
  });
  streamSource = async function* () {
    assert.equal(snapshot().messages.at(-1)?.responseOutline, undefined);
    yield outlineFrame;
    assert.equal(snapshot().messages.at(-1)?.responseOutline?.sections[0].title, "Ringkasan");
    yield { type: "token", text: "Resume" };
    yield {
      type: "done",
      conversation_id: "A",
      message_id: "ask-final",
      message: "Resume final",
      artifacts: [],
    };
  };
  assert.equal(await store.respondToAskUserQuestion([]), true);
  assert.equal(snapshot().messages.at(-1)?.text, "Resume final");
  assert.equal(snapshot().messages.at(-1)?.streamStatus, "final");
  store.startNewConversation();
});
await test("cancel outline stream preserves partial text and cancelled status", async () => {
  reset();
  await store.loadConversation("A");
  const ready = deferred<void>();
  const release = deferred<void>();
  streamSource = async function* (options) {
    yield outlineFrame;
    yield { type: "token", text: "Partial" };
    ready.resolve();
    await release.promise;
    if (options.signal.aborted) throw new DOMException("Cancelled", "AbortError");
  };
  const sending = sendOutlineTest();
  await ready.promise;
  store.cancelStream();
  release.resolve();
  await sending;
  assert.equal(snapshot().messages.at(-1)?.streamStatus, "cancelled");
  assert.equal(snapshot().messages.at(-1)?.streaming, false);
  assert.equal(snapshot().messages.at(-1)?.text, "Partial");
  store.startNewConversation();
});

const dbRows = Array.from({ length: 81 }, (_, index) => ({
  ...conversation(String(index), index >= 35),
  updated_at: String(index).padStart(4, "0"),
}));
const dbCalls: string[] = [];
let apiRows = dbRows;
let rpcRows: Array<Record<string, unknown>> = [];
let authenticated = true;
const db = {
  auth: {
    getUser: async () => ({ data: { user: authenticated ? { id: "owner" } : null }, error: null }),
  },
  rpc: async () => ({ data: rpcRows, error: null }),
  from: (table: string) => {
    dbCalls.push(table);
    const filters: Array<(row: (typeof dbRows)[number]) => boolean> = [];
    let range: [number, number] | null = null;
    let limit: number | null = null;
    let mutation: Partial<(typeof dbRows)[number]> | null = null;
    const result = () => {
      let rows = apiRows
        .filter((row) => filters.every((match) => match(row)))
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
      if (range) rows = rows.slice(range[0], range[1] + 1);
      if (limit !== null) rows = rows.slice(0, limit);
      if (mutation) {
        const ids = new Set(rows.map((row) => row.id));
        apiRows = apiRows.map((row) =>
          ids.has(row.id) ? { ...row, ...mutation, updated_at: "next" } : row,
        );
        rows = apiRows.filter((row) => ids.has(row.id));
      }
      return { data: rows, error: null, count: rows.length };
    };
    const builder = {
      select: () => builder,
      order: () => builder,
      eq: (key: keyof (typeof dbRows)[number], value: unknown) => {
        filters.push((row) => row[key] === value);
        return builder;
      },
      in: (key: keyof (typeof dbRows)[number], values: unknown[]) => {
        filters.push((row) => values.includes(row[key]));
        return builder;
      },
      ilike: (_key: string, value: string) => {
        filters.push((row) => row.title.includes(value.slice(1, -1)));
        return builder;
      },
      range: (start: number, end: number) => {
        range = [start, end];
        return builder;
      },
      limit: (value: number) => {
        limit = value;
        return builder;
      },
      update: (value: typeof mutation) => {
        mutation = value;
        return builder;
      },
      maybeSingle: async () => {
        const page = result();
        return { ...page, data: page.data[0] ?? null };
      },
      then: (done: (value: ReturnType<typeof result>) => unknown) =>
        Promise.resolve(result()).then(done),
    };
    return builder;
  },
};
Object.assign(globalThis, { __archiveDb: db });
const apiBundle = await build({
  entryPoints: [resolve("src/lib/conversations.ts")],
  bundle: true,
  write: false,
  platform: "node",
  format: "esm",
  plugins: [
    {
      name: "archive-db-adapter",
      setup(plugin) {
        plugin.onResolve({ filter: /^@\/lib\/db\/app-supabase$/ }, () => ({
          path: "db",
          namespace: "offline",
        }));
        plugin.onLoad({ filter: /.*/, namespace: "offline" }, () => ({
          contents: "export const appSupabase = globalThis.__archiveDb;",
          loader: "js",
        }));
      },
    },
  ],
});
const api: typeof import("../src/lib/conversations.ts") = await import(
  `data:text/javascript;base64,${Buffer.from(apiBundle.outputFiles[0].text).toString("base64")}`
);
await test("35 aktif tetap memenuhi limit 30 meski 46 arsip lebih baru", async () => {
  const rows = await api.listConversations();
  assert.equal(rows.length, 30);
  assert.ok(rows.every((row) => !row.archived));
  assert.equal((await api.getLatestConversation())?.archived, false);
});
await test("paginasi arsip 30+16 tanpa duplikat dan pencarian sebelum halaman", async () => {
  const first = await api.listArchivedConversations();
  const second = await api.listArchivedConversations({ offset: 30 });
  assert.equal(first.rows.length, 30);
  assert.equal(first.hasMore, true);
  assert.equal(second.rows.length, 16);
  assert.equal(second.hasMore, false);
  assert.equal(new Set([...first.rows, ...second.rows].map((row) => row.id)).size, 46);
  const found = await api.listArchivedConversations({ query: "80" });
  assert.equal(found.rows.length, 1);
  assert.equal(found.rows[0].id, "80");
});
await test("pencarian isi mencakup kedua status; metadata satu kueri dan mengecualikan row tidak terbaca", async () => {
  dbCalls.length = 0;
  rpcRows = ["1", "80", "80", "absent"].map((id, index) => ({
    conversation_id: id,
    message_id: String(index),
    title: id,
    content: "bukti",
    created_at: "now",
  }));
  const found = await api.searchMessageContents("bukti");
  assert.deepEqual(
    found.map((row) => row.archived),
    [false, true, true],
  );
  assert.deepEqual(dbCalls, ["conversations"]);
  rpcRows = [];
  dbCalls.length = 0;
  assert.deepEqual(await api.searchMessageContents("kosong"), []);
  assert.deepEqual(dbCalls, []);
});
await test("CAS undo menolak perubahan tab lain dan mutasi hanya mengubah archived", async () => {
  const original = apiRows[0];
  const archived = await api.setConversationArchived(original as never, true);
  assert.equal(archived.archived, true);
  assert.equal(archived.pinned, original.pinned);
  apiRows = apiRows.map((row) =>
    row.id === original.id ? { ...row, title: "Tab lain", updated_at: "newer" } : row,
  );
  await assert.rejects(
    () => api.setConversationArchived(archived, false),
    api.ArchiveConflictError,
  );
  assert.equal(apiRows[0].archived, true);
  assert.equal(apiRows[0].title, "Tab lain");
});
await test("bulk hanya pemilik terautentikasi dan count tepat; akun kosong ditolak", async () => {
  apiRows = [...dbRows, { ...conversation("other"), user_id: "other" }];
  assert.equal(await api.setAllConversationsArchived(true), 35);
  assert.equal(apiRows.find((row) => row.id === "other")?.archived, false);
  authenticated = false;
  await assert.rejects(
    () => api.setConversationArchived(apiRows[1] as never, false),
    /authenticated/,
  );
  await assert.rejects(() => api.setAllConversationsArchived(false), /authenticated/);
});
delete (globalThis as typeof globalThis & { __foundationMock?: unknown }).__foundationMock;
Reflect.deleteProperty(globalThis, "__archiveDb");

const metaBundle = await build({
  entryPoints: [resolve("src/lib/code-block-meta.ts")],
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
});
const meta: typeof import("../src/lib/code-block-meta.ts") = await import(
  `data:text/javascript;base64,${Buffer.from(metaBundle.outputFiles[0].text).toString("base64")}`
);
await test("terminal tanpa label mengenali perintah; prosa dan text eksplisit tetap teks", () => {
  for (const command of [
    "npm run build",
    "pip install pytest",
    "git status",
    "cd project",
    "$ npm ci",
  ]) {
    assert.equal(meta.describeCodeBlock(undefined, command).role, "terminal", command);
  }
  for (const prose of [
    "Ini kalimat biasa",
    "npm adalah pengelola paket",
    "git membantu kolaborasi",
    "npm run build\nPenjelasan berikutnya",
  ]) {
    assert.equal(meta.describeCodeBlock(undefined, prose).role, null, prose);
  }
  assert.equal(meta.describeCodeBlock("text", "npm run build").role, null);
});
