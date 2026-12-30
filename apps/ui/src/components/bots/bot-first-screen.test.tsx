// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BotFirstScreen } from "@/components/bots/bot-first-screen";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const bot = { id: "b1", slug: "scout", name: "Scout", role_tag: "writer", is_boss: false, archived: false, team_id: "t1", description: "" };

describe("BotFirstScreen", () => {
  it("opens this bot's settings page", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }));
    stubBackend({ "GET /api/bot-teams": { teams: [{ id: "t1", slug: "marketing", name: "Marketing", bots: [bot] }] }, "GET /api/bots/b1": { bot, docs: {} } });
    const { router } = renderWithApp(<BotFirstScreen botId="b1" />, "/chat");
    await screen.findByText("Scout");
    // 38.2m: composer terbuka, tanpa baris pilihan project di layar pertama Bot.
    expect(document.querySelector<HTMLElement>(".composer-shell")?.dataset.composerState).toBe("open");
    expect(document.querySelector("[data-composer-strip]")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Settings/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/settings"));
    expect(router.state.location.search).toEqual({ section: "teams", team: "t1", bot: "b1" });
  });
});
