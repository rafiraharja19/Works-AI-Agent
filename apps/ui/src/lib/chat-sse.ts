import type { ResponseOutline } from "./chat/outline";
import { ApiError, authHeaders, getConnection } from "@/lib/api";
import type { ResponseSegment, SegmentEvent } from "@/lib/chat-segments";
import type { ToolActivityItem } from "@/lib/activity/model";
import type { ReasoningFrame } from "@/lib/activity/reasoning";

// Works hanya bicara ke backend lokal; alamat dan token sesi datang dari klien API tunggal (`api.ts`). Nilai dibaca saat modul
// dimuat, jadi mengubah sambungan di halaman Status memuat ulang halaman.
export const CHAT_API_BASE = getConnection().apiBase;
export const CHAT_STREAM_ENDPOINT = `${CHAT_API_BASE}/api/chat/stream`;
export const ACTION_RESPONSE_ENDPOINT = `${CHAT_API_BASE}/api/chat/action-response`;
export const ASK_USER_RESPONSE_ENDPOINT = `${CHAT_API_BASE}/api/chat/ask-user-response`;
export const QUICK_CREATE_REMINDER_ENDPOINT = `${CHAT_API_BASE}/api/reminders/quick-create`;
export const TTS_ENDPOINT = `${CHAT_API_BASE}/api/tts`;
export const DOCUMENT_EXPORT_ENDPOINT = `${CHAT_API_BASE}/api/export/document`;
export const TABLE_EXPORT_ENDPOINT = `${CHAT_API_BASE}/api/export/table`;

export async function getAuthHeaders(): Promise<Record<string, string>> {
  const headers = authHeaders();
  if (!headers.Authorization) throw new ApiError("unauthorized", "Session token required");
  return headers;
}

/** Audio jawaban; `truncated` bila backend hanya membacakan bagian awal (jawaban sangat panjang). */
export async function fetchTtsAudioInfo(text: string): Promise<{ blob: Blob; truncated: boolean }> {
  const headers = await getAuthHeaders();
  const response = await fetch(TTS_ENDPOINT, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });
  if (!response.ok) {
    throw new Error(`TTS request failed with status ${response.status}`);
  }
  return { blob: await response.blob(), truncated: response.headers.get("X-TTS-Truncated") === "1" };
}

export async function fetchTtsAudio(text: string): Promise<Blob> {
  return (await fetchTtsAudioInfo(text)).blob;
}

/**
 * Galat ekspor dari backend. Hanya status dengan pesan ramah buatan backend (413 konten terlalu panjang untuk PDF,
 * 503 antrean render PDF penuh, 504 render melewati batas waktu) yang membawa `detail` untuk ditampilkan ke pengguna.
 */
export class ExportRequestError extends Error {
  readonly status: number;
  readonly detail: string | null;

  constructor(message: string, status: number, detail: string | null) {
    super(message);
    this.name = "ExportRequestError";
    this.status = status;
    this.detail = detail;
  }
}

const FRIENDLY_EXPORT_STATUSES = new Set([413, 503, 504]);

async function exportRequestError(response: Response, label: string): Promise<ExportRequestError> {
  let detail: string | null = null;
  if (FRIENDLY_EXPORT_STATUSES.has(response.status)) {
    try {
      const body = (await response.json()) as { detail?: unknown };
      if (typeof body.detail === "string" && body.detail.trim()) detail = body.detail.trim();
    } catch {
      detail = null;
    }
  }
  return new ExportRequestError(
    `${label} failed with status ${response.status}`,
    response.status,
    detail,
  );
}

export async function fetchDocumentExport(params: {
  title: string;
  content: string;
  format: "pdf" | "docx";
}): Promise<Blob> {
  const headers = await getAuthHeaders();
  const response = await fetch(DOCUMENT_EXPORT_ENDPOINT, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  if (!response.ok) {
    throw await exportRequestError(response, "Document export");
  }
  return response.blob();
}

export async function fetchTableExport(params: {
  title: string;
  columns: string[];
  rows: string[][];
}): Promise<Blob> {
  const headers = await getAuthHeaders();
  const response = await fetch(TABLE_EXPORT_ENDPOINT, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  if (!response.ok) {
    throw await exportRequestError(response, "Table export");
  }
  return response.blob();
}

export type SourceItem = {
  id: string;
  title: string;
  course: string | null;
  category: string | null;
  day_label: string | null;
  date_label: string | null;
  time_label: string | null;
  location: string | null;
};

export type WebSource = {
  title: string;
  url: string;
  domain: string;
  snippet: string;
  favicon: string;
  /** Nomor sitasi [n] dari backend (Phase 7); dipakai agar chip menunjuk sumber yang benar. */
  n?: number;
  /** official | credible | other: kelas sumber menurut kebijakan sumber backend. */
  source_tier?: "official" | "credible" | "other";
  /** Tanggal terbaru yang terlihat di hasil (YYYY-MM-DD); bukan klaim tanggal terbit. */
  date_hint?: string;
  retrieved_at?: string;
};

export type ImageResult = {
  title: string;
  image_url: string;
  thumbnail_url: string;
  source_url: string;
  source_domain: string;
  width: number | null;
  height: number | null;
};

export type AskUserQuestionOption = {
  label: string;
  description?: string;
  preview?: string;
  /** 14b.B2a: id stabil opsi (kartu izin: approve, approve_session, deny); kartu lama tanpa id dijawab dengan label. */
  id?: string;
  tone?: "primary" | "danger" | "neutral";
};

/** Blok detail kartu (14b.B2a): kode, perintah, diff, jalur, atau teks. */
export type AskUserQuestionDetail = { type: "code" | "diff" | "command" | "path" | "text"; text: string; language?: string };

export type AskUserQuestionItem = {
  question: string;
  header: string;
  multiSelect: boolean;
  rank?: boolean;
  /** Kalau diisi, pertanyaan ini input bebas ketik (bukan choice-based) --
   * "options" kosong, jawaban ditampung di AskUserQuestionAnswerInput.other_text. */
  input_type?: "text" | "number" | "date";
  /** Unified diff untuk kartu persetujuan edit (hanya tampilan; backend menghitung ulang saat eksekusi). */
  diff?: string;
  /** 14b.B2a: jenis kartu dan metadata kartu izin. Kartu lama tidak membawanya (jenis dikenali dari `header`). */
  kind?: "question" | "approval" | "plan";
  summary?: string;
  tool?: string;
  target?: string;
  reason?: string;
  /** Kartu akses di luar folder: hanya bisa disetujui lewat dialog di komputer; di kanal lain hanya bisa ditolak. */
  desktop_only?: boolean;
  /** Sumber taint giliran (mis. `web:example.com`, `web_search`); ada hanya bila giliran memuat konten web tak tepercaya. */
  tainted_by?: string;
  /** Kartu `request_secret` (26.5): halaman pembuatan kunci; dari model, jadi divalidasi lagi sebelum ditautkan. */
  url?: string;
  /** ISO UTC kapan kartu izin kedaluwarsa. */
  expires_at?: string | null;
  detail?: AskUserQuestionDetail;
  /** Kartu Rencana: urutan revisi (1 = pertama, naik tiap Revise). */
  revision?: number;
  options: AskUserQuestionOption[];
};

export type SseFrame =
  | ({ type: "response_outline" } & ResponseOutline)
  | { type: "status"; stage: string; conversation_id?: string | null; attempt?: number }
  | { type: "token"; text: string }
  | { type: "artifacts"; artifacts: Record<string, unknown>[] }
  /** Phase 302: catatan Explain; dikirim SETELAH done (isi mentah, divalidasi di `parseExplainNotes`). */
  | { type: "explain_notes"; message_id: string | null; notes: unknown }
  /** 14b.B4f: hasil belajar giliran ini (bentuk `learned` active-path); `items` kosong = selesai tanpa hasil. Datang di ekor, setelah jawaban final. */
  | { type: "learning_update"; message_id: string | null; items: unknown }
  /** Phase 303: pertanyaan side chat soal file/artifact main chat; klien menawarkan memindahkannya. */
  | { type: "side_chat_redirect"; question: string }
  | {
      type: "attachments";
      items: Array<{ name: string; file_id?: string; stored?: boolean }>;
    }
  | {
      type: "ask_user_question";
      pending_id: string;
      conversation_id: string | null;
      questions: AskUserQuestionItem[];
    }
  | {
      type: "done";
      conversation_id: string | null;
      message_id: string | null;
      model: string | null;
      route: string | null;
      memory_used?: boolean | null;
      sources: SourceItem[] | null;
      web_sources: WebSource[] | null;
      images: ImageResult[] | null;
      message: string;
      created_at?: string | null;
      file_uris?: string[];
      /** Protokol v2 (Phase 10): segmen kanonik + array artifact legacy; tidak ada pada frame v1. */
      segments?: ResponseSegment[] | null;
      artifacts?: Record<string, unknown>[] | null;
      protocol_version?: number;
      /** R4a: durasi giliran dari backend (sama dengan `messages.duration_ms`); tidak ada bila provider tidak melaporkan. */
      duration_ms?: number;
      /** L5.1: token dan biaya giliran; tanpa kunci bila tidak dilaporkan (cost_usd tidak ada = model belum diberi harga). */
      input_tokens?: number;
      output_tokens?: number;
      cost_usd?: number;
    }
  | SegmentEvent
  | {
      type: "preference_saved";
      key: string;
      label: string;
      value: string;
      previous_value: string | null;
      version: number;
    }
  /** 14b.B4a: satu frame per panggilan tool; dikirim lagi (id sama) saat hasil tiba. */
  | ({ type: "tool_activity" } & ToolActivityItem)
  /** 14c-2: potongan keluaran langsung (stdout/stderr) panggilan `id` yang masih berjalan; digabung tiap 50 ms, paling besar 8 KB. */
  /** 14c-6: giliran selesai sebelum catatan steer disisipkan; klien mengirimnya sebagai pesan biasa. */
  | { type: "steer_unused"; items: Array<{ id: string; text: string }> }
  /** 31c.2: riwayat lama dipadatkan sebelum giliran (atau gagal dipadatkan); paling banyak sekali per giliran. */
  | { type: "context_compaction"; status: "compacted" | "failed"; messages: number; message: string }
  | { type: "tool_output"; id: string; stream: "stdout" | "stderr"; text: string }
  /** R4c: potongan reasoning; `final` menutup blok berpikir dengan durasi akhir. */
  | ReasoningFrame
  /** 14b.B4d: keadaan giliran. `todo_update` membawa daftar utuh; `goal_update` dan `background_update` memperbarui satu butir. */
  | { type: "todo_update"; items: unknown }
  | { type: "goal_update"; phase: string; step?: number; max_steps?: number; reason?: string }
  | { type: "background_update"; id: string; title?: string; status?: string }
  | { type: "subagent_activity"; run_id: string; profile?: string | null; status?: string | null; tokens?: number | null }
  /** Penutup giliran yang tidak selesai normal: cancelled | budget_exceeded | interrupted | failed. */
  | { type: "task_status"; status: string; message?: string }
  /** `code` (11.2za) hanya ada pada galat lanjutan jawaban kartu; lihat `answerErrorText`. */
  | { type: "error"; message: string; code?: string };

export type SseEvent = { id: number | null; frame: SseFrame };

/** Pecah buffer SSE menjadi event (frame + `id:` bila ada) dan sisa yang belum lengkap. */
export function parseSseEvents(buffer: string): { events: SseEvent[]; rest: string } {
  const events: SseEvent[] = [];
  const parts = buffer.split("\n\n");
  const rest = parts.pop() ?? "";

  for (const part of parts) {
    // Backend menambahkan baris `id: N` sebelum `data:` (Last-Event-ID); komentar (keepalive) diabaikan.
    const lines = part.split("\n").map((line) => line.replace(/\r$/, ""));
    const dataLines = lines.filter((line) => line.startsWith("data:")).map((line) => line.slice(5).replace(/^ /, ""));
    if (dataLines.length === 0) continue;
    const jsonText = dataLines.join("\n").trim();
    if (!jsonText) continue;
    const idLine = lines.find((line) => line.startsWith("id:"));
    const id = idLine ? Number.parseInt(idLine.slice(3).trim(), 10) : Number.NaN;
    try {
      events.push({ id: Number.isFinite(id) ? id : null, frame: JSON.parse(jsonText) as SseFrame });
    } catch {
      // Frame korup tidak menghentikan stream lain yang masih valid.
    }
  }

  return { events, rest };
}

/** Pecah buffer SSE menjadi frame terparsi dan sisa yang belum lengkap. */
export function parseSseChunks(buffer: string): { frames: SseFrame[]; rest: string } {
  const { events, rest } = parseSseEvents(buffer);
  return { frames: events.map((event) => event.frame), rest };
}

export type StreamChatOptions = {
  regenerateOf?: string;
  editOf?: string;
  /** Nama skill pilihan pemilik (38.1b). */
  skills?: string[];
  message: string;
  conversationId: string | null;
  incognito: boolean;
  history?: Array<{ role: "user" | "model"; text: string }>;
  userName: string;
  files?: File[] | null;
  fileUrl?: string | null;
  /** 34.9: JSON daftar URL asal bila ada lampiran Grab/Draw (diisi jalur lampiran web saja); backend menandai giliran tercemar. */
  webOrigin?: string | null;
  fileReferences?: string[] | null;
  /** Perbaikan diagram di tempat: kode Mermaid yang gagal dirender (tidak disimpan sebagai pesan user). */
  repairHint?: RepairHint | null;
  /** Phase 303 (/btw): giliran sampingan tanpa penulisan; konteks = percakapan sampai anchor + riwayat side chat. */
  sideChat?: {
    conversationId: string;
    anchorMessageId: string | null;
    history: Array<{ role: "user" | "model"; text: string }>;
    /** Server tab id (34.1): when set, the server loads history and writes messages itself. */
    serverId?: string | null;
  };
  /** Model pilihan halaman awal (14b.10a-R): hanya berlaku untuk percakapan baru; backend mengabaikan nilai yang tidak dikenal. */
  model?: string | null;
  /** 38.2m: folder kerja; dikirim hanya untuk percakapan baru. */
  workFolder?: string | null;
  signal?: AbortSignal;
  /** Dipanggil begitu backend memberi id tugas (untuk stop sungguhan). */
  onTaskId?: (taskId: string) => void;
  /** `true` saat stream putus dan sedang disambung ulang; `false` begitu frame berikutnya tiba atau penyambungan berhenti. */
  onReconnecting?: (reconnecting: boolean) => void;
};

export type RepairHint = { kind: "diagram"; failedCode: string; error?: string };

/** Frame yang menutup satu giliran; stream yang berakhir tanpa salah satunya dianggap terputus. */
const TERMINAL_FRAME_TYPES = new Set([
  "done",
  "response_done",
  "error",
  "response_error",
  "ask_user_question",
  "task_status",
  "side_chat_redirect",
]);
const MAX_RESUMES = 6;
const RESUME_BACKOFF_MS = 400;

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

async function* readSse(response: Response, onEvent: (event: SseEvent) => void): AsyncGenerator<SseFrame> {
  if (!response.body) throw new Error("The response body is empty.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finished = false;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        finished = true;
        break;
      }
      buffer += decoder.decode(value, { stream: true });
      const { events, rest } = parseSseEvents(buffer);
      buffer = rest;
      for (const event of events) {
        onEvent(event);
        yield event.frame;
      }
    }
    if (buffer.trim()) {
      const { events } = parseSseEvents(`${buffer}\n\n`);
      for (const event of events) {
        onEvent(event);
        yield event.frame;
      }
    }
  } finally {
    if (!finished) await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

/**
 * Baca satu Response SSE sampai selesai, yield frame terparsi satu per satu. Bila stream putus sebelum frame penutup dan
 * backend memberi `X-Task-Id`, sambungkan ulang ke `/api/tasks/{id}/events?after=<id terakhir>` (tugas tetap berjalan di
 * backend walau klien terputus) sehingga tidak ada frame yang hilang.
 */
async function* consumeSse(response: Response, signal?: AbortSignal, onReconnecting?: (reconnecting: boolean) => void): AsyncGenerator<SseFrame> {
  const taskId = response.headers.get("X-Task-Id");
  let lastId = 0;
  let sawTerminal = false;
  let reconnecting = false;
  const setReconnecting = (value: boolean) => {
    if (reconnecting === value) return;
    reconnecting = value;
    onReconnecting?.(value);
  };
  const track = (event: SseEvent) => {
    setReconnecting(false);
    if (event.id !== null) lastId = event.id;
    if (TERMINAL_FRAME_TYPES.has((event.frame as { type?: string }).type ?? "")) sawTerminal = true;
  };

  try {
    yield* consumeAttempts(response, taskId, signal, track, () => lastId, () => sawTerminal, () => setReconnecting(true));
  } finally {
    setReconnecting(false);
  }
}

async function* consumeAttempts(
  response: Response,
  taskId: string | null,
  signal: AbortSignal | undefined,
  track: (event: SseEvent) => void,
  lastId: () => number,
  sawTerminal: () => boolean,
  markReconnecting: () => void,
): AsyncGenerator<SseFrame> {
  let current = response;
  for (let attempt = 0; ; attempt += 1) {
    let failure: unknown = null;
    try {
      yield* readSse(current, track);
    } catch (error) {
      if (isAbort(error) || signal?.aborted) throw error;
      failure = error;
    }
    if (sawTerminal() || !taskId || signal?.aborted) {
      if (failure) throw failure;
      return;
    }
    if (attempt >= MAX_RESUMES) {
      if (failure) throw failure;
      return;
    }
    markReconnecting();
    await new Promise((resolve) => setTimeout(resolve, RESUME_BACKOFF_MS * (attempt + 1)));
    try {
      current = await fetch(`${CHAT_API_BASE}/api/tasks/${encodeURIComponent(taskId)}/events?after=${lastId()}`, {
        headers: await getAuthHeaders(),
        signal,
      });
    } catch (error) {
      if (isAbort(error) || signal?.aborted) throw error;
      continue;
    }
    if (!current.ok) {
      if (current.status === 404) return;
      continue;
    }
  }
}

/** Minta backend menghentikan tugas (stop sungguhan, bukan sekadar memutus koneksi). Galat diabaikan: tugas mungkin sudah selesai. */
export async function stopTask(taskId: string): Promise<void> {
  try {
    await fetch(`${CHAT_API_BASE}/api/tasks/${encodeURIComponent(taskId)}/stop`, { method: "POST", headers: await getAuthHeaders() });
  } catch {
    // diabaikan
  }
}

export type UploadErrorCode =
  "file_too_large" | "too_many_files" | "file_empty" | "request_too_large";

const UPLOAD_ERROR_CODES: readonly string[] = [
  "file_too_large",
  "too_many_files",
  "file_empty",
  "request_too_large",
];

/** Unggahan ditolak backend (413/400 terstruktur, lihat `upload_limits.py`). */
export class ChatUploadError extends Error {
  constructor(
    readonly code: UploadErrorCode,
    message: string,
    readonly status: number,
    readonly filename?: string,
  ) {
    super(message);
    this.name = "ChatUploadError";
  }
}

/** 409 `conversation_busy`: giliran sebelumnya di percakapan ini masih hidup (mis. di latar atau baru di-Stop). */
export class ChatBusyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ChatBusyError";
  }
}

/** Server menolak `work_folder` percakapan baru (38.2m/38.2n); percakapan tidak dibuat. */
export class ChatWorkFolderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ChatWorkFolderError";
  }
}

/** Server menolak `skills` pilihan (38.1b); pesan tidak diproses. */
export class ChatSkillError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ChatSkillError";
  }
}

/** Ubah respons gagal menjadi galat bertipe bila berupa penolakan unggahan, skill, atau percakapan sibuk; selain itu galat umum. */
async function throwForFailedResponse(res: Response): Promise<never> {
  let detail: unknown;
  try {
    detail = ((await res.json()) as { detail?: unknown }).detail;
  } catch {
    detail = undefined;
  }
  if (detail && typeof detail === "object") {
    const d = detail as { code?: unknown; message?: unknown; filename?: unknown };
    if (typeof d.code === "string" && /^(work_)?folder_/.test(d.code)) throw new ChatWorkFolderError(typeof d.message === "string" ? d.message : "That folder cannot be used.");
    if (typeof d.code === "string" && /^skills?_/.test(d.code)) throw new ChatSkillError(typeof d.message === "string" ? d.message : "That skill cannot be used.");
    if (d.code === "conversation_busy") throw new ChatBusyError(typeof d.message === "string" ? d.message : "The previous answer is still running.");
    if (d.code === "side_chat_busy") throw new ChatBusyError(typeof d.message === "string" ? d.message : "This side chat is already running a response. Wait for it to finish, or stop it, before sending another message.");
    if (typeof d.code === "string" && UPLOAD_ERROR_CODES.includes(d.code)) {
      throw new ChatUploadError(
        d.code as UploadErrorCode,
        typeof d.message === "string" ? d.message : "Unggahan ditolak.",
        res.status,
        typeof d.filename === "string" ? d.filename : undefined,
      );
    }
  }
  throw new Error(`Chat stream request failed: ${res.status}`);
}

export async function* streamChat(options: StreamChatOptions): AsyncGenerator<SseFrame> {
  if (options.regenerateOf && options.editOf) throw new Error("Conflicting branch targets");
  if (options.incognito && (options.regenerateOf || options.editOf))
    throw new Error("Incognito branch unsupported");
  const body = new FormData();
  if (options.regenerateOf) body.append("regenerate_of", options.regenerateOf);
  if (options.editOf) body.append("edit_of", options.editOf);
  body.append("message", options.message);
  for (const name of options.skills ?? []) body.append("skills", name);
  body.append("user_name", options.userName);
  if (options.conversationId) body.append("conversation_id", options.conversationId);
  if (options.model && !options.conversationId && !options.incognito) body.append("model", options.model);
  if (options.workFolder && !options.conversationId && !options.incognito && !options.sideChat) body.append("work_folder", options.workFolder);
  if (options.incognito) {
    body.append("incognito", "true");
    body.append("history", JSON.stringify(options.history ?? []));
  }
  if (options.sideChat) {
    if (options.incognito || options.regenerateOf || options.editOf)
      throw new Error("Side chat unsupported with incognito or branches");
    body.append("side_chat_of", options.sideChat.conversationId);
    if (options.sideChat.serverId) {
      // Saved tab: the server owns history and message persistence (Fase 34.1).
      body.append("side_chat_id", options.sideChat.serverId);
    } else {
      if (options.sideChat.anchorMessageId) body.append("side_anchor", options.sideChat.anchorMessageId);
      body.append("side_history", JSON.stringify(options.sideChat.history));
    }
  }
  if (options.files) {
    for (const file of options.files) body.append("files", file, file.name);
  }
  if (options.fileUrl) body.append("file_url", options.fileUrl);
  if (options.webOrigin) body.append("web_origin", options.webOrigin);
  if (options.fileReferences && options.fileReferences.length > 0) {
    body.append("file_references", JSON.stringify(options.fileReferences));
  }
  if (options.repairHint) {
    body.append(
      "repair_hint",
      JSON.stringify({
        kind: options.repairHint.kind,
        failed_code: options.repairHint.failedCode,
        error: options.repairHint.error ?? "",
      }),
    );
  }

  const res = await fetch(CHAT_STREAM_ENDPOINT, {
    method: "POST",
    // Negosiasi protokol: server lama mengabaikan header ini dan tetap mengirim frame v1.
    headers: { ...(await getAuthHeaders()), "X-Response-Protocol": "2" },
    body,
    signal: options.signal,
  });
  if (!res.ok) await throwForFailedResponse(res);
  const chatTaskId = res.headers.get("X-Task-Id");
  if (chatTaskId) options.onTaskId?.(chatTaskId);
  for await (const frame of consumeSse(res, options.signal, options.onReconnecting)) {
    yield normalizeV2Frame(frame);
  }
}

/**
 * Sambung ke tugas yang masih berjalan di backend (muat ulang halaman): putar ulang event dari `after` (bawaan 0 = seluruh log)
 * lalu ikuti sampai selesai, dengan penyambungan ulang yang sama seperti `streamChat`.
 */
export async function* streamTaskEvents(params: {
  taskId: string;
  after?: number;
  signal?: AbortSignal;
  onReconnecting?: (reconnecting: boolean) => void;
}): AsyncGenerator<SseFrame> {
  const res = await fetch(`${CHAT_API_BASE}/api/tasks/${encodeURIComponent(params.taskId)}/events?after=${params.after ?? 0}`, {
    headers: await getAuthHeaders(),
    signal: params.signal,
  });
  if (!res.ok) throw new Error(`Task events request failed: ${res.status}`);
  for await (const frame of consumeSse(res, params.signal, params.onReconnecting)) yield normalizeV2Frame(frame);
}

export type LiveChatTask = { id: string; conversation_id: string | null };

/** Run chat yang masih hidup untuk satu percakapan (terbaru dulu), atau `null`. Galat jaringan dianggap tidak ada. */
export async function findLiveChatTask(conversationId: string, signal?: AbortSignal): Promise<LiveChatTask | null> {
  try {
    const res = await fetch(`${CHAT_API_BASE}/api/tasks?conversation_id=${encodeURIComponent(conversationId)}&limit=10`, {
      headers: await getAuthHeaders(),
      signal,
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { tasks?: Array<{ id?: unknown; kind?: unknown; status?: unknown; conversation_id?: unknown }> };
    const live = (body.tasks ?? []).find((task) => task.kind === "chat" && task.status === "running" && typeof task.id === "string");
    return live ? { id: live.id as string, conversation_id: typeof live.conversation_id === "string" ? live.conversation_id : null } : null;
  } catch {
    return null;
  }
}

/** `response_done`/`response_error` (v2) dipetakan ke `done`/`error` agar penangan hilir tetap satu jalur. */
export function normalizeV2Frame(
  frame: SseFrame | { type: "response_done" | "response_error" },
): SseFrame {
  const raw = frame as Record<string, unknown>;
  if (raw.type === "response_done") return { ...raw, type: "done" } as SseFrame;
  if (raw.type === "response_error") return { ...raw, type: "error" } as SseFrame;
  return frame as SseFrame;
}

export type ActionDecisionInput = {
  id: string;
  decision: "approve" | "reject";
  payload_override?: Record<string, unknown>;
};

export async function submitActionResponse(params: {
  conversationId: string;
  messageId: string;
  decisions: ActionDecisionInput[];
}): Promise<{ results: Array<{ id: string; status: string; detail?: string }>; summary: string }> {
  const headers = await getAuthHeaders();
  const res = await fetch(ACTION_RESPONSE_ENDPOINT, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({
      conversation_id: params.conversationId,
      message_id: params.messageId,
      decisions: params.decisions,
    }),
  });
  if (!res.ok) throw new Error(`Action response failed: ${res.status}`);
  return res.json();
}

export async function quickCreateReminder(params: {
  title: string;
  detail?: string | null;
  category?: string | null;
  due_at?: string | null;
}): Promise<{ status: string; detail?: string; reminder_id?: string }> {
  const headers = await getAuthHeaders();
  const res = await fetch(QUICK_CREATE_REMINDER_ENDPOINT, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  if (!res.ok) throw new Error(`Quick create reminder failed: ${res.status}`);
  return res.json();
}

export type AskUserQuestionAnswerInput = {
  question: string;
  selected: string[];
  other_text?: string | null;
};

/** Penolakan sebelum stream: `code` dari `detail.code` backend, atau `http_<status>` bila tidak ada. */
export class AnswerRequestError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(`Ask-user-response request failed: ${status}`);
  }
}

export async function* streamAskUserResponse(params: {
  pendingId: string;
  answers: AskUserQuestionAnswerInput[];
  /** "Always allow…" (26.4): server menyimpan aturan lalu menyetujui kartu; `answers` tidak dikirim. */
  rule?: { pattern: string; scope: string };
  signal?: AbortSignal;
  onTaskId?: (taskId: string) => void;
  onReconnecting?: (reconnecting: boolean) => void;
}): AsyncGenerator<SseFrame> {
  const headers = await getAuthHeaders();
  const res = await fetch(params.rule ? `${CHAT_API_BASE}/api/approvals/${encodeURIComponent(params.pendingId)}/rule` : ASK_USER_RESPONSE_ENDPOINT, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify(params.rule ? { pattern: params.rule.pattern, scope: params.rule.scope } : { pending_id: params.pendingId, answers: params.answers }),
    signal: params.signal,
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { detail?: { code?: unknown } } | null;
    const code = body?.detail?.code;
    throw new AnswerRequestError(res.status, typeof code === "string" ? code : `http_${res.status}`);
  }
  const resumeTaskId = res.headers.get("X-Task-Id");
  if (resumeTaskId) params.onTaskId?.(resumeTaskId);
  for await (const frame of consumeSse(res, params.signal, params.onReconnecting)) yield normalizeV2Frame(frame);
}

/**
 * Argumen ask_user_question datang dari model dan TIDAK bisa dipercaya (uji live: item berbentuk opsi tanpa `question`/`options`
 * membuat UI crash). Hanya pertanyaan yang layak tampil yang diteruskan; selebihnya dibuang.
 */
export function sanitizeAskUserQuestions(raw: unknown): AskUserQuestionItem[] {
  if (!Array.isArray(raw)) return [];
  const result: AskUserQuestionItem[] = [];
  for (const item of raw) {
    if (typeof item !== "object" || item === null) continue;
    const q = item as Record<string, unknown>;
    if (typeof q.question !== "string" || q.question.trim().length === 0) continue;
    const inputType =
      q.input_type === "text" || q.input_type === "number" || q.input_type === "date"
        ? q.input_type
        : undefined;
    const options = Array.isArray(q.options)
      ? q.options.filter(
          (option): option is AskUserQuestionOption =>
            typeof option === "object" &&
            option !== null &&
            typeof (option as Record<string, unknown>).label === "string",
        )
      : [];
    if (!inputType && options.length < 2) continue;
    const text = (value: unknown, max: number) => (typeof value === "string" && value.trim() ? value.slice(0, max) : undefined);
    const detail = q.detail as Record<string, unknown> | undefined;
    const detailType = detail && ["code", "diff", "command", "path", "text"].includes(String(detail.type)) && typeof detail.text === "string" ? (detail.type as AskUserQuestionDetail["type"]) : null;
    result.push({
      ...(q.kind === "question" || q.kind === "approval" || q.kind === "plan" ? { kind: q.kind } : {}),
      ...(text(q.summary, 400) ? { summary: text(q.summary, 400) } : {}),
      ...(text(q.tool, 80) ? { tool: text(q.tool, 80) } : {}),
      ...(text(q.target, 500) ? { target: text(q.target, 500) } : {}),
      ...(text(q.reason, 300) ? { reason: text(q.reason, 300) } : {}),
      ...(q.desktop_only === true ? { desktop_only: true } : {}),
      ...(text(q.tainted_by, 200) ? { tainted_by: text(q.tainted_by, 200) } : {}),
      ...(text(q.url, 300) ? { url: text(q.url, 300) } : {}),
      ...(typeof q.expires_at === "string" ? { expires_at: q.expires_at } : {}),
      ...(typeof q.revision === "number" && Number.isInteger(q.revision) && q.revision > 0 ? { revision: q.revision } : {}),
      ...(detailType && detail ? { detail: { type: detailType, text: String(detail.text), ...(typeof detail.language === "string" ? { language: detail.language.slice(0, 20) } : {}) } } : {}),
      question: q.question.trim(),
      header: typeof q.header === "string" ? q.header.slice(0, 12) : "",
      multiSelect: q.multiSelect === true,
      rank: q.rank === true,
      input_type: inputType,
      ...(typeof q.diff === "string" && q.diff.trim() ? { diff: q.diff } : {}),
      options: inputType ? [] : options,
    });
  }
  return result;
}
