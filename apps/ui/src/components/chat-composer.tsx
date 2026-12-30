import { useEffect, useId, useLayoutEffect, useRef, useState, useContext } from "react";
import { changeLevel, continueList, indentOnDetect, type ListEdit } from "@/lib/composer-list";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowUp, Mic, Plus, Square } from "lucide-react";
import { notify } from "@/lib/notify";
import { AutoModeConfirm, ChatModePicker } from "@/components/chat-mode-picker";
import { useChatMode } from "@/lib/full-access";
import { providerGroupLabel } from "@/components/provider-logo";
import { useShortcut } from "@/hooks/use-shortcut";
import {
  consumePrefillAppend,
  getChatDraftScope,
  removeChatAttachment,
  replaceChatAttachment,
  setChatDraft,
  setChatPrefill,
  useChatStore,
  useConversationRuntime,
  type ChatAttachment,
} from "@/lib/chat-store";
import { attachChatFile } from "@/components/chat-dropzone";
import {
  ComposerEditor,
  type ComposerChange,
  type ComposerEditorHandle,
} from "@/components/composer-editor";
import { SuggestionGhost, useNextPrompt } from "@/components/composer-suggestion";
import { ComposerAttachmentTile } from "@/components/chat-attachment-tile";
import { AttachMenu } from "@/components/files/attach-menu";
import { ConfirmDialog } from "@/components/confirm-dialog";
import {
  artifactDraftAction,
  subscribeArtifactDraft,
  type ArtifactDraft,
} from "@/lib/chat-foundation/artifact-draft";
import { applyCommand, availableCommands, COMPOSER_COMMANDS, composerChips, emptyArg, menuItems, menuQuery, modelItems, modelQuery, outgoingText, revealSettings, splitSettings, type ChosenSkills, type MenuItem } from "@/lib/composer-commands";
import { ComposerSlashMenu } from "@/components/composer-slash-menu";
import { localSource } from "@/lib/files/sources/local";
import { skillsApi } from "@/lib/knowledge-api";
import { parseCompactCommand } from "@/lib/compact-command";
import { getConversationModel, parseModelCommand, resolveModelArg, type SelectableModel } from "@/lib/model-command";
import { ModelPicker } from "@/components/model-picker";
import { autoWarningSeen, markAutoWarningSeen, MODE_LABEL, type WorkMode } from "@/lib/work-mode";
import { parseLearnCommand } from "@/lib/learn-command";
import { parseGoalCommand, type GoalCommand } from "@/lib/goal-command";
import { parseBgCommand } from "@/lib/bg-command";
import {
  CHAT_ATTACHMENT_ACCEPT,
  MAX_FILES_PER_MESSAGE,
  MAX_PROCESS_FILE_BYTES,
  MAX_UPLOAD_REQUEST_BYTES,
  MB,
  formatMB,
  formatSize,
  maxProcessBytes,
} from "@/lib/upload-limits";
import { ApiError, apiJson, isRemoteBrowser } from "@/lib/api";
import { UnstyledButton } from "@/components/ui/unstyled";
import { buttonVariants } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { AttachmentAnnotator } from "@/components/chat-attachment-annotator";
import { withPinNotes } from "@/lib/image-pins";
import { SplitPanesContext } from "@/lib/workspace/split-panes";

/** Teks yang datang bukan dari ketikan: setelan di dalamnya harus tampil sebagai chip sebelum dikirim (38.2b2). */
const reveal = (text: string) => revealSettings(text, COMPOSER_COMMANDS);

export const VOICE_SETTINGS_STORAGE_KEY = "works.voiceSettings";
const VOICE_SETTINGS_EVENT = "works:voice-settings-change";
export const MAX_STT_AUDIO_BYTES = 5 * 1024 * 1024;
export const MAX_STT_DURATION_SECONDS = 120;
// 27 R3b: flush WebM akhir bisa menambah <1 dtk; berhenti 1 dtk lebih awal agar tak melewati batas backend.
const STT_AUTO_STOP_SECONDS = MAX_STT_DURATION_SECONDS - 1;

export const VOICE_LANGUAGE_OPTIONS = [
  { value: "auto", label: "Auto-detect" },
  { value: "en", label: "English" },
  { value: "id", label: "Indonesian" },
  { value: "ja", label: "Japanese" },
  { value: "zh", label: "Chinese" },
  { value: "ko", label: "Korean" },
  { value: "es", label: "Spanish" },
  { value: "fr", label: "French" },
  { value: "de", label: "German" },
] as const;

const VALID_VOICE_LANGUAGES = new Set<string>(VOICE_LANGUAGE_OPTIONS.map((option) => option.value));

export type VoiceSettings = {
  language: string;
  autoSend: boolean;
};

const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
  language: "auto",
  autoSend: false,
};

/** Pengaturan Voice & Input (27.5): disimpan lokal di localStorage dan disinkronkan antar-jendela. */
export function getVoiceSettings(): VoiceSettings {
  try {
    const raw = window.localStorage.getItem(VOICE_SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_VOICE_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<VoiceSettings> | null;
    const language = typeof parsed?.language === "string" && VALID_VOICE_LANGUAGES.has(parsed.language) ? parsed.language : "auto";
    const autoSend = Boolean(parsed?.autoSend);
    return { language, autoSend };
  } catch {
    return DEFAULT_VOICE_SETTINGS;
  }
}

export function setVoiceSettings(patch: Partial<VoiceSettings>): VoiceSettings {
  const current = getVoiceSettings();
  const next: VoiceSettings = {
    language: patch.language !== undefined && VALID_VOICE_LANGUAGES.has(patch.language) ? patch.language : current.language,
    autoSend: patch.autoSend !== undefined ? Boolean(patch.autoSend) : current.autoSend,
  };
  try {
    if (next.language === DEFAULT_VOICE_SETTINGS.language && next.autoSend === DEFAULT_VOICE_SETTINGS.autoSend) {
      window.localStorage.removeItem(VOICE_SETTINGS_STORAGE_KEY);
    } else {
      window.localStorage.setItem(VOICE_SETTINGS_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // penyimpanan diblokir: tetap umumkan agar sesi aktif sinkron
  }
  window.dispatchEvent(new Event(VOICE_SETTINGS_EVENT));
  return next;
}

export function useVoiceSettings(): [VoiceSettings, (patch: Partial<VoiceSettings>) => void] {
  const [settings, setSettings] = useState<VoiceSettings>(getVoiceSettings);
  useEffect(() => {
    const sync = () => setSettings(getVoiceSettings());
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === VOICE_SETTINGS_STORAGE_KEY) sync();
    };
    window.addEventListener(VOICE_SETTINGS_EVENT, sync);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(VOICE_SETTINGS_EVENT, sync);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  return [settings, setVoiceSettings];
}

const RECORDER_MIME_CANDIDATES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/ogg;codecs=opus",
  "audio/ogg",
] as const;

function pickRecorderMimeType(): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  if (typeof MediaRecorder.isTypeSupported !== "function") return "audio/webm";
  for (const candidate of RECORDER_MIME_CANDIDATES) {
    if (MediaRecorder.isTypeSupported(candidate)) return candidate;
  }
  return null;
}

function baseAudioMime(mime: string | undefined): "audio/webm" | "audio/ogg" {
  const normalized = (mime ?? "").split(";", 1)[0]?.trim().toLowerCase();
  return normalized === "audio/ogg" ? "audio/ogg" : "audio/webm";
}

function formatRecordingTime(seconds: number): string {
  const clamped = Math.max(0, Math.min(MAX_STT_DURATION_SECONDS, Math.floor(seconds)));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

function describeMicError(error: unknown): string {
  const name = error instanceof Error ? error.name : typeof error === "object" && error && "name" in error ? String((error as { name?: unknown }).name) : "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError" || name === "SecurityError") {
    return "Microphone permission was denied. Allow microphone access in your system or app settings to record voice.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "No microphone was found. Connect a microphone and try again.";
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "The microphone is busy or unavailable. Close other apps using it and try again.";
  }
  return "Could not access the microphone. Check your audio settings and try again.";
}

export function ChatComposer({
  pending = false,
  streaming = pending,
  answerTarget,
  onQueue,
  steering = false,
  canStop = false,
  onStop,
  attachments,
  prefill,
  onSend,
  variant = "chat",
  placeholder,
  onAttachFiles,
  onRemoveAttachment,
  onReplaceAttachment,
  initialDraft,
  onDraftChange,
  onSideChat,
  onCompact,
  onModel,
  modelConversationId,
  modeConversationId,
  onLearn,
  onGoal,
  onBackground,
  onMode,
  pluginCommands,
  autoFocusKey,
  runtimeKey,
  isActivePane = true,
  suggestFor,
}: {
  pending?: boolean;
  streaming?: boolean;
  /** 16d: kartu pertanyaan/izin terbuka; teks yang diketik menjadi jawaban kartu (pertanyaan: jawaban bebas, izin: tolak + arahan). */
  answerTarget?: { onAnswer: (text: string) => void | Promise<void>; placeholder: string; sendsMessage?: boolean } | null;
  /** Dipasang halaman chat: pesan yang diketik saat agent bekerja diantre (AS-32). */
  onQueue?: (text: string) => void;
  /** 14c-6: giliran berjalan dan Kirim = steer (catatan untuk giliran ini); tombol kirim tetap aktif di samping Stop. */
  steering?: boolean;
  canStop?: boolean;
  onStop?: () => void;
  attachments: ChatAttachment[];
  prefill: string | null;
  /** `skills`: skill yang dipilih sebagai chip (38.2b1); `draft` mengembalikan kolom bila server menolaknya. */
  onSend: (text: string, skills?: ChosenSkills) => Promise<boolean>;
  /** `side`: composer jendela Side Chat (R6); tanpa menu slash, lampiran lewat `onAttachFiles`/`onRemoveAttachment`. */
  variant?: "chat" | "landing" | "side";
  placeholder?: string;
  /** Lampiran milik pemanggil (side chat); tanpa prop ini file masuk ke store chat. */
  onAttachFiles?: (files: File[]) => void;
  onRemoveAttachment?: (index: number) => void;
  /** Ganti lampiran ke-`index` dengan gambar beranotasi pin (34.9e); tanpa ini composer utama memakai chat-store. */
  onReplaceAttachment?: (index: number, file: File) => void;
  /** Draft awal dan pemberitahuan perubahan, agar pemanggil dapat menyimpan draft per tab. */
  initialDraft?: string;
  onDraftChange?: (value: string) => void;
  /** Phase 308: perintah slash `/btw` (membuka Side Chat); tanpa prop ini perintahnya tidak muncul. */
  onSideChat?: () => void;
  /** 15.3-c: perintah `/compact [fokus]`; tanpa prop ini entri menu tidak muncul dan teksnya dikirim apa adanya. */
  onCompact?: (focus?: string, applied?: string) => Promise<void | boolean>;
  /** 15.3-d: perintah `/model [nama]`; tanpa prop ini entri menu tidak muncul dan teksnya dikirim apa adanya. */
  onModel?: (arg?: string, applied?: string) => Promise<void | boolean>;
  /** 14b.10a-2: id percakapan untuk pemilih model di bilah composer; `undefined` = pemilih tidak ditampilkan (incognito), `null` = belum ada percakapan (dinonaktifkan). */
  modelConversationId?: string | null;
  /** 14b.10a-R: id percakapan untuk pemilih mode Manual/Plan/Auto di baris kontrol; `undefined` = disembunyikan (incognito), `null` = percakapan baru. */
  modeConversationId?: string | null;
  /** 15.4-d: perintah `/learn <folder|URL>`; tanpa prop ini entri menu tidak muncul dan teksnya dikirim apa adanya. */
  onLearn?: (source?: string, applied?: string) => Promise<void | boolean>;
  /** 15.5-b: perintah `/goal [tujuan|clear]`; tanpa prop ini entri menu tidak muncul dan teksnya dikirim apa adanya. */
  onGoal?: (command: GoalCommand, skills?: string[], applied?: string) => Promise<void | boolean>;
  /** 15.5-f: perintah `/bg <tugas>` (sesi latar); tanpa prop ini entri menu tidak muncul dan teksnya dikirim apa adanya. */
  onBackground?: (instruction?: string, skills?: string[], applied?: string) => Promise<void | boolean>;
  /** 18.6: perintah `/plan`, `/manual`, `/auto` (mode pengerjaan); tanpa prop ini entri menu tidak muncul dan teksnya dikirim apa adanya. */
  onMode?: (mode: WorkMode) => Promise<void | boolean>;
  /** 15.8-f: slash command dari plugin terpasang; muncul di menu `/` dan diperluas jadi prompt saat dikirim. */
  pluginCommands?: Array<{ command: string; description: string }>;
  /** Kunci fokus otomatis lembut saat tab landing baru aktif; tetap lipat saat idle (KD-2). */
  autoFocusKey?: string | null;
  /** Kunci runtime per pane/percakapan (34.17e); tanpa ini jatuh ke runtime aktif global. */
  runtimeKey?: string | null;
  /** Hanya pane aktif yang merespons pintasan global Escape dan auto-focus saat mount. */
  isActivePane?: boolean;
  /** 38.2r: id percakapan yang boleh diberi saran pesan berikutnya; `null`/tanpa = tidak pernah. */
  suggestFor?: string | null;
}) {
  const uniqueId = useId();
  const slashMenuId = `slash-commands-${uniqueId}`;
  const suggestionId = `next-prompt-${uniqueId}`;
  const attachmentHelpId = `attachment-help-${uniqueId}`;
  const runtime = useConversationRuntime(runtimeKey ?? null);
  const [input, setInput] = useState(initialDraft !== undefined ? reveal(initialDraft) : runtimeKey ? runtime.draft : "");
  const [annotating, setAnnotating] = useState<number | null>(null);
  const [voiceState, setVoiceState] = useState<"idle" | "recording" | "transcribing">("idle");
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [focused, setFocused] = useState(false);
  const [justSent, setJustSent] = useState(false);
  const [keyboardInset, setKeyboardInset] = useState(0);
  const silentFocusRef = useRef(false);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport || variant !== "chat") return;
    const measure = () =>
      setKeyboardInset(
        window.innerWidth < 768
          ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)
          : 0,
      );
    measure();
    viewport.addEventListener("resize", measure);
    viewport.addEventListener("scroll", measure);
    window.addEventListener("resize", measure);
    return () => {
      viewport.removeEventListener("resize", measure);
      viewport.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, [variant]);
  /** Posisi `/kata` yang sedang diketik; `null` = menu tertutup. */
  const [slash, setSlash] = useState<{ start: number; caret: number } | null>(null);
  const [activeSlash, setActiveSlash] = useState(0);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<ComposerEditorHandle>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const startingRef = useRef(false);
  const recordingTimerRef = useRef<number | null>(null);
  const sttAbortRef = useRef<AbortController | null>(null);
  const unmountedRef = useRef(false);
  useChatStore(); // Rerender saat lingkup store berubah.
  const draftScope = getChatDraftScope(runtimeKey);
  const inputRef = useRef(input);
  inputRef.current = input;
  const lastRuntimeKeyRef = useRef(runtimeKey);
  // Sinkronkan draft bila berganti tab/percakapan di pane ini, atau bila cermin O-B mengubah draft runtime yang sama.
  useEffect(() => {
    if (!runtimeKey) return;
    if (lastRuntimeKeyRef.current !== runtimeKey) {
      lastRuntimeKeyRef.current = runtimeKey;
      inputRef.current = runtime.draft;
      setInput(runtime.draft);
      return;
    }
    if (runtime.draft !== inputRef.current) {
      inputRef.current = runtime.draft;
      setInput(runtime.draft);
    }
  }, [runtimeKey, runtime.draft]);
  const updateInput = (next: string) => {
    inputRef.current = next;
    setInput(next);
    if (runtimeKey) setChatDraft(next, runtimeKey);
  };
  const draftNotifyRef = useRef(onDraftChange);
  draftNotifyRef.current = onDraftChange;
  useEffect(() => draftNotifyRef.current?.(input), [input]);
  const [suggestion, setSuggestion] = useState<ArtifactDraft | null>(null);
  const [artifactHint, setArtifactHint] = useState(false);
  const insertedArtifactDraft = useRef<ArtifactDraft | null>(null);
  const applyArtifactDraft = (draft: ArtifactDraft) => {
    if (draft.scope !== getChatDraftScope(runtimeKey)) return;
    const text = reveal(draft.text);
    insertedArtifactDraft.current = { ...draft, text };
    updateInput(text);
    setSlash(null);
    setArtifactHint(true);
    window.setTimeout(() => editorRef.current?.focus(), 0);
  };
  useEffect(
    () =>
      subscribeArtifactDraft((draft) => {
        if (variant === "side") return; // draft artifact milik main chat
        if (draft.scope !== getChatDraftScope(runtimeKey)) return;
        if (artifactDraftAction(inputRef.current) === "confirm") setSuggestion(draft);
        else applyArtifactDraft(draft);
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runtimeKey ditautkan ke scope
    [variant, runtimeKey],
  );
  useEffect(() => {
    const inserted = insertedArtifactDraft.current;
    if (inserted && inserted.scope !== draftScope && inputRef.current === inserted.text) {
      updateInput("");
    }
    insertedArtifactDraft.current = null;
    setSuggestion(null);
    setArtifactHint(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hanya saat scope berubah
  }, [draftScope]);
  useEffect(() => {
    if (!prefill) return;
    const append = consumePrefillAppend(runtimeKey);
    const current = inputRef.current;
    const next = reveal(append && current.trim() ? `${current.replace(/\s+$/, "")}\n\n${prefill}` : prefill);
    const unchanged = next === current;
    pendingCaretRef.current = next.length;
    updateInput(next);
    setChatPrefill(null, { runtimeKey });
    if (isActivePane && !window.matchMedia("(pointer: coarse)").matches) {
      silentFocusRef.current = false;
      setFocused(true);
      setJustSent(false);
      editorRef.current?.focus();
      if (unchanged) {
        pendingCaretRef.current = null;
        editorRef.current?.setCaret(next.length);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hanya saat prefill masuk
  }, [prefill, runtimeKey]);
  const pendingCaretRef = useRef<number | null>(null);
  useLayoutEffect(() => {
    const caret = pendingCaretRef.current;
    if (caret === null) return;
    pendingCaretRef.current = null;
    editorRef.current?.setCaret(caret);
  }, [input]);
  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      if (recordingTimerRef.current !== null) {
        window.clearInterval(recordingTimerRef.current);
        recordingTimerRef.current = null;
      }
      sttAbortRef.current?.abort();
      sttAbortRef.current = null;
      const recorder = mediaRecorderRef.current;
      mediaRecorderRef.current = null;
      if (recorder && recorder.state !== "inactive") {
        try {
          recorder.stop();
        } catch {
          // recorder sudah berhenti
        }
      }
      mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    };
  }, []);
  const lastAutoFocusKeyRef = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    // Fokus awal ke area tulis (halaman awal, dan composer yang dipasang ulang saat percakapan baru berpindah dari
    // halaman awal ke chat, atau pindah ke tab landing kosong). Fokus programatik ini tetap membiarkan composer lipat saat idle (25d.2, KD-2).
    const isMount = lastAutoFocusKeyRef.current === undefined;
    const keyChanged =
      autoFocusKey !== undefined &&
      autoFocusKey !== null &&
      autoFocusKey !== lastAutoFocusKeyRef.current;
    if (autoFocusKey !== undefined) lastAutoFocusKeyRef.current = autoFocusKey;
    if (!isActivePane) return;
    if (!isMount && !keyChanged) return;
    if (window.matchMedia("(pointer: coarse)").matches) return;

    let rafId = 0;
    const openOverlaySelector =
      '[role="dialog"]:not([data-state="closed"]), [data-new-tab-menu]:not([data-state="closed"])';
    const trySilentFocus = (): boolean => {
      if (unmountedRef.current) return true;
      if (document.querySelector(openOverlaySelector)) return false;
      if (wrapperRef.current?.closest(".hidden")) return true;
      const active = document.activeElement;
      if (active?.hasAttribute("data-restored-focus")) return true;
      if (
        active &&
        active !== document.body &&
        !active.closest('[data-new-tab-menu], [data-state="closed"]') &&
        active.matches("input, textarea, select, [contenteditable='true'], [role='textbox']")
      ) {
        return true;
      }
      silentFocusRef.current = true;
      editorRef.current?.focus();
      return true;
    };

    if (!trySilentFocus() && document.querySelector(openOverlaySelector)) {
      rafId = window.requestAnimationFrame(() => {
        trySilentFocus();
      });
    }
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [autoFocusKey, isActivePane]);
  const navigate = useNavigate();
  const hasMenu = variant !== "side";
  // Saat menjawab kartu, teks terkirim apa adanya: tidak ada perintah, tidak ada chip.
  const skillList = useQuery({ queryKey: ["skills"], queryFn: skillsApi.list, enabled: hasMenu && !answerTarget && input.includes("/") }).data;
  const commands = availableCommands(
    {
      btw: onSideChat, compact: onCompact, model: onModel, learn: onLearn, goal: onGoal, bg: onBackground, plan: onMode, manual: onMode, auto: onMode,
      // Item Works membuka fiturnya; "New document" belum punya fitur tujuan sehingga tidak ditampilkan.
      "add-files": hasMenu, usage: hasMenu, "schedule-task": hasMenu,
    },
    { plugins: pluginCommands, skills: hasMenu ? skillList?.filter((skill) => skill.enabled && !skill.tampered) : [], remote: isRemoteBrowser() },
  );
  // Daftar `/model` memakai kueri yang sama dengan pemilih model.
  const wantsModels = hasMenu && !answerTarget && !!onModel && /(?<!\S)\/model /i.test(input);
  const conversationModels = useQuery({ queryKey: ["conversation-model", modelConversationId], queryFn: () => getConversationModel(modelConversationId!), enabled: wantsModels && !!modelConversationId, staleTime: 30_000, retry: false }).data?.available;
  const newChatModels = useQuery({ queryKey: ["selectable-models"], queryFn: () => apiJson<{ selectable?: SelectableModel[] }>("/api/models"), enabled: wantsModels && modelConversationId === null, staleTime: 30_000, retry: false }).data?.selectable;
  const models = modelConversationId ? conversationModels : modelConversationId === null ? newChatModels : undefined;
  const chips = answerTarget
    ? []
    : composerChips(input, commands).map((chip) => {
        const choice = chip.arg ? resolveModelArg(chip.arg, models ?? []) : null;
        const providerId = choice?.kind === "model" ? models?.find((model) => model.id === choice.id)?.provider_id : undefined;
        return providerId ? { ...chip, providerId } : chip;
      });
  const modelAt = slash && !answerTarget && onModel && models ? modelQuery(input, slash.caret, commands) : null;
  const query = slash && !answerTarget ? (modelAt ?? menuQuery(input, slash.caret)) : null;
  const menuOpen = query !== null && query.start === slash!.start;
  const items = !menuOpen
    ? []
    : modelAt
      ? modelItems((models ?? []).map((model) => ({ id: model.id, provider: providerGroupLabel(model.provider_id), providerId: model.provider_id })), input, modelAt, commands)
      : menuItems(commands, input, query);
  const activeIndex = items[activeSlash] && !items[activeSlash].disabled ? activeSlash : items.findIndex((item) => !item.disabled);
  // Model yang namanya masih diketik untuk menyaring daftar belum menjadi chip.
  const shownChips = modelAt && menuOpen ? chips.filter((chip) => chip.start !== modelAt.start) : chips;
  const argJob = answerTarget ? null : emptyArg(input, commands);
  // `/auto` lewat pesan memakai peringatan pertama kali yang sama dengan pemilih mode.
  const [autoAsk, setAutoAsk] = useState<((ok: boolean) => void) | null>(null);
  const askingRef = useRef(false);
  const confirmAuto = async () => {
    if (askingRef.current) return false;
    askingRef.current = true;
    try {
      return (await autoWarningSeen()) || (await new Promise<boolean>((resolve) => setAutoAsk(() => resolve)));
    } finally {
      askingRef.current = false;
    }
  };
  const answerAuto = (ok: boolean) => {
    autoAsk?.(ok);
    setAutoAsk(null);
  };
  const botLocked = !!useChatMode(modeConversationId ?? null, { enabled: hasMenu && !!modeConversationId }).row?.bot_id;
  useShortcut("escape", () => onStop?.(), {
    enabled: isActivePane && canStop && !menuOpen,
    allowInInput: true,
    description: "Stop answer",
  });
  const fileBlocked = attachments.some((attachment) => attachment.issue);
  const totalBytes = attachments.reduce((sum, attachment) => sum + (attachment.file?.size ?? 0), 0);
  const overTotal = totalBytes > MAX_UPLOAD_REQUEST_BYTES;
  const blocked = fileBlocked || overTotal;
  const blockedLimits = attachments.filter((attachment) => attachment.issue && attachment.file).map((attachment) => maxProcessBytes(attachment.file as File));
  const blockedMaxMB = (blockedLimits.length > 0 ? Math.min(...blockedLimits) : MAX_PROCESS_FILE_BYTES) / MB;
  const compressing = attachments.some((attachment) => attachment.compressing);
  const selectItem = ({ command, disabled }: MenuItem) => {
    if (disabled || !slash) return;
    const next = applyCommand(input, commands, slash.start, slash.caret, command);
    // `/model` dari daftar perintah membuka daftar model di menu yang sama.
    setSlash(command.id === "model" ? { start: next.caret - "/model ".length, caret: next.caret } : null);
    setActiveSlash(0);
    pendingCaretRef.current = next.caret;
    updateInput(next.value);
    editorRef.current?.focus();
    // Perintah nyata dan item Works (bukan teks sisipan) dijalankan langsung.
    if (command.id === "btw") onSideChat?.();
    if (command.id === "add-files") void localSource.pick({ accept: CHAT_ATTACHMENT_ACCEPT, multiple: true }).then((files) => files.length && addFiles(files));
    if (command.id === "usage") void navigate({ to: "/settings", search: { section: "usage" } });
    if (command.id === "schedule-task") void navigate({ to: "/tasks/$kind/$id", params: { kind: "job", id: "new" } });
  };
  const submit = async (overrideText?: string) => {
    const sent = await submitMessage(overrideText);
    if (sent) setJustSent(true);
    // Fokus tetap di area tulis setelah kirim (kecuali ponsel: keyboard layar tidak dipaksa terbuka).
    if (!window.matchMedia("(pointer: coarse)").matches) {
      silentFocusRef.current = true;
      editorRef.current?.focus();
    }
  };
  const submitMessage = async (overrideText?: string): Promise<boolean> => {
    const draft = overrideText ?? inputRef.current;
    // 38.2b2: urutan kirim = mode, model, lalu tugas utama atau pesan (§3).
    const plan: ReturnType<typeof splitSettings> = answerTarget ? { rest: draft } : splitSettings(draft, commands);
    const sent = outgoingText(plan.rest, answerTarget ? [] : composerChips(plan.rest, commands));
    const value = sent.text;
    const skills = sent.skills.length ? sent.skills : null;
    if (answerTarget && value) {
      // Teks yang akan terkirim sebagai pesan membawa lampirannya: tunggu sampai lampiran siap.
      if (answerTarget.sendsMessage && (blocked || compressing)) return false;
      updateInput("");
      setSlash(null);
      await answerTarget.onAnswer(answerTarget.sendsMessage ? withPinNotes(value, attachments.map((attachment) => attachment.file)) : value);
      return true;
    }
    const mode = onMode ? (plan.mode as WorkMode | undefined) : undefined;
    const modelArg = onModel ? plan.model : undefined;
    const settings = !!(mode || modelArg);
    if ((!value && !settings && !attachments.length) || blocked || compressing) return false;
    if (streaming) {
      // Antrean dan catatan giliran hanya menerima teks: setelan dan skill tidak boleh hilang diam-diam.
      if (settings) {
        notify.error("Mode and model changes can't be added to a queued message. Send it when this answer is done.");
        return false;
      }
      // `/compact` saat sibuk: penangan memberi petunjuk di dock (L6.5); teks tetap di kolom tulis.
      const busyCompact = onCompact ? parseCompactCommand(value) : null;
      if (busyCompact && onCompact) {
        await onCompact(busyCompact.focus);
        return false;
      }
      if (skills && onQueue) {
        notify.error("Skills can't be added to a queued message. Send it when this answer is done.");
        return false;
      }
      // Agent masih bekerja (AS-32): teks biasa diantre dan terkirim setelah giliran selesai; perintah dan lampiran menunggu.
      if (onQueue && value && !value.startsWith("/") && !attachments.length) {
        onQueue(value);
        updateInput("");
        setSlash(null);
        return true;
      }
      return false;
    }
    if (plan.blocked) {
      notify.error(plan.blocked);
      return false;
    }
    if (!answerTarget && emptyArg(draft, commands)?.requiresArg) return false;
    // Aturan izin sama dengan pemilih mode: chat Bot terkunci, Auto pertama kali minta konfirmasi.
    if (mode && botLocked) {
      notify.error("Set on the Bot. Change it in Settings > Teams & bots.");
      return false;
    }
    if (mode === "auto" && !(await confirmAuto())) return false;
    updateInput("");
    insertedArtifactDraft.current = null;
    setArtifactHint(false);
    setSlash(null);
    const applied: string[] = [];
    // Satu langkah gagal: langkah berikutnya tidak jalan dan isi kolom kembali.
    // Yang sudah diterapkan diserahkan ke penangan supaya disebut di toast sebabnya (satu toast).
    const fail = () => {
      updateInput(draft);
      return false;
    };
    const sofar = (): [string] | [] => (applied.length ? [applied.join(", ")] : []);
    if (mode && onMode) {
      if ((await onMode(mode)) === false) return fail();
      applied.push(`${MODE_LABEL[mode]} mode`);
    }
    if (modelArg && onModel) {
      if ((await onModel(modelArg, ...sofar())) === false) return fail();
      applied.push(`model ${modelArg}`);
    }
    if (settings && !value) return true;
    const compact = onCompact ? parseCompactCommand(value) : null;
    if (compact && onCompact) return (await onCompact(compact.focus, ...sofar())) === false ? fail() : true;
    // Hanya `/model` tanpa nama yang masih sampai di sini.
    const model = onModel ? parseModelCommand(value) : null;
    if (model && onModel) {
      await onModel(model.arg);
      return true;
    }
    const bgCommand = onBackground ? parseBgCommand(value) : null;
    if (bgCommand && onBackground) {
      const started = applied.length ? await onBackground(bgCommand.instruction, skills ?? undefined, ...sofar()) : skills ? await onBackground(bgCommand.instruction, skills) : await onBackground(bgCommand.instruction);
      return started === false ? fail() : true;
    }
    const goalCommand = onGoal ? parseGoalCommand(value) : null;
    if (goalCommand && onGoal) {
      const saved = applied.length ? await onGoal(goalCommand, skills ?? undefined, ...sofar()) : skills ? await onGoal(goalCommand, skills) : await onGoal(goalCommand);
      return saved === false ? fail() : true;
    }
    const learnCommand = onLearn ? parseLearnCommand(value) : null;
    if (learnCommand && onLearn) return (await onLearn(learnCommand.source, ...sofar())) === false ? fail() : true;
    const message = withPinNotes(value, attachments.map((attachment) => attachment.file));
    if (skills || applied.length) await onSend(message, { names: skills ?? [], draft, ...(applied.length && { applied: applied.join(", ") }) });
    else await onSend(message);
    return true;
  };
  const handleChange = ({ value, caret, typedSpace, pasted }: ComposerChange) => {
    const detected = typedSpace ? indentOnDetect(value, caret) : null;
    if (detected) pendingCaretRef.current = detected.caret;
    const typed = detected?.value ?? value;
    const next = pasted ? reveal(typed) : typed;
    // `reveal` hanya menambah spasi di ujung, jadi caret ikut ke ujung.
    if (next !== typed) pendingCaretRef.current = caret = next.length;
    updateInput(next);
    if (next.length > 0) {
      setFocused(true);
      setJustSent(false);
    }
    const at = hasMenu ? (menuQuery(next, detected?.caret ?? caret) ?? modelQuery(next, detected?.caret ?? caret, commands)) : null;
    setSlash(at ? { start: at.start, caret: detected?.caret ?? caret } : null);
    setActiveSlash(0);
  };
  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (menuOpen && !event.nativeEvent.isComposing) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const step = event.key === "ArrowDown" ? 1 : items.length - 1;
        for (let offset = 1; offset <= items.length; offset += 1) {
          const index = (Math.max(activeIndex, 0) + step * offset) % items.length;
          if (!items[index]!.disabled) {
            setActiveSlash(index);
            break;
          }
        }
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        setSlash(null);
        return;
      }
      // Tanpa hasil, Enter dan Tab bekerja seperti biasa; bila semua baris redup, tidak terjadi apa-apa.
      if ((event.key === "Enter" || event.key === "Tab") && !event.shiftKey && items.length > 0) {
        event.preventDefault();
        if (activeIndex < 0) return;
        const item = items[activeIndex]!;
        // `/model nama` yang diketik sendirian tetap langsung diterapkan saat Enter, seperti dulu.
        if (modelAt?.query && event.key === "Enter" && input.trim().toLowerCase() === `/model ${modelAt.query}`) {
          setSlash(null);
          void submit(item.command.insertText!);
        } else selectItem(item);
        return;
      }
    }
    // Caret berpindah tanpa mengetik: kata pencarian tidak lagi berlaku.
    if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) setSlash(null);
    if (!event.nativeEvent.isComposing && event.keyCode !== 229) {
      if (ghostText) {
        if ((event.key === "Tab" || event.key === "ArrowRight") && !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey) {
          event.preventDefault();
          acceptSuggestion();
          return;
        }
        if (event.key === "Escape") {
          event.preventDefault();
          nextPrompt.dismiss();
          return;
        }
      }
      const selection = editorRef.current?.getSelection();
      const selectionStart = selection?.start ?? input.length;
      const selectionEnd = selection?.end ?? input.length;
      let edit: ListEdit | null = null;
      if (selectionStart === selectionEnd) {
        if (event.key === "Enter" && event.shiftKey) edit = continueList(input, selectionStart);
        else if (event.key === "Tab" && !event.ctrlKey && !event.altKey && !event.metaKey)
          edit = changeLevel(input, selectionStart, event.shiftKey ? -1 : 1);
      }
      if (edit) {
        event.preventDefault();
        pendingCaretRef.current = edit.caret;
        updateInput(edit.value);
        return;
      }
    }
    if (
      event.key !== "Enter" ||
      event.nativeEvent.isComposing ||
      event.keyCode === 229 ||
      event.shiftKey ||
      (typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches)
    )
      return;
    event.preventDefault();
    void submit();
  };
  const addFiles = (files: File[]) => (onAttachFiles ? onAttachFiles(files) : files.forEach((file) => attachChatFile(file, runtimeKey)));
  const handlePaste = (event: React.ClipboardEvent<HTMLDivElement>) => {
    setFocused(true);
    setJustSent(false);
    const items = event.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items))
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          event.preventDefault();
          addFiles([file]);
        }
        return;
      }
  };
  const recorderMime = typeof window !== "undefined" ? pickRecorderMimeType() : null;
  const voiceSupported =
    typeof window !== "undefined" &&
    typeof navigator !== "undefined" &&
    typeof navigator.mediaDevices?.getUserMedia === "function" &&
    recorderMime !== null;
  // 14b.10a-R & 27.5: mikrofon memakai MediaRecorder + POST /api/stt; disembunyikan bila tidak tersedia.
  // 27 R3a: /api/stt tidak ada di ALLOWED remote (403), jadi Mic disembunyikan di web-remote.
  const showMic = voiceSupported && !isRemoteBrowser();
  const cleanupRecording = () => {
    if (recordingTimerRef.current !== null) {
      window.clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    mediaRecorderRef.current = null;
    mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
    mediaStreamRef.current = null;
  };
  const dictate = async () => {
    if (voiceState === "transcribing") return;
    if (voiceState === "recording") {
      const active = mediaRecorderRef.current;
      if (active && active.state !== "inactive") active.stop();
      return;
    }
    if (!voiceSupported || !recorderMime) {
      notify.error("This browser does not support voice recording.");
      return;
    }
    if (startingRef.current) return; // 27 R4: klik ganda saat menunggu izin mikrofon
    startingRef.current = true;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (error) {
      notify.error(describeMicError(error));
      return;
    } finally {
      startingRef.current = false;
    }
    if (unmountedRef.current) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    mediaStreamRef.current = stream;
    const chunks: Blob[] = [];
    let recordedBytes = 0;
    let abortedReason: "too_large" | "recorder_error" | null = null;
    let reachedMaxDuration = false;
    const startedAt = Date.now();
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, { mimeType: recorderMime });
    } catch {
      try {
        recorder = new MediaRecorder(stream);
      } catch {
        cleanupRecording();
        notify.error("Could not start audio recording.");
        return;
      }
    }
    mediaRecorderRef.current = recorder;
    setRecordingSeconds(0);
    setVoiceState("recording");
    recordingTimerRef.current = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAt) / 1000);
      setRecordingSeconds(Math.min(elapsed, MAX_STT_DURATION_SECONDS));
      if (elapsed >= STT_AUTO_STOP_SECONDS && recorder.state !== "inactive") {
        reachedMaxDuration = true;
        recorder.stop();
      }
    }, 500);
    recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data && event.data.size > 0) {
        recordedBytes += event.data.size;
        if (recordedBytes > MAX_STT_AUDIO_BYTES) {
          abortedReason = "too_large";
          chunks.length = 0;
          if (recorder.state !== "inactive") recorder.stop();
          return;
        }
        chunks.push(event.data);
      }
    };
    recorder.onerror = () => {
      abortedReason = "recorder_error";
      chunks.length = 0;
      if (recorder.state !== "inactive") {
        try {
          recorder.stop();
        } catch {
          // diabaikan
        }
      }
    };
    recorder.onstop = async () => {
      cleanupRecording();
      const elapsedSeconds = reachedMaxDuration
        ? STT_AUTO_STOP_SECONDS
        : Math.max(0, (Date.now() - startedAt) / 1000);
      if (unmountedRef.current) {
        chunks.length = 0;
        return;
      }
      if (abortedReason === "too_large") {
        chunks.length = 0;
        setVoiceState("idle");
        notify.error("Audio is too large (maximum 5 MB). Try a shorter recording.");
        return;
      }
      if (abortedReason === "recorder_error") {
        chunks.length = 0;
        setVoiceState("idle");
        notify.error("Voice recording failed. Check your microphone and try again.");
        return;
      }
      const audioMime = baseAudioMime(recorder.mimeType || recorderMime);
      const blob = new Blob(chunks, { type: audioMime });
      // Audio hanya di memori sesaat sebelum dikirim; referensi potongan langsung dikosongkan.
      chunks.length = 0;
      if (blob.size === 0) {
        setVoiceState("idle");
        notify.error("Audio recording is empty. Speak into the microphone and try again.");
        return;
      }
      if (blob.size > MAX_STT_AUDIO_BYTES) {
        setVoiceState("idle");
        notify.error("Audio is too large (maximum 5 MB). Try a shorter recording.");
        return;
      }
      if (elapsedSeconds > MAX_STT_DURATION_SECONDS) {
        setVoiceState("idle");
        notify.error("Audio recording is too long (maximum 120 seconds).");
        return;
      }
      setVoiceState("transcribing");
      const settings = getVoiceSettings();
      const form = new FormData();
      form.append("audio", blob, audioMime === "audio/ogg" ? "voice.ogg" : "voice.webm");
      if (settings.language !== "auto") form.append("language", settings.language);
      form.append("duration_seconds", elapsedSeconds.toFixed(2));
      const controller = new AbortController();
      sttAbortRef.current = controller;
      try {
        const response = await apiJson<{ text: string; language: string; model: string }>("/api/stt", {
          method: "POST",
          body: form,
          signal: controller.signal,
        });
        if (unmountedRef.current) return;
        const transcript = (response.text ?? "").trim();
        if (!transcript) {
          notify.error("No speech was detected. Try speaking closer to the microphone.");
          return;
        }
        const existing = inputRef.current;
        const nextText = reveal(existing.trim() ? `${existing.replace(/\s+$/, "")} ${transcript}` : transcript);
        // Setelan tidak pernah diterapkan tanpa dilihat: transkrip berawalan /auto atau /model menunggu Send.
        const heard = splitSettings(nextText, commands);
        if (settings.autoSend && !heard.mode && !heard.model) {
          const sent = await submitMessage(nextText);
          if (sent) {
            setJustSent(true);
            return;
          }
        }
        updateInput(nextText);
        setFocused(true);
        setJustSent(false);
        window.setTimeout(() => editorRef.current?.focus(), 0);
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        if (unmountedRef.current) return;
        notify.error(error instanceof ApiError ? error.message : "Voice transcription failed. Try again.");
      } finally {
        if (sttAbortRef.current === controller) sttAbortRef.current = null;
        if (!unmountedRef.current) setVoiceState("idle");
      }
    };
    try {
      recorder.start(1000);
    } catch {
      cleanupRecording();
      setVoiceState("idle");
      notify.error("Could not start audio recording.");
    }
  };
  const canSubmit =
    (input.trim().length > 0 || attachments.length > 0) &&
    !argJob?.requiresArg &&
    (!streaming || steering) &&
    !blocked &&
    !compressing;
  const hasContent =
    input.length > 0 ||
    attachments.length > 0 ||
    voiceState !== "idle" ||
    menuOpen ||
    artifactHint ||
    Boolean(suggestion && suggestion.scope === draftScope);
  // 38.2m: composer New chat (dan layar pertama Bot) selalu terbuka.
  const collapsed = variant !== "landing" && !hasContent && (!focused || justSent);
  // 38.2r: saran pesan berikutnya, hanya untuk kolom kosong tanpa chip/lampiran saat agen tidak bekerja.
  const nextPrompt = useNextPrompt(suggestFor ?? null, runtime);
  const ghostText = !hasContent && !streaming && !answerTarget ? nextPrompt.text : null;
  // 34.17f + 38.2i: ringkas hanya di percakapan dengan dua panel atau lebih; di situ pun lebar saat fokus/berisi, kecuali giliran berjalan.
  const split = useContext(SplitPanesContext);
  const compact = split && variant !== "landing" && (streaming || (!focused && input.length === 0 && attachments.length === 0));
  const placeholderText =
    placeholder ??
    (answerTarget
      ? answerTarget.placeholder
      : streaming && onQueue
        ? steering
          ? "Add a note to the current task…"
          : "Queue a message for after this turn"
        : "Reply to Works…");
  const expandAndFocus = () => {
    silentFocusRef.current = false;
    setFocused(true);
    setJustSent(false);
    editorRef.current?.focus();
  };
  // Menerima saran hanya mengisi kolom; tidak pernah mengirim.
  const acceptSuggestion = () => {
    if (!ghostText) return;
    expandAndFocus();
    const next = reveal(ghostText);
    pendingCaretRef.current = next.length;
    updateInput(next);
  };
  const handleShellMouseDown = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!collapsed) return;
    if ((event.target as HTMLElement | null)?.closest('button, a, [role="button"]')) return;
    event.preventDefault();
    expandAndFocus();
  };
  const handleShellFocus = () => {
    if (silentFocusRef.current) {
      silentFocusRef.current = false;
      return;
    }
    setFocused(true);
    setJustSent(false);
  };
  const handleShellBlur = (event: React.FocusEvent<HTMLDivElement>) => {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    // Pop up (pemilih model/mode/lampiran) memindahkan fokus ke portal: jangan menciut.
    if (event.currentTarget.querySelector('[aria-expanded="true"]')) return;
    setFocused(false);
    setJustSent(false);
  };
  const handleShellDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    if (event.dataTransfer?.types?.includes("Files")) event.preventDefault();
  };
  const handleShellDrop = (event: React.DragEvent<HTMLDivElement>) => {
    const files = Array.from(event.dataTransfer?.files ?? []);
    expandAndFocus();
    if (files.length > 0) {
      event.preventDefault();
      event.stopPropagation();
      addFiles(files);
    }
  };
  // Hover/aktif sama dengan Button (buttonVariants), warna mengikuti token composer.
  const controlButton = (extra = "") => cn(buttonVariants({ variant: "plain", size: 36, square: true }), "shrink-0 rounded-full text-composer-foreground hover:bg-composer-foreground/10 active:bg-composer-foreground/15 disabled:bg-composer-foreground/5 disabled:text-composer-muted disabled:opacity-100", extra);
  const sendButton = "rounded-full bg-send text-send-foreground hover:bg-send/90 active:bg-send/80 disabled:bg-composer-foreground/10 disabled:text-composer-muted";
  const iconButton = controlButton();
  return (
    <div
      ref={wrapperRef}
      data-chat-composer=""
      style={variant !== "chat" ? undefined : { bottom: keyboardInset }}
      className={
        variant === "landing"
          ? "w-full"
          : "relative w-full px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2"
      }
    >
      {annotating !== null && attachments[annotating]?.file ? (
        <AttachmentAnnotator
          file={attachments[annotating].file as File}
          onCancel={() => setAnnotating(null)}
          onDone={(next) => {
            if (onReplaceAttachment) onReplaceAttachment(annotating, next);
            else replaceChatAttachment(annotating, next, runtimeKey);
            setAnnotating(null);
          }}
        />
      ) : null}
      <AutoModeConfirm
        open={autoAsk !== null}
        onOpenChange={(open) => {
          if (!open) answerAuto(false);
        }}
        onConfirm={async () => {
          await markAutoWarningSeen();
          answerAuto(true);
        }}
      />
      <ConfirmDialog
        open={Boolean(suggestion && suggestion.scope === draftScope)}
        onOpenChange={(open) => {
          if (!open) setSuggestion(null);
        }}
        title="Replace your draft with the artifact suggestion?"
        description={`Your draft will be replaced with: ${suggestion?.text ?? ""}`}
        confirmLabel="Replace draft"
        cancelLabel="Cancel"
        onConfirm={() => {
          if (suggestion) applyArtifactDraft(suggestion);
          setSuggestion(null);
        }}
      />
      <div
        data-side-composer={variant === "side" ? "" : undefined}
        data-composer-state={collapsed ? "collapsed" : "open"}
        data-compact={compact ? "true" : "false"}
        data-suggestion={ghostText ? "" : undefined}
        onMouseDown={handleShellMouseDown}
        onFocus={handleShellFocus}
        onBlur={handleShellBlur}
        onPaste={expandAndFocus}
        onDragOver={handleShellDragOver}
        onDrop={handleShellDrop}
        className="max-w-[calc(var(--chat-column-width)*0.7)] data-[compact=false]:max-w-(--chat-column-width) composer-shell @container/composer relative z-(--z-raised) mx-auto w-full rounded-composer border-hairline-strong bg-composer text-composer-foreground"
      >
        {menuOpen && (
          <ComposerSlashMenu id={slashMenuId} items={items} active={activeIndex} grouped={!modelAt && !query.query} models={!!modelAt} onHover={setActiveSlash} onSelect={selectItem} />
        )}
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
          className="flex flex-col"
        >
          <div data-composer-body="" className="composer-body">
            <div className="composer-body-inner">
              {attachments.length > 0 && (
                <div className="px-1 pb-2 pt-1">
                  <div className="flex max-h-[120px] flex-wrap items-start gap-2 overflow-y-auto">
                    {attachments.map((attachment, index) => (
                      <ComposerAttachmentTile
                        key={`${attachment.name ?? "file"}-${index}`}
                        attachment={attachment}
                        onRemove={() => {
                          if (onRemoveAttachment) onRemoveAttachment(index);
                          else removeChatAttachment(index, runtimeKey);
                          editorRef.current?.focus();
                        }}
                        removeLabel="Remove attachment"
                        onAnnotate={() => setAnnotating(index)}
                        busyLabel="Compressing…"
                        compressionLabel={
                          attachment.file && attachment.originalSize
                            ? `${formatSize(attachment.originalSize)} → ${formatSize(attachment.file.size)}`
                            : undefined
                        }
                        errorLabel={
                          !attachment.issue
                            ? undefined
                            : attachment.file && attachment.file.size > maxProcessBytes(attachment.file)
                              ? `${formatMB(attachment.file.size)} MB (max ${maxProcessBytes(attachment.file) / MB})`
                              : "Rejected by server"
                        }
                      />
                    ))}
                  </div>
                  {fileBlocked && (
                    <p role="alert" className="mt-2 text-footnote text-destructive-text">
                      <span className="font-semibold">File is too large to process.</span>{" "}
                      {`Max ${blockedMaxMB} MB per file. Compress it first or pick another file.`}
                    </p>
                  )}
                  {overTotal && (
                    <p role="alert" className="mt-2 text-footnote text-destructive-text">
                      <span className="font-semibold">Attachments are too large in total.</span>{" "}
                      {`${formatMB(totalBytes)} MB of ${MAX_UPLOAD_REQUEST_BYTES / MB} MB per message. Remove some files.`}
                    </p>
                  )}
                </div>
              )}
              {voiceState === "recording" && (
                <span
                  role="status"
                  data-voice-status="recording"
                  className="mb-1 inline-flex items-center gap-1.5 rounded-full bg-status-danger-bg px-2.5 py-1 text-footnote text-destructive-text"
                >
                  <Mic className="icon-sm motion-safe:animate-pulse" aria-hidden />
                  {`Recording · ${formatRecordingTime(recordingSeconds)} / 2:00`}
                </span>
              )}
              {voiceState === "transcribing" && (
                <Spinner
                  label="Transcribing…"
                  className="mb-1 gap-1.5 rounded-full bg-accent/15 px-2.5 py-1 text-footnote text-foreground"
                />
              )}
              {artifactHint && (
                <p role="status" className="mb-1 px-1 text-footnote text-composer-muted">
                  An artifact suggested this message; press Send to send it.
                </p>
              )}
              <div className="relative grid grid-cols-[minmax(0,1fr)] pb-1" onMouseDown={() => setSlash(null)}>
                <ComposerEditor
                  ref={editorRef}
                  value={input}
                  onChange={handleChange}
                  onKeyDown={handleKeyDown}
                  onPaste={handlePaste}
                  placeholder={ghostText ? "" : placeholderText}
                  aria-describedby={ghostText ? suggestionId : undefined}
                  linkHint="Ctrl+click (Cmd+click on Mac) to open the link"
                  chips={shownChips}
                  argPlaceholder={argJob?.placeholder}
                  aria-label={variant === "side" && placeholder ? placeholder : answerTarget ? answerTarget.placeholder : streaming && onQueue ? (steering ? "Add a note to the current task…" : "Queue a message for after this turn") : "Reply to Works…"}
                  aria-controls={menuOpen ? slashMenuId : undefined}
                  aria-expanded={menuOpen}
                  aria-activedescendant={
                    menuOpen && activeIndex >= 0 ? `${slashMenuId}-option-${activeIndex}` : undefined
                  }
                  className="composer-input min-w-0 overflow-y-auto bg-transparent py-1.5 pl-1 text-left [grid-area:1/1]"
                  style={{ minHeight: 36, maxHeight: 200, caretColor: "inherit", fontSize: "var(--chat-body-size, 1rem)", lineHeight: 1.5 }}
                />
                {ghostText && !collapsed ? <SuggestionGhost text={ghostText} collapsed={false} onAccept={acceptSuggestion} /> : null}
                <span id={suggestionId} aria-live="polite" className="sr-only">{ghostText ? `Suggestion: ${ghostText}. Press Tab to use it.` : ""}</span>
              </div>
            </div>
          </div>
          <div data-composer-controls="" className="flex items-center gap-1">
            <AttachMenu
              onFiles={addFiles}
              accept={CHAT_ATTACHMENT_ACCEPT}
              maxFiles={Math.max(0, MAX_FILES_PER_MESSAGE - attachments.length)}
              label={variant === "side" ? "Attach file" : "Attach a file"}
              describedBy={attachmentHelpId}
              modeSectionLabel="Mode"
              title={`Supported types: images, audio, video, PDF, DOCX, XLSX, PPTX, CSV, TXT, MD. Up to ${MAX_PROCESS_FILE_BYTES / MB} MB after compression per file (25 MB for audio and video), with ${MAX_FILES_PER_MESSAGE} files per message.`}
              className={iconButton}
            >
              <Plus className="size-4" aria-hidden />
            </AttachMenu>
            <span id={attachmentHelpId} className="sr-only">
              {`Supported types: images, audio, video, PDF, DOCX, XLSX, PPTX, CSV, TXT, MD. Up to ${MAX_PROCESS_FILE_BYTES / MB} MB after compression per file (25 MB for audio and video), with ${MAX_FILES_PER_MESSAGE} files per message.`}
            </span>
            {modeConversationId !== undefined ? <ChatModePicker conversationId={modeConversationId} runtimeKey={runtimeKey} streaming={streaming} iconOnly={collapsed} /> : null}
            <span
              data-composer-strip-placeholder=""
              aria-hidden={ghostText && collapsed ? undefined : true}
              onMouseDown={(event) => {
                event.preventDefault();
                expandAndFocus();
              }}
              onClick={expandAndFocus}
              className="composer-strip-placeholder min-w-0 flex-1 cursor-text truncate pl-1 text-left text-body text-composer-muted"
            >
              {ghostText ? (collapsed ? <SuggestionGhost text={ghostText} collapsed onAccept={acceptSuggestion} /> : null) : placeholderText}
            </span>
            {modelConversationId !== undefined ? <ModelPicker conversationId={modelConversationId} runtimeKey={runtimeKey} /> : null}
            {showMic ? (
              <UnstyledButton
                type="button"
                data-hit
                data-composer-mic=""
                disabled={voiceState === "transcribing"}
                onClick={() => void dictate()}
                aria-label={voiceState === "recording" ? "Stop recording" : voiceState === "transcribing" ? "Transcribing voice input" : "Voice input"}
                aria-pressed={voiceState === "recording"}
                title={voiceState === "recording" ? "Stop recording" : "Voice input"}
                className={controlButton(
                  voiceState === "recording"
                    ? "bg-status-danger-bg text-destructive-text hover:bg-destructive/20 active:bg-destructive/25"
                    : "",
                )}
              >
                {voiceState === "recording" ? (
                  <Square className="icon-sm fill-current" aria-hidden />
                ) : (
                  <Mic className="size-4" aria-hidden />
                )}
              </UnstyledButton>
            ) : null}
            {canStop ? (
              <UnstyledButton
                type="button"
                onClick={onStop}
                data-hit
                aria-label="Stop answer"
                title="Stop answer"
                className={controlButton(steering ? "" : sendButton)}
              >
                <Square className="size-4 fill-current" aria-hidden />
              </UnstyledButton>
            ) : null}
            {!canStop || steering ? (
              <UnstyledButton
                type="submit"
                data-hit
                disabled={!canSubmit}
                aria-label={steering ? "Send note" : "Send"}
                title={blocked ? "Fix or remove the problem file first" : undefined}
                className={controlButton(sendButton)}
              >
                <ArrowUp className="size-4" aria-hidden />
              </UnstyledButton>
            ) : null}
          </div>
        </form>
      </div>
    </div>
  );
}
