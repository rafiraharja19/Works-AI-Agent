// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VOICE_SETTINGS_STORAGE_KEY } from "@/components/chat-composer";
import { ChatSection } from "@/components/settings/chat-section";
import { STYLE_DASHBOARD_STORAGE_KEY } from "@/components/style-dashboard";
import { renderWithApp, stubBackend } from "@/test/render";
import { pickOption, selectedLabel } from "@/test/pick-option";

vi.mock("@/lib/chat-sse", () => ({ CHAT_API_BASE: "", getAuthHeaders: async () => ({ Authorization: "Bearer test" }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

afterEach(() => {
  cleanup();
  window.localStorage.removeItem(STYLE_DASHBOARD_STORAGE_KEY);
  window.localStorage.removeItem(VOICE_SETTINGS_STORAGE_KEY);
});

type Pref = { key: string; label: string; value: string; version: number; updated_at?: string; source_conversation_id?: string | null };

function setup(initial: "collapsed" | "expanded", pref?: Pref, enabled = true) {
  let current = pref;
  let view = initial;
  let suggest = false;
  const calls = stubBackend({
    "GET /api/ui-settings": () => ({ tool_activity_view: view, suggest_next_message: suggest }),
    "PUT /api/ui-settings": (init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      view = body.tool_activity_view ?? view;
      suggest = body.suggest_next_message ?? suggest;
      return { tool_activity_view: view, suggest_next_message: suggest };
    },
    "GET /api/memory/preferences": () => ({ enabled, preferences: current ? [current] : [], allowed_keys: [] }),
    "PUT /api/memory/preferences/response_length": (init?: RequestInit) => {
      const value = JSON.parse(String(init?.body)).value;
      current = { key: "response_length", label: "Answer length", value, version: 2, source_conversation_id: null };
      return { key: "response_length", value, version: 2 };
    },
  });
  renderWithApp(<ChatSection />);
  return calls;
}

describe("ChatSection (L3.4)", () => {
  it("Suggest next message mati secara bawaan; dinyalakan lalu tersimpan (38.2r, SP-1)", async () => {
    const calls = setup("collapsed");
    const toggle = await screen.findByRole("switch", { name: "Suggest next message" });
    await waitFor(() => expect(toggle.hasAttribute("disabled")).toBe(false));
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(toggle);
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/ui-settings")?.body).toEqual({ suggest_next_message: true }));
    await waitFor(() => expect(toggle.getAttribute("aria-checked")).toBe("true"));
    expect(screen.getByRole("link", { name: "Change model" })).toBeTruthy();
  });

  it("menampilkan nilai tersimpan dan pratinjau tertutup", async () => {
    setup("collapsed");
    await screen.findByRole("combobox", { name: "Tool activity" });
    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(selectedLabel("Tool activity")).toBe("Collapsed");
    expect(screen.queryByText("git status")).toBeNull();
    expect(screen.getByText(/only the summary line shows/)).toBeTruthy();
  });

  it("mengubah ke Expanded menyimpan otomatis dan membuka pratinjau", async () => {
    const calls = setup("collapsed");
    await screen.findByRole("combobox", { name: "Tool activity" });
    pickOption("Tool activity", "Expanded");
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/ui-settings")?.body).toEqual({ tool_activity_view: "expanded" }));
    await screen.findByText("git status");
    expect(selectedLabel("Tool activity")).toBe("Expanded");
  });

  it("Answer length: empat pilihan, bawaan Standard saat belum ada preferensi", async () => {
    setup("collapsed");
    await screen.findByRole("combobox", { name: "Answer length" });
    expect(selectedLabel("Answer length")).toBe("Standard");
    fireEvent.click(screen.getByRole("combobox", { name: "Answer length" }));
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["Terse", "Brief", "Standard", "Detailed"]);
    expect(screen.queryByText(/Set from a chat/)).toBeNull();
  });

  it("Answer length: memilih Brief menulis preferensi response_length", async () => {
    const calls = setup("collapsed");
    await screen.findByRole("combobox", { name: "Answer length" });
    pickOption("Answer length", "Brief");
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/memory/preferences/response_length")?.body).toEqual({ value: "brief" }));
    await waitFor(() => expect(selectedLabel("Answer length")).toBe("Brief"));
  });

  it("Answer length: memilih Terse menulis preferensi response_length", async () => {
    const calls = setup("collapsed");
    await screen.findByRole("combobox", { name: "Answer length" });
    pickOption("Answer length", "Terse");
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/memory/preferences/response_length")?.body).toEqual({ value: "terse" }));
    expect(await screen.findByText(/Warnings and saved content stay in full/)).toBeTruthy();
  });

  it("Answer length: nilai dari chat menampilkan keterangan bertanggal", async () => {
    setup("collapsed", { key: "response_length", label: "Answer length", value: "brief", version: 1, updated_at: "2020-11-12T10:00:00Z", source_conversation_id: "c1" });
    expect(await screen.findByText("Set from a chat on Nov 12, 2020")).toBeTruthy();
    expect(selectedLabel("Answer length")).toBe("Brief");
  });

  it("Answer length: fitur memori mati menonaktifkan penulisan", async () => {
    const calls = setup("collapsed", undefined, false);
    expect(await screen.findByText(/not saving preferences/)).toBeTruthy();
    pickOption("Answer length", "Detailed");
    expect(calls.some((call) => call.key.startsWith("PUT /api/memory"))).toBe(false);
  });

  it("Show style dashboard: bawaan nyala dan toggle menyimpan preferensi lokal (25.10)", async () => {
    setup("collapsed");
    const toggle = await screen.findByRole("switch", { name: "Show style dashboard" });
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    expect(window.localStorage.getItem(STYLE_DASHBOARD_STORAGE_KEY)).toBe("0");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    expect(window.localStorage.getItem(STYLE_DASHBOARD_STORAGE_KEY)).toBeNull();
  });

  it("Voice & Input: menampilkan pengaturan bahasa, auto-send, dan keterangan privasi Gemini (27.5)", async () => {
    setup("collapsed");
    expect(await screen.findByText("Voice & Input")).toBeTruthy();
    expect(screen.getByText(/Audio is sent to Google Gemini for transcription and is not stored by Works\./)).toBeTruthy();

    const languageTrigger = screen.getByRole("combobox", { name: "Voice language" });
    expect(languageTrigger.textContent).toContain("Auto-detect");

    const autoSend = screen.getByRole("switch", { name: "Auto-send after transcription" });
    expect(autoSend.getAttribute("aria-checked")).toBe("false");

    fireEvent.click(languageTrigger);
    fireEvent.click(await screen.findByRole("option", { name: "Indonesian" }));
    expect(languageTrigger.textContent).toContain("Indonesian");
    expect(JSON.parse(window.localStorage.getItem(VOICE_SETTINGS_STORAGE_KEY) ?? "{}")).toEqual({
      language: "id",
      autoSend: false,
    });

    fireEvent.click(autoSend);
    expect(autoSend.getAttribute("aria-checked")).toBe("true");
    expect(JSON.parse(window.localStorage.getItem(VOICE_SETTINGS_STORAGE_KEY) ?? "{}")).toEqual({
      language: "id",
      autoSend: true,
    });
  });
});
