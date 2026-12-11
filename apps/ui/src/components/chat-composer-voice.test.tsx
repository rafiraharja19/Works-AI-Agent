// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ChatComposer,
  MAX_STT_AUDIO_BYTES,
  VOICE_SETTINGS_STORAGE_KEY,
  setVoiceSettings,
} from "@/components/chat-composer";
import { renderWithApp } from "@/test/render";

const { notifyError, remote } = vi.hoisted(() => ({
  notifyError: vi.fn(),
  remote: { value: false },
}));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  isRemoteBrowser: () => remote.value,
}));

vi.mock("@/lib/notify", () => ({
  notify: {
    error: notifyError,
    success: vi.fn(),
    info: vi.fn(),
  },
}));

class FakeMediaRecorder {
  static isTypeSupported = vi.fn((mime: string): boolean => mime === "audio/webm;codecs=opus");
  static instances: FakeMediaRecorder[] = [];

  state: "inactive" | "recording" | "paused" = "inactive";
  mimeType: string;
  ondataavailable: ((event: BlobEvent) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: ((event: Event) => void) | null = null;

  constructor(
    readonly stream: MediaStream,
    options?: MediaRecorderOptions,
  ) {
    this.mimeType = options?.mimeType ?? "audio/webm";
    FakeMediaRecorder.instances.push(this);
  }

  start() {
    this.state = "recording";
  }

  emitChunk(size: number, type = "audio/webm") {
    const blob = new Blob([new Uint8Array(size)], { type });
    this.ondataavailable?.({ data: blob } as BlobEvent);
  }

  stop() {
    if (this.state === "inactive") return;
    this.state = "inactive";
    this.onstop?.();
  }
}

function makeFakeStream() {
  const stop = vi.fn();
  const stream = {
    getTracks: () => [{ stop }],
  } as unknown as MediaStream;
  return { stream, stop };
}

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => undefined;
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }),
  });
});

beforeEach(() => {
  notifyError.mockReset();
  remote.value = false;
  FakeMediaRecorder.instances = [];
  FakeMediaRecorder.isTypeSupported = vi.fn((mime: string): boolean => mime === "audio/webm;codecs=opus");
  window.localStorage.removeItem(VOICE_SETTINGS_STORAGE_KEY);
  vi.stubGlobal("MediaRecorder", FakeMediaRecorder);
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia: vi.fn(async () => makeFakeStream().stream) },
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.localStorage.removeItem(VOICE_SETTINGS_STORAGE_KEY);
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: undefined });
});

describe("ChatComposer mikrofon MediaRecorder + /api/stt (27.5)", () => {
  it("menyembunyikan tombol mikrofon bila browser tidak mendukung audio/webm atau audio/ogg", async () => {
    FakeMediaRecorder.isTypeSupported = vi.fn(() => false);
    renderWithApp(<ChatComposer attachments={[]} prefill={null} onSend={async () => true} />);
    await screen.findByRole("button", { name: "Send" });
    expect(screen.queryByRole("button", { name: "Voice input" })).toBeNull();
  });

  it("merekam audio, mengirim ke POST /api/stt, memasukkan transkrip ke composer, dan mematikan track mikrofon", async () => {
    const { stream, stop } = makeFakeStream();
    (navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn>).mockResolvedValue(stream);
    let capturedForm: FormData | null = null;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        capturedForm = init?.body as FormData;
        return new Response(JSON.stringify({ text: "Halo Works", language: "auto", model: "gemini-3.5-flash" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );

    const onSend = vi.fn(async () => true);
    renderWithApp(<ChatComposer attachments={[]} prefill={null} onSend={onSend} />);

    fireEvent.click(await screen.findByRole("button", { name: "Voice input" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Stop recording" })).toBeTruthy());
    expect(screen.getByRole("status").textContent).toContain("Recording");

    const recorder = FakeMediaRecorder.instances[0]!;
    recorder.emitChunk(128);
    fireEvent.click(screen.getByRole("button", { name: "Stop recording" }));

    await waitFor(() => expect(screen.getByRole("textbox").textContent).toBe("Halo Works"));
    expect(stop).toHaveBeenCalledTimes(1);
    expect(onSend).not.toHaveBeenCalled();
    expect(capturedForm).not.toBeNull();
    expect(capturedForm!.get("audio")).toBeInstanceOf(Blob);
    expect(capturedForm!.get("language")).toBeNull();
    expect(capturedForm!.get("duration_seconds")).toBeTruthy();
    expect(window.localStorage.length).toBe(0);
  });

  it("mengirim language hint dan auto-send sesuai pengaturan Voice & Input", async () => {
    setVoiceSettings({ language: "id", autoSend: true });
    let capturedForm: FormData | null = null;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        capturedForm = init?.body as FormData;
        return new Response(JSON.stringify({ text: "Kirim otomatis", language: "id", model: "gemini-3.5-flash" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );

    const onSend = vi.fn(async () => true);
    renderWithApp(<ChatComposer attachments={[]} prefill={null} onSend={onSend} />);

    fireEvent.click(await screen.findByRole("button", { name: "Voice input" }));
    await waitFor(() => expect(FakeMediaRecorder.instances.length).toBe(1));
    FakeMediaRecorder.instances[0]!.emitChunk(256);
    fireEvent.click(screen.getByRole("button", { name: "Stop recording" }));

    await waitFor(() => expect(onSend).toHaveBeenCalledWith("Kirim otomatis"));
    expect(capturedForm!.get("language")).toBe("id");
    expect(screen.getByRole("textbox").textContent).toBe("");
  });

  it("menampilkan galat jelas bila izin mikrofon ditolak", async () => {
    const denied = new DOMException("Permission denied", "NotAllowedError");
    (navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn>).mockRejectedValue(denied);
    renderWithApp(<ChatComposer attachments={[]} prefill={null} onSend={async () => true} />);

    fireEvent.click(await screen.findByRole("button", { name: "Voice input" }));
    await waitFor(() =>
      expect(notifyError).toHaveBeenCalledWith(
        "Microphone permission was denied. Allow microphone access in your system or app settings to record voice.",
      ),
    );
  });

  it("menampilkan galat jelas saat backend mengembalikan 503 tanpa kunci Gemini", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            detail: {
              code: "stt_no_api_key",
              message: "Voice transcription requires a Gemini API key. Add one in Settings > Models & keys.",
            },
          }),
          { status: 503, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );
    renderWithApp(<ChatComposer attachments={[]} prefill={null} onSend={async () => true} />);

    fireEvent.click(await screen.findByRole("button", { name: "Voice input" }));
    await waitFor(() => expect(FakeMediaRecorder.instances.length).toBe(1));
    FakeMediaRecorder.instances[0]!.emitChunk(128);
    fireEvent.click(screen.getByRole("button", { name: "Stop recording" }));

    await waitFor(() =>
      expect(notifyError).toHaveBeenCalledWith(
        "Voice transcription requires a Gemini API key. Add one in Settings > Models & keys.",
      ),
    );
  });

  it("menolak rekaman melebihi batas 5 MB di klien tanpa memanggil POST /api/stt", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    renderWithApp(<ChatComposer attachments={[]} prefill={null} onSend={async () => true} />);

    fireEvent.click(await screen.findByRole("button", { name: "Voice input" }));
    await waitFor(() => expect(FakeMediaRecorder.instances.length).toBe(1));
    FakeMediaRecorder.instances[0]!.emitChunk(MAX_STT_AUDIO_BYTES + 1);

    await waitFor(() =>
      expect(notifyError).toHaveBeenCalledWith("Audio is too large (maximum 5 MB). Try a shorter recording."),
    );
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("menghentikan rekaman otomatis sedikit sebelum batas 120 detik (119 dtk) dan mengirim transkripsi", async () => {
    let capturedDuration: FormDataEntryValue | null = null;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        capturedDuration = (init?.body as FormData).get("duration_seconds");
        return new Response(JSON.stringify({ text: "Selesai dua menit", language: "auto", model: "gemini-3.5-flash" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );

    renderWithApp(<ChatComposer attachments={[]} prefill={null} onSend={async () => true} />);
    const micButton = await screen.findByRole("button", { name: "Voice input" });
    vi.useFakeTimers();
    fireEvent.click(micButton);
    await vi.advanceTimersByTimeAsync(10);
    expect(FakeMediaRecorder.instances.length).toBe(1);
    FakeMediaRecorder.instances[0]!.emitChunk(512);

    await vi.advanceTimersByTimeAsync(120_500);
    expect(capturedDuration).toBe("119.00");
    expect(screen.getByRole("textbox").textContent).toBe("Selesai dua menit");
  });

  it("menyembunyikan tombol mikrofon di web-remote (27 R3a)", async () => {
    remote.value = true;
    renderWithApp(<ChatComposer attachments={[]} prefill={null} onSend={async () => true} />);
    await screen.findByRole("button", { name: "Send" });
    expect(screen.queryByRole("button", { name: "Voice input" })).toBeNull();
  });

  it("klik ganda Mic saat menunggu izin hanya membuka satu MediaStream (27 R4)", async () => {
    let resolve!: (s: MediaStream) => void;
    const getUserMedia = navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn>;
    getUserMedia.mockImplementation(() => new Promise<MediaStream>((r) => (resolve = r)));
    renderWithApp(<ChatComposer attachments={[]} prefill={null} onSend={async () => true} />);
    const mic = await screen.findByRole("button", { name: "Voice input" });
    fireEvent.click(mic);
    fireEvent.click(mic);
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    resolve(makeFakeStream().stream);
    await waitFor(() => expect(FakeMediaRecorder.instances.length).toBe(1));
  });
});
