// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PersonalSection } from "@/components/settings/personal-section";
import { renderWithApp, stubBackend } from "@/test/render";

vi.mock("@/lib/chat-sse", () => ({ CHAT_API_BASE: "", getAuthHeaders: async () => ({ Authorization: "Bearer test" }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const DOC = (key: string, content: string, by: string | null = null) => ({ key, content, updated_at: content ? "2026-10-25T01:00:00+00:00" : null, updated_by: by, limit: key === "about_me" ? 2000 : 1500 });
const ALL = { about_me: DOC("about_me", "I study engineering.\nI like short answers.", "agent"), persona: DOC("persona", "") };
const VERSIONS = {
  versions: [
    { id: 2, content: "I study engineering.\nI like short answers.", changed_by: "agent", changed_at: "2026-10-25T01:00:00+00:00", conversation_id: "c1", diff: [{ op: "add", text: "I like short answers." }] },
    { id: 1, content: "I study engineering.", changed_by: "user", changed_at: "2026-10-24T01:00:00+00:00", conversation_id: null, diff: [{ op: "add", text: "I study engineering." }] },
  ],
};

describe("Personal pane", () => {
  it("shows both documents with their current text", async () => {
    stubBackend({ "GET /api/personal": ALL, "GET /api/personal/about_me/history": VERSIONS, "GET /api/personal/persona/history": { versions: [] } });
    renderWithApp(<PersonalSection />);
    const about = (await screen.findByLabelText(/^About you/)) as HTMLTextAreaElement;
    expect(about.value).toBe("I study engineering.\nI like short answers.");
    expect((screen.getByLabelText(/^Persona/) as HTMLTextAreaElement).value).toBe("");
  });

  it("no longer shows the What Works remembers card", async () => {
    stubBackend({ "GET /api/personal": ALL, "GET /api/personal/about_me/history": VERSIONS, "GET /api/personal/persona/history": { versions: [] } });
    renderWithApp(<PersonalSection />);
    await screen.findByLabelText(/^About you/);
    expect(screen.queryByText("What Works remembers")).toBeNull();
  });

  it("hosts the Learning card with its weekly summary", async () => {
    stubBackend({
      "GET /api/personal": ALL,
      "GET /api/personal/about_me/history": VERSIONS,
      "GET /api/personal/persona/history": { versions: [] },
      "GET /api/learning": { enabled: true, quota: { day: "2026-11-10", used: 0, limit: -1, unlimited: true }, pending: 0 },
      "GET /api/learning/proposals": { proposals: [] },
    });
    renderWithApp(<PersonalSection />);
    expect(screen.queryByText(/moved here from/)).toBeNull();
    expect(await screen.findByText(/0 lessons this week/)).toBeTruthy();
    expect(screen.getByRole("switch", { name: "Learn from my work in the background" })).toBeTruthy();
  });

  it("saves edits and keeps Save disabled until something changed", async () => {
    const calls = stubBackend({
      "GET /api/personal": ALL,
      "GET /api/personal/about_me/history": VERSIONS,
      "GET /api/personal/persona/history": { versions: [] },
      "PUT /api/personal/persona": DOC("persona", "Friendly and direct.", "user"),
    });
    renderWithApp(<PersonalSection />);
    const persona = (await screen.findByLabelText(/^Persona/)) as HTMLTextAreaElement;
    const saves = screen.getAllByRole("button", { name: "Save" }) as HTMLButtonElement[];
    expect(saves.every((button) => button.disabled)).toBe(true);
    fireEvent.change(persona, { target: { value: "Friendly and direct." } });
    fireEvent.click((screen.getAllByRole("button", { name: "Save" }) as HTMLButtonElement[])[1]!);
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/personal/persona")?.body).toEqual({ content: "Friendly and direct." }));
  });

  it("shows what Works changed and restores an older version", async () => {
    const calls = stubBackend({
      "GET /api/personal": ALL,
      "GET /api/personal/about_me/history": VERSIONS,
      "GET /api/personal/persona/history": { versions: [] },
      "POST /api/personal/about_me/revert": DOC("about_me", "I study engineering.", "user"),
    });
    renderWithApp(<PersonalSection />);
    fireEvent.click(await screen.findByText("History (2)"));
    expect(screen.getByText("Works")).toBeTruthy();
    expect(screen.getByText("I like short answers.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Restore this version" }));
    await waitFor(() => expect(calls.find((call) => call.key === "POST /api/personal/about_me/revert")?.body).toEqual({ version_id: 1 }));
  });

  it("blocks saving text over the limit", async () => {
    stubBackend({ "GET /api/personal": ALL, "GET /api/personal/about_me/history": VERSIONS, "GET /api/personal/persona/history": { versions: [] } });
    renderWithApp(<PersonalSection />);
    const persona = await screen.findByLabelText(/^Persona/);
    fireEvent.change(persona, { target: { value: "x".repeat(1501) } });
    expect(screen.getByText("1501 / 1500")).toBeTruthy();
    expect((screen.getAllByRole("button", { name: "Save" })[1] as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("Answer language", () => {
  const prefs = (value: string | null, enabled = true) => ({
    enabled,
    preferences: value ? [{ key: "response_language", label: "Bahasa jawaban", value, version: 1 }] : [],
    allowed_keys: [],
  });
  const routes = (value: string | null, enabled = true) => ({
    "GET /api/memory/preferences": prefs(value, enabled),
    "PUT /api/memory/preferences/response_language": { key: "response_language", value: "id", version: 1 },
    "DELETE /api/memory/preferences/response_language": { deleted: true, key: "response_language" },
  });
  const trigger = () => screen.findByRole("combobox", { name: "Answer language" }) as Promise<HTMLButtonElement>;
  const pick = async (name: RegExp) => {
    fireEvent.click(await trigger());
    fireEvent.click(screen.getByRole("option", { name }));
  };

  it("defaults to the message's language and saves a choice", async () => {
    const calls = stubBackend(routes(null));
    renderWithApp(<PersonalSection />);
    await waitFor(async () => expect((await trigger()).textContent).toContain("Same as my message"));
    await pick(/^Indonesian/);
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/memory/preferences/response_language")?.body).toEqual({ value: "id" }));
  });

  it("removes the preference instead of storing text for Same as my message", async () => {
    const calls = stubBackend(routes("en"));
    renderWithApp(<PersonalSection />);
    await waitFor(async () => expect((await trigger()).textContent).toContain("English"));
    await pick(/^Same as my message/);
    await waitFor(() => expect(calls.some((call) => call.key === "DELETE /api/memory/preferences/response_language")).toBe(true));
    expect(calls.some((call) => call.key.startsWith("PUT "))).toBe(false);
  });

  it("is disabled when Works is not saving preferences", async () => {
    stubBackend(routes(null, false));
    renderWithApp(<PersonalSection />);
    await screen.findByText("Turned off: Works is not saving preferences.");
    expect((await trigger()).disabled).toBe(true);
  });
});
