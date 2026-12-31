import type { SideCard } from "../side-chat/card";
import type { LearnedItem } from "../activity/learned";
import type { PreferenceSavedFrame } from "../account-memory";
import type { BackgroundTask, GoalState, SubagentRun, TodoItem } from "@/lib/activity/run-state";
import type { ResponseOutline } from "./outline";
import type { AttachmentIssue } from "../upload-limits";
import type { ResponseSegment } from "../chat-segments";
import type { ResponseVersion, StreamStatus } from "../stream-status";
import type { AskUserQuestionAnswerInput, AskUserQuestionItem, SourceItem, WebSource, ImageResult } from "../chat-sse";
import type { ConversationRow } from "../conversations";
import type { CardRule } from "../settings-api";
import type { ConversationTree } from "./tree";
import type { ExplainNote } from "../explain-notes";
import type { ToolActivityItem } from "../activity/model";
import type { ReasoningState } from "../activity/reasoning";

export type FileSuggestion = { label: string; action: string };
export type ChatAttachment = {
  file: File | null;
  url: string | null;
  name: string | null;
  /** Masalah yang memblokir pengiriman (mis. file terlalu besar); disorot di composer. */
  issue?: AttachmentIssue;
  /** Sedang dikompres di browser; pengiriman ditahan sampai selesai. */
  compressing?: boolean;
  /** Ukuran sebelum kompresi, agar hasil kompres dapat dijelaskan di composer. */
  originalSize?: number;
};
/** Metadata lampiran yang menempel pada pesan pengguna (untuk tile di bubble).
 * Hanya ada selama sesi: pesan yang dimuat ulang dari server tidak membawanya. */
export type MessageAttachment = {
  name: string;
  mimeType: string | null;
  previewUrl?: string;
  /** Ukuran file (byte), bila diketahui. */
  size?: number;
  /** Ukuran file sebelum kompresi, bila kompresi terjadi di composer. */
  originalSize?: number;
  /** Id baris `chat_files` (hanya ada bila file tersimpan di Storage; tile bisa dibuka). */
  fileId?: string;
};

export type EditAndResendResult =
  | { ok: true }
  | {
      ok: false;
      reason: "attachment_expired" | "scope_changed" | "delete_failed" | "send_failed";
      name?: string;
    };

export type ChatMessage = {
  id: string;
  /** Identitas React sesi tetap ketika done mengganti id lokal dengan id server. */
  renderKey?: string;
  role: "user" | "bot";
  text: string;
  error?: boolean;
  suggestions?: FileSuggestion[];
  /** Phase 302: kartu penjelas samping; dari frame `explain_notes` atau tabel `message_explain_notes` saat riwayat dibuka. */
  explainNotes?: ExplainNote[];
  note?: string;
  /** 31c.2: kalimat kompaksi otomatis untuk giliran ini (frame `context_compaction`); hanya hidup di sesi. */
  contextNote?: string;
  /** "From side chat" card (D-6); the message is not a prompt and triggers no answer. */
  sideCard?: SideCard;
  /** Stored rows only: who started the turn ("owner", "channel_untrusted", "tool"). */
  origin?: string;
  createdAt: number;
  createdAtIso?: string;
  prompt?: string;
  fileNames?: string[];
  attachments?: MessageAttachment[];
  artifacts?: Record<string, unknown>[] | null;
  /** Segmen berurutan protokol v2; kosong untuk pesan lama (diadaptasi saat render). */
  segments?: ResponseSegment[];
  protocolVersion?: number;
  sources?: SourceItem[];
  webSources?: WebSource[];
  images?: ImageResult[];
  stages?: string[];
  /** Aktivitas tool giliran ini (frame `tool_activity`, atau tersimpan di server); sumber `ActivityGroup`. */
  toolActivity?: ToolActivityItem[];
  /** Reasoning giliran ini (frame `reasoning`, atau tersimpan di server; R4c). */
  reasoning?: ReasoningState;
  /** Keadaan giliran dari stream (14b.9a); tidak dipersistenkan. Dirender oleh irisan 9c–9f. */
  todos?: TodoItem[];
  goal?: GoalState;
  /** 38.2c: skill yang dipilih pemilik untuk pesan ini (chip di gelembung). */
  skills?: string[];
  background?: BackgroundTask[];
  /** Run subagen dari delegasi giliran ini (frame `subagent_activity`, 9c); tidak dipersistenkan. */
  subagents?: SubagentRun[];
  /** `true` selama stream putus dan sedang disambung ulang (strip "Reconnecting…"). */
  reconnecting?: boolean;
  /** Percobaan ke-N saat server AI sibuk (frame `status` stage `retrying`); hilang begitu stage lain tiba. */
  retryAttempt?: number;
  /** Preferensi yang disimpan otomatis giliran ini (frame `preference_saved`), tampil sebagai baris dengan Undo (9f). */
  savedPreferences?: PreferenceSavedFrame[];
  /** Hasil belajar otomatis jawaban ini (B4f): ditarik ulang setelah giliran selesai atau dibaca saat riwayat dimuat (9f). */
  learned?: LearnedItem[];
  /** Kerangka dari stream aktif; tidak dipersistenkan. */
  responseOutline?: ResponseOutline;
  /** Model yang benar-benar dilaporkan backend untuk jawaban ini. */
  model?: string;
  /** Jalur intent yang benar-benar dilaporkan backend untuk jawaban ini. */
  route?: string;
  /** Hanya tersedia untuk jawaban langsung; riwayat lama tidak menyimpannya. */
  memoryUsed?: boolean;
  cancelled?: boolean;
  durationMs?: number;
  /** L5.1: pemakaian giliran untuk tooltip usage; `costUsd` kosong dengan token ada = model belum diberi harga. */
  inputTokens?: number;
  outputTokens?: number;
  costUsd?: number;
  streaming?: boolean;
  /** Status siklus jawaban (Phase 11). Hanya "final" yang boleh ditampilkan sebagai selesai. */
  streamStatus?: StreamStatus;
  /** Pesan error server/klien saat status "failed" (isi parsial tetap disimpan di `text`). */
  errorMessage?: string;
  /** L6.3: kode galat dari frame error stream; judul kotak galat mengikuti kode ini. */
  errorCode?: string;
  /** Nomor versi jawaban untuk pertanyaan ini (retry menambah versi; default 1). */
  versionNumber?: number;
  /** Versi sebelumnya (gagal/terputus/final) yang dipertahankan saat retry; hanya sesi ini. */
  versions?: ResponseVersion[];
  /** Jawaban deterministik dari perintah lokal (!tugas/!lomba), bukan respons AI. */
  source?: "local";
};

export type LastRequest = {
  /** Alias kompatibilitas untuk pemakai lama yang membaca ID pesan bot. */
  messageId: string;
  userMessageId: string;
  botMessageId: string;
  prompt: string;
  fileReferences: string[];
  attachments: ChatAttachment[];
  skills?: string[];
  draft?: string;
};

export type ActiveQuestion = {
  pendingId: string;
  conversationId: string;
  botMessageId: string;
  questions: AskUserQuestionItem[];
  pinned: boolean;
  /** Jawaban gagal terkirim setelah percobaan ulang otomatis: kartu kembali dengan tombol Retry. */
  sendFailed?: boolean;
  failedAnswers?: AskUserQuestionAnswerInput[];
  /** "Save rule and allow" yang gagal (26.4): panel dibuka lagi dengan pola ini. */
  failedRule?: CardRule;
  /** Sebab gagal (`answerErrorText`); kosong = tidak diketahui. */
  failedCode?: string;
  /** Safe branch binding only for questions restored from the authenticated tree endpoint. */
  treeParentId?: string;
  treeExpectedLeafId?: string;
};

export type ChatState = {
  tree: ConversationTree | null;
  treeBusy: boolean;
  treeStale: boolean;
  /** Pemulihan senyap cabang basi sudah habis percobaan; hanya saat ini banner "Muat ulang cabang" tampil. */
  treeRecoveryExhausted: boolean;
  conversationId: string | null;
  activeConversation: ConversationRow | null;
  archiveRevision: number;
  messages: ChatMessage[];
  pending: boolean;
  open: boolean;
  attachments: ChatAttachment[];
  fileReferences: string[];
  prefill: string | null;
  lastRequest: LastRequest | null;
  activeQuestion: ActiveQuestion | null;
  incognito: boolean;
  incognitoHistory: Array<{ role: "user" | "model"; text: string }>;
  conversations: ConversationRow[];
  /** Percakapan yang streamnya sedang berjalan di tab ini (sinyal lokal untuk lampu sidebar, tanpa menunggu Realtime). */
  liveConversationIds: string[];
  initialized: boolean;
  /** Daftar riwayat sudah dimuat sekali (L6.2): sebelum itu sidebar menampilkan skeleton, bukan "kosong". */
  conversationsLoaded: boolean;
  /** `true` hanya bila fetch daftar percakapan berhasil dan jumlahnya di bawah batas paginasi (daftar lengkap). */
  conversationsComplete: boolean;
  /** Percakapan yang sedang dibuka dari riwayat (L6.2): permukaan chat menampilkan skeleton sampai pesan tiba. */
  openingConversationId: string | null;
};
