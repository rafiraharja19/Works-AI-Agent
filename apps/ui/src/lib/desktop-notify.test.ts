// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { notifyAwaitingInput, notifyDesktop } from "@/lib/desktop-notify";
import { apiJson } from "@/lib/api";
import { botTeamsApi } from "@/lib/bot-teams-api";
import type { AskUserQuestionItem } from "@/lib/chat-sse";

function installBridge(events: Record<string, boolean> = {}, notifications = true) {
  const notify = vi.fn().mockResolvedValue(true);
  const getSettings = vi.fn().mockResolvedValue({ settings: { notifications, notifyEvents: events } });
  (window as unknown as { works: unknown }).works = { desktop: { notify, getSettings } };
  return notify;
}

vi.mock("@/lib/api", async (original) => ({ ...(await original<typeof import("@/lib/api")>()), apiJson: vi.fn().mockRejectedValue(new Error("offline")) }));

afterEach(() => {
  delete (window as unknown as { works?: unknown }).works;
});

describe("notifyDesktop", () => {
  it("tanpa jembatan desktop tidak melakukan apa-apa", async () => {
    expect(await notifyDesktop({ category: "response_done", body: "x" })).toBe(false);
  });

  it("memanggil IPC satu kali dengan kategori dan rute percakapan", async () => {
    const notify = installBridge();
    expect(await notifyDesktop({ category: "response_done", body: "Halo", conversationId: "abc-1" })).toBe(true);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith({ title: "Works", body: "Halo", category: "response_done", route: "#/chat?c=abc-1" });
  });

  it("id percakapan tidak aman jatuh ke #/chat", async () => {
    const notify = installBridge();
    await notifyDesktop({ category: "response_done", body: "x", conversationId: "a&b=javascript:1" });
    expect(notify.mock.calls[0][0].route).toBe("#/chat");
  });

  it("kategori mati atau notifikasi global mati tidak memanggil IPC", async () => {
    const off = installBridge({ needs_answer: false });
    await notifyDesktop({ category: "needs_answer", body: "x" });
    expect(off).not.toHaveBeenCalled();
    const globalOff = installBridge({}, false);
    await notifyDesktop({ category: "response_done", body: "x" });
    expect(globalOff).not.toHaveBeenCalled();
  });
});

describe("notifyAwaitingInput", () => {
  const q = (kind?: "question" | "approval"): AskUserQuestionItem[] => [{ question: "Lanjut?", header: "h", multiSelect: false, options: [], ...(kind ? { kind } : {}) }];

  it("kartu izin memakai needs_approval, selain itu needs_answer", async () => {
    const notify = installBridge();
    notifyAwaitingInput(q("approval"), "c1");
    notifyAwaitingInput(q("question"), "c1");
    await vi.waitFor(() => expect(notify).toHaveBeenCalledTimes(2));
    expect(notify.mock.calls.map((call) => call[0].category)).toEqual(["needs_approval", "needs_answer"]);
  });
});

describe("setelan notifikasi Bot (35.7b)", () => {
  it("jenis yang dimatikan atau Bot yang dibisukan tidak memanggil IPC", async () => {
    const notify = installBridge();
    vi.mocked(apiJson).mockResolvedValue({ conversation: { bot_id: "b1" } });
    const bot = vi.spyOn(botTeamsApi, "getBot").mockResolvedValue({ bot: { notify_prefs: { done: false } } } as Awaited<ReturnType<typeof botTeamsApi.getBot>>);
    expect(await notifyDesktop({ category: "response_done", body: "x", conversationId: "c1" })).toBe(false);
    expect(await notifyDesktop({ category: "needs_approval", body: "x", conversationId: "c1" })).toBe(true);
    bot.mockResolvedValue({ bot: { notify_prefs: { muted: true } } } as Awaited<ReturnType<typeof botTeamsApi.getBot>>);
    expect(await notifyDesktop({ category: "needs_approval", body: "x", conversationId: "c1" })).toBe(false);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it("bisu Team menahan 'selesai', tetapi bukan permintaan izin", async () => {
    installBridge();
    vi.mocked(apiJson).mockResolvedValue({ conversation: { bot_id: "b1" } });
    vi.spyOn(botTeamsApi, "getBot").mockResolvedValue({ bot: {}, team_silenced: true } as Awaited<ReturnType<typeof botTeamsApi.getBot>>);
    expect(await notifyDesktop({ category: "response_done", body: "x", conversationId: "c1" })).toBe(false);
    expect(await notifyDesktop({ category: "needs_approval", body: "x", conversationId: "c1" })).toBe(true);
  });
});
