// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatStreamStatus } from "@/components/chat-stream-status";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(cleanup);

function card(errorCode?: string, errorMessage?: string, onRetry = () => {}) {
  renderWithApp(<ChatStreamStatus status="failed" errorCode={errorCode} errorMessage={errorMessage} canRetry onRetry={onRetry} />);
}

describe("ChatStreamStatus: kotak galat memakai describeError (L6.3)", () => {
  it("timeout: judul 'Took longer than 15 min' + Retry berfungsi", async () => {
    const onRetry = vi.fn();
    card("timeout", undefined, onRetry);
    await screen.findByText("Took longer than 15 min");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("galat berkode: judul dan saran dari describeError", async () => {
    card("rate_limited", "Sorry, quota reached.");
    await screen.findByText("Rate limit reached");
    expect(screen.getByText("Wait a moment, then try again.")).toBeTruthy();
    expect(screen.queryByText("Could not produce an answer")).toBeNull();
  });

  it.each([
    ["provider_rejected", "Provider rejected the key", "Check the API key in Settings, Models."],
    ["provider_permission_denied", "Provider denied access", "Check that the API is enabled for your project and available in your region."],
    ["model_not_found", "Model not found", "Check the model name or choose another model in Settings, Models."],
    ["provider_bad_request", "Provider rejected the request", "Check the selected model and settings in Settings, Models."],
    ["provider_unavailable", "Provider is unavailable", "The provider has a problem. Try again shortly."],
  ])("kode %s tampilkan judul dan saran yang sesuai + tombol Try again", async (code, title, hint) => {
    const onRetry = vi.fn();
    card(code, "raw", onRetry);
    await screen.findByText(title);
    expect(screen.getByText(hint)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("kode tak dikenal atau tanpa kode: judul generik + pesan asli", async () => {
    card("kode_aneh_baru", "Pesan server");
    await screen.findByText("Could not produce an answer");
    expect(screen.getByText("Pesan server")).toBeTruthy();
  });
});

describe("ChatStreamStatus: tombol Start server lokal (25.2)", () => {
  afterEach(() => vi.unstubAllGlobals());

  const provider = (id: string, enabled = true) => ({ id, enabled });
  const runtimes = (ollama: { installed: boolean; running: boolean }) => ({
    runtimes: [
      { preset_id: "ollama", name: "Ollama", ...ollama },
      { preset_id: "lmstudio", name: "LM Studio", installed: false, running: false },
    ],
  });

  it("galat network + Ollama terpasang, mati, dan dipakai: Start menjalankan sekali lalu mengulang giliran", async () => {
    const calls = stubBackend({
      "GET /api/providers/local/status": runtimes({ installed: true, running: false }),
      "GET /api/providers": { providers: [provider("ollama")] },
      "POST /api/providers/local/start": { status: "started", preset_id: "ollama", name: "Ollama", spawned: true },
    });
    const onRetry = vi.fn();
    card("network", undefined, onRetry);
    fireEvent.click(await screen.findByRole("button", { name: "Start Ollama" }));
    await waitFor(() => expect(onRetry).toHaveBeenCalledOnce());
    const starts = calls.filter((call) => call.key === "POST /api/providers/local/start");
    expect(starts).toHaveLength(1);
    expect(starts[0].body).toEqual({ preset_id: "ollama" });
  });

  it("pengguna hanya-Ollama menerima provider_unconfigured: tombol Start tetap tampil", async () => {
    stubBackend({
      "GET /api/providers/local/status": runtimes({ installed: true, running: false }),
      "GET /api/providers": { providers: [provider("ollama")] },
    });
    card("provider_unconfigured");
    expect(await screen.findByRole("button", { name: "Start Ollama" })).toBeTruthy();
  });

  it("tidak terpasang: tanpa tombol", async () => {
    stubBackend({ "GET /api/providers/local/status": runtimes({ installed: false, running: false }), "GET /api/providers": { providers: [provider("ollama")] } });
    card("network");
    await screen.findByText("Network problem");
    await waitFor(() => expect(screen.queryByRole("button", { name: /^Start / })).toBeNull());
  });

  it("server sudah hidup: tanpa tombol", async () => {
    stubBackend({ "GET /api/providers/local/status": runtimes({ installed: true, running: true }), "GET /api/providers": { providers: [provider("ollama")] } });
    card("network");
    await screen.findByText("Network problem");
    await waitFor(() => expect(screen.queryByRole("button", { name: /^Start / })).toBeNull());
  });

  it("Ollama tidak dipakai sebagai provider: tanpa tombol", async () => {
    stubBackend({ "GET /api/providers/local/status": runtimes({ installed: true, running: false }), "GET /api/providers": { providers: [provider("groq")] } });
    card("network");
    await screen.findByText("Network problem");
    await waitFor(() => expect(screen.queryByRole("button", { name: /^Start / })).toBeNull());
  });

  it("kode selain network: tanpa tombol dan tanpa panggilan ke backend", async () => {
    const calls = stubBackend({});
    card("rate_limited");
    await screen.findByText("Rate limit reached");
    expect(screen.queryByRole("button", { name: /^Start / })).toBeNull();
    expect(calls).toHaveLength(0);
  });

  it("timeout dari server: pesan di kartu, giliran tidak diulang", async () => {
    stubBackend({
      "GET /api/providers/local/status": runtimes({ installed: true, running: false }),
      "GET /api/providers": { providers: [provider("ollama")] },
      "POST /api/providers/local/start": { status: "timeout", preset_id: "ollama", name: "Ollama", spawned: true },
    });
    const onRetry = vi.fn();
    card("network", undefined, onRetry);
    fireEvent.click(await screen.findByRole("button", { name: "Start Ollama" }));
    await screen.findByText("Ollama did not answer within 20 seconds. Start it yourself, then try again.");
    expect(onRetry).not.toHaveBeenCalled();
  });
});
