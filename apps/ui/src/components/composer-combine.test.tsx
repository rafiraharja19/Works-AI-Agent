// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ChatComposer } from "@/components/chat-composer";
import { applyCommand, availableCommands, composerChips, menuItems, modelItems, revealSettings, splitSettings } from "@/lib/composer-commands";
import { renderWithApp, stubBackend } from "@/test/render";

// 38.2b2: gabungan mode + model + tugas + skill, urutan kirim, dan keamanan tempel.
const notifyError = vi.hoisted(() => vi.fn());
vi.mock("@/lib/notify", async (original) => ({ ...(await original<typeof import("@/lib/notify")>()), notify: { error: notifyError, undo: vi.fn() } }));

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => undefined;
  Object.defineProperty(window, "matchMedia", { configurable: true, value: (query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }) });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  notifyError.mockReset();
});

const run = vi.fn(async () => undefined);
const commands = availableCommands(
  { btw: run, compact: run, model: run, learn: run, goal: run, bg: run, plan: run, manual: run, auto: run },
  { skills: [{ name: "pdf", description: "Read PDF files" }] },
);
const get = (name: string) => commands.find((item) => item.name === name)!;
const found = (text: string) => composerChips(text, commands).map((chip) => chip.label ?? chip.command.name);

describe("chip gabungan", () => {
  it("mode, model, tugas, dan skill sekaligus", () => {
    expect(found("/plan /model a-1 /goal ship /pdf ")).toEqual(["/plan", "/model: a-1", "/goal", "/pdf"]);
    expect(found("/model auto /auto ")).toEqual(["/model: Auto", "/auto"]);
  });
  it("mode boleh diikuti teks; bare /model bukan chip tetapi tidak memutus chip sesudahnya", () => {
    expect(found("/plan now")).toEqual(["/plan"]);
    expect(found("/model ")).toEqual([]);
    expect(found("/model son")).toEqual([]);
    expect(found("/plan /model /goal x")).toEqual(["/plan", "/goal"]);
  });
  it("yang bentrok atau ganda tetap teks", () => {
    expect(found("/plan /bg x")).toEqual(["/plan"]);
    expect(found("/plan /manual ")).toEqual(["/plan"]);
    expect(found("/goal /plan ")).toEqual(["/goal"]);
    expect(found("say /plan ")).toEqual([]);
    expect(found("/compact /pdf ")).toEqual(["/compact"]);
  });
});

describe("splitSettings", () => {
  const split = (text: string) => splitSettings(text, commands);
  it("memisahkan setelan dari pesan", () => {
    expect(split("/plan /model a /goal ship")).toEqual({ mode: "plan", model: "a", rest: "/goal ship" });
    expect(split("/plan")).toEqual({ mode: "plan", rest: "" });
    expect(split("/model sonnet")).toEqual({ model: "sonnet", rest: "" });
    expect(split("/auto\nfix it")).toEqual({ mode: "auto", rest: "fix it" });
    expect(split("hello /auto")).toEqual({ rest: "hello /auto" });
  });
  it("menolak gabungan yang tidak didukung", () => {
    expect(split("/plan /manual").blocked).toBe("Use only one mode and one model per message.");
    expect(split("/plan /bg x").blocked).toBe("/bg can't be combined with a mode or model. Remove one of them.");
    expect(split("/bg /plan").blocked).toBeUndefined();
  });
});

describe("revealSettings (teks dari luar)", () => {
  it("memberi spasi supaya setelan tampil sebagai chip sebelum dikirim", () => {
    expect(revealSettings("/auto", commands)).toBe("/auto ");
    expect(revealSettings("/model sonnet", commands)).toBe("/model sonnet ");
    expect(revealSettings("/plan /model x", commands)).toBe("/plan /model x ");
    for (const text of ["hello /auto", "/goal", "/autox", "/full_access", ""]) expect(revealSettings(text, commands)).toBe(text);
  });
});

describe("menu gabungan", () => {
  const rows = (value: string) => {
    const caret = value.length;
    const start = value.lastIndexOf("/");
    return Object.fromEntries(menuItems(commands, value, { start, query: value.slice(start + 1, caret) }).map((item) => [item.command.name, item.disabled ?? (item.replaces ? `Replaces ${item.replaces}` : "ok")]));
  };
  it("setelah chip mode: perintah tetap ditawarkan, dengan catatan ganti atau alasan redup", () => {
    const list = rows("/plan /");
    expect(list["/auto"]).toBe("Replaces plan");
    expect(list["/goal"]).toBe("ok");
    expect(list["/model"]).toBe("ok");
    expect(list["/pdf"]).toBe("ok");
    expect(list["/bg"]).toBe("Not available with /plan");
  });
  it("model dan tugas yang sudah ada", () => {
    expect(rows("/model a /")["/model"]).toBe("Replaces model: a");
    expect(rows("/goal /")["/learn"]).toBe("Replaces goal");
    expect(rows("/bg /")["/plan"]).toBe("Not available with /bg");
    expect(rows("/pdf /")["/plan"]).toBe("ok");
    expect(rows("/pdf /")["/compact"]).toBe("Not available with /pdf");
  });
  it("perintah yang sudah jadi chip redup \"Already added\", bukan menggantikan dirinya (mockup)", () => {
    expect(rows("/plan /")["/plan"]).toBe("Already added");
    expect(rows("/goal /")["/goal"]).toBe("Already added");
    // `/model` tetap membuka daftar untuk mengganti model.
    expect(rows("/model a /")["/model"]).toBe("Replaces model: a");
    const models = ["a", "b"].map((id) => ({ id, provider: "P", providerId: "p" }));
    const list = modelItems(models, "/model a /model ", { start: 9, query: "" }, commands);
    expect(list.map((item) => item.disabled ?? item.replaces)).toEqual(["model: a", "Already added", "model: a"]);
  });
  it("memasang chip di depan: mode, model, tugas; yang sejenis diganti", () => {
    const apply = (value: string, name: string) => applyCommand(value, commands, value.lastIndexOf("/"), value.length, get(name));
    expect(apply("/goal /", "/plan").value).toBe("/plan /goal ");
    expect(apply("/plan /goal /", "/auto").value).toBe("/auto /goal ");
    expect(apply("/goal /", "/learn").value).toBe("/learn ");
    expect(apply("/goal /", "/model")).toEqual({ value: "/model  /goal ", caret: 7 });
    expect(apply("fix /pd", "/pdf").value).toBe("fix /pdf ");
  });
});

const models = [{ id: "claude-sonnet-x", provider_id: "anthropic" }, { id: "gemini-flash", provider_id: "gemini" }];
const skills = [{ name: "pdf", description: "Read PDF files", enabled: true, tampered: false }];

async function setup(props: Partial<React.ComponentProps<typeof ChatComposer>> = {}, { warned = true, extra = {} as Record<string, unknown> } = {}) {
  const calls = stubBackend({
    "GET /api/skills": { skills },
    "GET /api/models": { selectable: models },
    "GET /api/ui-settings": { auto_mode_warning_ack: warned },
    "PUT /api/ui-settings": {},
    "GET /api/work-mode/settings": { last_mode: "manual", modes: [] },
    ...extra,
  });
  const order: string[] = [];
  const handler = (name: string) => vi.fn(async (...args: unknown[]) => void order.push(`${name} ${typeof args[0] === "string" ? args[0] : JSON.stringify(args[0])}`)) as never;
  const handlers = {
    onMode: handler("mode"), onModel: handler("model"), onGoal: handler("goal"), onLearn: handler("learn"),
    onBackground: handler("bg"), onCompact: handler("compact"),
  };
  const onDraftChange = vi.fn();
  const onSend = vi.fn(async () => (order.push("send"), true));
  const view = renderWithApp(<ChatComposer attachments={[]} prefill={null} onSend={onSend} onDraftChange={onDraftChange} modelConversationId={null} modeConversationId={null} {...handlers} {...props} />);
  const editor = await screen.findByRole("textbox");
  editor.focus();
  return { ...view, ...handlers, ...props, editor, onSend, order, calls, value: () => onDraftChange.mock.lastCall?.[0] as string };
}

function type(editor: HTMLElement, text: string) {
  editor.textContent = text;
  window.getSelection()!.selectAllChildren(editor);
  window.getSelection()!.collapseToEnd();
  fireEvent.input(editor);
}
const enter = (editor: HTMLElement) => fireEvent.keyDown(editor, { key: "Enter" });
const paste = (editor: HTMLElement, text: string) => fireEvent.paste(editor, { clipboardData: { files: [], items: [], types: ["text/plain"], getData: () => text } });
const chips = (editor: HTMLElement) => [...editor.querySelectorAll("[data-composer-chip-name]")].map((chip) => chip.textContent);
const sendButton = () => screen.getByRole("button", { name: "Send" }) as HTMLButtonElement;
const FULL = "/plan /model claude-sonnet-x /goal ship it";

describe("urutan kirim", () => {
  it("mode, lalu model, lalu tugas", async () => {
    const view = await setup();
    type(view.editor, FULL);
    enter(view.editor);
    await waitFor(() => expect(view.order).toEqual(["mode plan", "model claude-sonnet-x", 'goal {"kind":"set","text":"ship it"}']));
    expect(view.onSend).not.toHaveBeenCalled();
  });

  it("mode lalu pesan; draf dan setelan diteruskan untuk pemulihan", async () => {
    const view = await setup();
    type(view.editor, "/plan look around");
    enter(view.editor);
    await waitFor(() => expect(view.onSend).toHaveBeenCalledWith("look around", { names: [], draft: "/plan look around", applied: "Plan mode" }));
    expect(view.order).toEqual(["mode plan", "send"]);
  });

  it("hanya setelan: diterapkan, tidak ada pesan", async () => {
    const view = await setup();
    type(view.editor, "/manual /model gemini-flash ");
    enter(view.editor);
    await waitFor(() => expect(view.order).toEqual(["mode manual", "model gemini-flash"]));
    expect(view.onSend).not.toHaveBeenCalled();
    expect(view.value()).toBe("");
  });

  it("gagal di mode: tidak ada langkah berikutnya, isi kembali, tanpa catatan diterapkan", async () => {
    const view = await setup({ onMode: vi.fn(async () => false) });
    type(view.editor, FULL);
    enter(view.editor);
    await waitFor(() => expect(view.value()).toBe(FULL));
    await waitFor(() => expect(chips(view.editor)).toEqual(["plan", "model: claude-sonnet-x", "goal"]));
    expect(view.order).toEqual([]);
    expect(notifyError).not.toHaveBeenCalled();
  });

  it("gagal di model: mode yang sudah diterapkan diserahkan ke penangan (satu toast, bukan dua)", async () => {
    const view = await setup({ onModel: vi.fn(async () => false) });
    type(view.editor, FULL);
    enter(view.editor);
    await waitFor(() => expect(view.value()).toBe(FULL));
    expect(view.order).toEqual(["mode plan"]);
    expect(view.onModel).toHaveBeenCalledWith("claude-sonnet-x", "Plan mode");
    expect(notifyError).not.toHaveBeenCalled();
  });

  it("gagal di tugas: mode dan model diserahkan ke penangan", async () => {
    const view = await setup({ onGoal: vi.fn(async () => false) });
    type(view.editor, FULL);
    enter(view.editor);
    await waitFor(() => expect(view.value()).toBe(FULL));
    expect(view.onGoal).toHaveBeenCalledWith({ kind: "set", text: "ship it" }, undefined, "Plan mode, model claude-sonnet-x");
    expect(notifyError).not.toHaveBeenCalled();
  });

  it("antrean menolak mode dan model; isi tetap", async () => {
    const onQueue = vi.fn();
    const view = await setup({ streaming: true, onQueue });
    type(view.editor, "/plan later");
    enter(view.editor);
    await waitFor(() => expect(notifyError).toHaveBeenCalledWith("Mode and model changes can't be added to a queued message. Send it when this answer is done."));
    expect(onQueue).not.toHaveBeenCalled();
    expect(view.order).toEqual([]);
    expect(view.value()).toBe("/plan later");
  });

  it("gabungan yang tidak didukung tidak menerapkan apa pun", async () => {
    const view = await setup();
    type(view.editor, "/plan /bg do it");
    enter(view.editor);
    await waitFor(() => expect(notifyError).toHaveBeenCalledWith("/bg can't be combined with a mode or model. Remove one of them."));
    expect(view.order).toEqual([]);
    expect(view.value()).toBe("/plan /bg do it");
  });
});

describe("argumen wajib", () => {
  it.each([["goal", "What should be finished?"], ["bg", "What should run in the background?"], ["learn", "Folder or web page address"]])("/%s kosong: Send nonaktif dengan placeholder", async (name, placeholder) => {
    const view = await setup();
    type(view.editor, `/${name} `);
    expect(sendButton().disabled).toBe(true);
    expect(view.editor.getAttribute("data-arg-placeholder")).toBe(placeholder);
    enter(view.editor);
    expect(view.order).toEqual([]);
    expect(view.value()).toBe(`/${name} `);
    type(view.editor, `/${name} something`);
    expect(sendButton().disabled).toBe(false);
    expect(view.editor.hasAttribute("data-arg-placeholder")).toBe(false);
  });

  it("/goal clear tetap berlaku", async () => {
    const view = await setup();
    type(view.editor, "/goal clear");
    enter(view.editor);
    await waitFor(() => expect(view.order).toEqual(['goal {"kind":"clear"}']));
  });
});

describe("keamanan", () => {
  it.each(["/auto", "/model gemini-flash"])("tempel %j tampil sebagai chip sebelum dikirim", async (text) => {
    const view = await setup();
    paste(view.editor, text);
    expect(view.value()).toBe(`${text} `);
    expect(chips(view.editor)).toEqual([text === "/auto" ? "auto" : "model: gemini-flash"]);
    expect(view.order).toEqual([]);
  });

  it("tempel di tengah pesan tidak mengubah setelan", async () => {
    const view = await setup();
    type(view.editor, "hello ");
    paste(view.editor, "/auto");
    expect(chips(view.editor)).toEqual([]);
    enter(view.editor);
    await waitFor(() => expect(view.onSend).toHaveBeenCalled());
    expect(view.order).toEqual(["send"]);
  });

  it("teks dari luar (draf pulih) juga tampil sebagai chip", async () => {
    const view = await setup({ prefill: "/auto" });
    await waitFor(() => expect(chips(view.editor)).toEqual(["auto"]));
    expect(view.order).toEqual([]);
  });

  it("Auto memakai peringatan yang sama dengan pemilih mode; Cancel tidak mengirim apa pun", async () => {
    const view = await setup({}, { warned: false });
    type(view.editor, "/auto do it");
    enter(view.editor);
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Turn on Auto mode?")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(view.order).toEqual([]);
    expect(view.value()).toBe("/auto do it");

    enter(view.editor);
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Turn on Auto" }));
    await waitFor(() => expect(view.order).toEqual(["mode auto", "send"]));
  });

  it("chat Bot: mode terkunci", async () => {
    const view = await setup(
      { modeConversationId: "c1", modelConversationId: undefined },
      { extra: { "GET /api/conversations/c1/mode": { mode: "manual", last_mode: "manual", modes: [] }, "GET /api/conversations": { conversations: [{ id: "c1", title: "T", bot_id: "b1", updated_at: "2026-11-03T00:00:00Z", created_at: "2026-11-03T00:00:00Z" }] }, "GET /api/conversations/c1": { conversation: { id: "c1", title: "T", bot_id: "b1" } } } },
    );
    await waitFor(() => expect(view.calls.some((call) => call.key.startsWith("GET /api/conversations"))).toBe(true));
    type(view.editor, "/plan x");
    enter(view.editor);
    await waitFor(() => expect(notifyError).toHaveBeenCalledWith("Set on the Bot. Change it in Settings > Teams & bots."));
    expect(view.order).toEqual([]);
  });
});

describe("daftar model", () => {
  const options = () => within(screen.getByRole("listbox")).queryAllByRole("option");
  const names = () => options().map((option) => option.querySelector("b")!.textContent);

  it("/model membuka daftar berlogo; memilih menjadi chip", async () => {
    const view = await setup();
    type(view.editor, "/model ");
    await waitFor(() => expect(names()).toEqual(["Auto", "claude-sonnet-x", "gemini-flash"]));
    expect(options()[1]!.querySelector("[data-provider-logo], img, svg")).toBeTruthy();
    fireEvent.click(options()[2]!);
    expect(view.value()).toBe("/model gemini-flash ");
    expect(chips(view.editor)).toEqual(["model: gemini-flash"]);
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(view.order).toEqual([]);
  });

  it("mengetik nama lalu Enter tetap langsung menerapkan seperti dulu", async () => {
    const view = await setup();
    type(view.editor, "/model ");
    await waitFor(() => expect(names()).toHaveLength(3));
    type(view.editor, "/model sonnet");
    enter(view.editor);
    await waitFor(() => expect(view.order).toEqual(["model claude-sonnet-x"]));
    expect(view.onSend).not.toHaveBeenCalled();
  });

  it("di belakang chip lain memilih tanpa mengirim", async () => {
    const view = await setup();
    type(view.editor, "/plan /model son");
    await waitFor(() => expect(names()).toEqual(["claude-sonnet-x"]));
    enter(view.editor);
    expect(view.value()).toBe("/plan /model claude-sonnet-x ");
    expect(view.order).toEqual([]);
  });
});
