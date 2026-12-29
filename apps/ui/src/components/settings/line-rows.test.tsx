// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LineRows } from "@/components/settings/line-rows";
import { ApiError } from "@/lib/api";
import { botTeamsApi, type LineList } from "@/lib/bot-teams-api";
import { confirmAction } from "@/lib/confirm";

vi.mock("@tanstack/react-router", async (original) => ({ ...(await original<object>()), useBlocker: () => undefined }));
vi.mock("@/lib/confirm", () => ({ confirmAction: vi.fn() }));

const line = (key: string, text: string, pinned = false) => ({ key, text, pinned, origin: null });
const list = (version: number, ...lines: LineList["lines"]): LineList => ({ version, lines });
const start = list(3, line("ka", "alpha", true), line("kb", "beta"));
const error = (code: string) => new ApiError("http", code, 409, code);

const click = (element: HTMLElement) => fireEvent.click(element);
const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
const box = (name: string) => screen.getByRole("textbox", { name }) as HTMLInputElement;

async function menu(text: string, item: string) {
  const trigger = await screen.findByRole("button", { name: `More: ${text}` });
  await waitFor(() => expect((trigger as HTMLButtonElement).disabled).toBe(false));
  fireEvent.keyDown(trigger, { key: "Enter" });
  click(await screen.findByRole("menuitem", { name: item }));
}

function setup(kind: "bot" | "team" = "bot") {
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      <LineRows kind={kind} id="x1" />
    </QueryClientProvider>,
  );
  return client;
}

afterEach(cleanup);

describe("LineRows", () => {
  const read = vi.spyOn(botTeamsApi, "lines");
  const save = vi.spyOn(botTeamsApi, "saveLine");
  const forget = vi.spyOn(botTeamsApi, "forgetLine");
  const pin = vi.spyOn(botTeamsApi, "pinLine");

  beforeEach(() => {
    read.mockReset().mockResolvedValue(start);
    save.mockReset().mockResolvedValue(start);
    forget.mockReset().mockResolvedValue(start);
    pin.mockReset().mockResolvedValue(start);
    vi.mocked(confirmAction).mockReset().mockResolvedValue(true);
  });

  it("pins and unpins from the row menu and offers no Until or History", async () => {
    setup();
    await menu("beta", "Pin");
    expect(pin).toHaveBeenCalledWith("bot", "x1", "kb", true);
    fireEvent.keyDown(await screen.findByRole("button", { name: "More: alpha" }), { key: "Enter" });
    expect((await screen.findAllByRole("menuitem")).map((item) => item.textContent)).toEqual(["Unpin", "Edit…", "Forget"]);
    expect(screen.getByText("Pinned")).toBeTruthy();
  });

  it("adds a line against the listed version", async () => {
    setup();
    await screen.findByText("alpha");
    fireEvent.change(box("New memory"), { target: { value: " gamma " } });
    fireEvent.submit(box("New memory").closest("form")!);
    expect(save).toHaveBeenCalledWith("bot", "x1", null, "gamma", 3);
    await waitFor(() => expect(box("New memory").value).toBe(""));
  });

  it("edits one line in place, says the pin moves, and returns focus to the new row", async () => {
    save.mockImplementation(async () => {
      read.mockResolvedValue(list(4, line("kn", "alpha two", true), line("kb", "beta")));
      return start;
    });
    setup();
    await menu("alpha", "Edit…");
    const field = box("Edit: alpha");
    expect(screen.getByText("Pinned. The pin stays on the new text.")).toBeTruthy();
    fireEvent.change(field, { target: { value: "alpha two" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(save).toHaveBeenCalledWith("bot", "x1", "ka", "alpha two", 3);
    await waitFor(() => expect(document.activeElement).toBe(button("More: alpha two")));
    expect(screen.queryByRole("textbox", { name: "Edit: alpha" })).toBeNull();
  });

  it("cancels an edit with Escape without saving", async () => {
    setup();
    await menu("beta", "Edit…");
    fireEvent.change(box("Edit: beta"), { target: { value: "changed" } });
    expect(fireEvent.keyDown(box("Edit: beta"), { key: "Escape" })).toBe(false);
    expect(save).not.toHaveBeenCalled();
    await waitFor(() => expect(document.activeElement).toBe(button("More: beta")));
  });

  it("forgets a Bot line without a dialog and moves focus to the next row", async () => {
    forget.mockImplementation(async () => {
      read.mockResolvedValue(list(4, line("kb", "beta")));
      return start;
    });
    setup();
    await menu("alpha", "Forget");
    expect(forget).toHaveBeenCalledWith("bot", "x1", "ka", 3);
    expect(confirmAction).not.toHaveBeenCalled();
    await waitFor(() => expect(document.activeElement).toBe(button("More: beta")));
  });

  it("asks before deleting a Team note", async () => {
    vi.mocked(confirmAction).mockResolvedValueOnce(false);
    setup("team");
    await menu("beta", "Delete…");
    expect(forget).not.toHaveBeenCalled();
    await menu("beta", "Delete…");
    await waitFor(() => expect(forget).toHaveBeenCalledWith("team", "x1", "kb", 3));
    expect(box("New note")).toBeTruthy();
  });

  it("reloads and keeps the draft when the line was changed elsewhere", async () => {
    save.mockImplementationOnce(async () => {
      read.mockResolvedValue(list(5, line("ka", "alpha", true), line("kb", "beta"), line("kc", "from the bot")));
      throw error("doc_version_conflict");
    });
    setup();
    await menu("beta", "Edit…");
    fireEvent.change(box("Edit: beta"), { target: { value: "beta two" } });
    click(button("Save changes"));
    expect((await screen.findByRole("alert")).textContent).toMatch(/changed somewhere else/);
    expect(await screen.findByText("from the bot")).toBeTruthy();
    expect(box("Edit: beta").value).toBe("beta two");
    expect(save).toHaveBeenCalledTimes(1);
    // Menyimpan lagi adalah pilihan sadar, terhadap versi terbaru.
    await waitFor(() => expect(button("Save changes").disabled).toBe(false));
    click(button("Save changes"));
    expect(save).toHaveBeenLastCalledWith("bot", "x1", "kb", "beta two", 5);
  });

  it("moves the draft to the add box when the edited line is gone", async () => {
    save.mockImplementationOnce(async () => {
      read.mockResolvedValue(list(5, line("ka", "alpha", true)));
      throw error("line_not_found");
    });
    setup();
    await menu("beta", "Edit…");
    fireEvent.change(box("Edit: beta"), { target: { value: "beta two" } });
    click(button("Save changes"));
    expect((await screen.findByRole("alert")).textContent).toMatch(/changed somewhere else/);
    await waitFor(() => expect(box("New memory").value).toBe("beta two"));
    expect(screen.queryByRole("textbox", { name: "Edit: beta" })).toBeNull();
  });
});
