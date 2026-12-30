// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ChatComposer } from "@/components/chat-composer";
import { backgroundApi } from "@/lib/bg-command";
import { goalApi } from "@/lib/goal-command";
import { renderWithApp, stubBackend } from "@/test/render";

const remote = vi.hoisted(() => ({ value: false }));
vi.mock("@/lib/api", async (original) => ({ ...(await original<typeof import("@/lib/api")>()), isRemoteBrowser: () => remote.value }));

beforeAll(() => {
  Object.defineProperty(window, "matchMedia", { configurable: true, value: (query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }) });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  remote.value = false;
});

const skill = (name: string, extra: Record<string, unknown> = {}) => ({ name, description: `About ${name}`, enabled: true, tampered: false, ...extra });
const skills = [skill("pdf"), skill("notes"), skill("off", { enabled: false }), skill("broken", { tampered: true })];
const run = vi.fn(async () => undefined);
const handlers = { onSideChat: run, onCompact: run, onModel: run, onLearn: run, onGoal: run, onBackground: run, onMode: run };

async function setup(props: Partial<React.ComponentProps<typeof ChatComposer>> = {}) {
  stubBackend({ "GET /api/skills": { skills } });
  const onDraftChange = vi.fn();
  const onSend = vi.fn(async () => true);
  renderWithApp(<ChatComposer attachments={[]} prefill={null} onSend={onSend} onDraftChange={onDraftChange} {...handlers} {...props} />);
  const editor = await screen.findByRole("textbox");
  editor.focus();
  window.getSelection()!.collapse(editor, 0);
  return { editor, onSend, value: () => onDraftChange.mock.lastCall?.[0] as string };
}

/** Ketik di posisi caret, seperti browser. */
function insert(editor: HTMLElement, text: string) {
  const range = window.getSelection()!.getRangeAt(0);
  range.deleteContents();
  const node = document.createTextNode(text);
  range.insertNode(node);
  window.getSelection()!.collapse(node, text.length);
  fireEvent.input(editor, { inputType: "insertText", data: text });
}

const key = (editor: HTMLElement, name: string) => fireEvent.keyDown(editor, { key: name });
const menu = () => screen.queryByRole("listbox");
const options = () => within(screen.getByRole("listbox")).queryAllByRole("option");
const names = () => options().map((option) => option.querySelector("b")!.textContent);
const option = (name: string) => options().find((item) => item.querySelector("b")!.textContent === name)!;
const chips = (editor: HTMLElement) => [...editor.querySelectorAll("[data-composer-chip]")].map((chip) => chip.getAttribute("data-composer-chip"));
const skillsLoaded = () => waitFor(() => expect(option("pdf")).toBeTruthy());

/** `/` di posisi caret lalu pilih lewat klik. */
async function pick(editor: HTMLElement, name: string) {
  insert(editor, `/${name}`);
  await skillsLoaded().catch(() => undefined);
  await waitFor(() => expect(option(name)).toBeTruthy());
  fireEvent.click(option(name));
}

describe("menu `/` berikon dan berkelompok", () => {
  it("menampilkan kelompok berurutan dengan ikon; skill mati atau berubah tidak ada", async () => {
    const { editor } = await setup();
    insert(editor, "/");
    await skillsLoaded();
    const groups = within(screen.getByRole("listbox")).getAllByRole("group");
    expect(groups.map((group) => document.getElementById(group.getAttribute("aria-labelledby")!)!.textContent)).toEqual([
      "Commands", "Mode & model", "Works", "Skills", "Suggestions",
    ]);
    expect(names()).toEqual(expect.arrayContaining(["goal", "plan", "Add files", "Usage", "Schedule a task", "pdf", "notes"]));
    expect(names()).not.toContain("off");
    expect(names()).not.toContain("broken");
    expect(names()).not.toContain("New document");
    expect(options().every((item) => item.querySelector("svg"))).toBe(true);
  });

  it("mencari nama atau deskripsi tanpa judul kelompok; hasil kosong diberi tahu; Esc menutup", async () => {
    const { editor, onSend } = await setup();
    insert(editor, "/goa");
    expect(names()).toEqual(["goal"]);
    expect(within(screen.getByRole("listbox")).queryByRole("group")).toBeNull();
    insert(editor, "zzz");
    expect(screen.getByText("No command matches")).toBeTruthy();
    key(editor, "Escape");
    expect(menu()).toBeNull();
    key(editor, "Enter");
    await waitFor(() => expect(onSend).toHaveBeenCalledWith("/goazzz"));
  });

  it("tertutup setelah perintah menjadi chip; URL dan path tidak membukanya", async () => {
    const { editor } = await setup();
    insert(editor, "/goal");
    expect(menu()).toBeTruthy();
    insert(editor, " ");
    expect(chips(editor)).toEqual(["/goal "]);
    expect(menu()).toBeNull();
    for (const text of ["see https://x.com/", "/home/user"]) {
      insert(editor, text);
      expect(menu()).toBeNull();
      insert(editor, " ");
    }
  });

  it("di tengah pesan hanya skill; kata cari hanya sampai caret", async () => {
    const { editor, value } = await setup();
    insert(editor, "please use /");
    await skillsLoaded();
    expect(names()).toEqual(["pdf", "notes"]);
    insert(editor, "pd");
    key(editor, "Tab");
    expect(chips(editor)).toEqual(["/pdf "]);
    expect(value()).toBe("please use /pdf ");
    expect(menu()).toBeNull();
  });
});

describe("posisi menu", () => {
  /** Kotak komposer setinggi 120 px dengan atas di `top`, pada jendela setinggi 768 px. */
  const openAt = async (top: number) => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(() => ({ top, bottom: top + 120 }) as DOMRect);
    const { editor } = await setup();
    insert(editor, "/");
    const list = screen.getByRole("listbox");
    return { list, panel: list.parentElement! };
  };

  it("di atas komposer bila muat, tinggi daftar paling banyak 264 px", async () => {
    const { list, panel } = await openAt(600);
    expect(panel.dataset.side).toBe("top");
    expect(list.style.maxHeight).toBe("264px");
  });

  it("ke bawah bila ruang di bawah lebih besar", async () => {
    const { list, panel } = await openAt(150);
    expect(panel.dataset.side).toBe("bottom");
    expect(list.style.maxHeight).toBe("264px");
  });

  it("tinggi daftar dibatasi ruang yang ada", async () => {
    const { list, panel } = await openAt(400);
    expect(panel.dataset.side).toBe("top");
    expect(list.style.maxHeight).toBe("264px");
    cleanup();
    vi.restoreAllMocks();
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 420 });
    const short = await openAt(200);
    expect(short.panel.dataset.side).toBe("top");
    expect(short.list.style.maxHeight).toBe("192px");
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 768 });
  });
});

describe("skill sebagai chip", () => {
  it("boleh beberapa, tidak ganda, panah melewati yang redup", async () => {
    const { editor, value } = await setup();
    await pick(editor, "pdf");
    insert(editor, "and /");
    await waitFor(() => expect(option("pdf").getAttribute("aria-disabled")).toBe("true"));
    expect(option("pdf").textContent).toContain("Already added");
    expect(option("notes").getAttribute("aria-selected")).toBe("true");
    key(editor, "ArrowDown");
    expect(option("notes").getAttribute("aria-selected")).toBe("true");
    key(editor, "Enter");
    expect(value()).toBe("/pdf and /notes ");
    expect(chips(editor)).toEqual(["/pdf ", "/notes "]);
    expect(editor.querySelector("[data-composer-chip]")!.textContent).toBe("Skill: pdf");
  });

  it("Backspace menghapus satu chip utuh", async () => {
    const { editor, value } = await setup();
    await pick(editor, "pdf");
    await pick(editor, "notes");
    key(editor, "Backspace");
    expect(value()).toBe("/pdf ");
    expect(chips(editor)).toEqual(["/pdf "]);
  });

  it("redup dengan alasan bila pesan memakai /compact, dan /compact redup bila ada skill", async () => {
    const { editor } = await setup();
    insert(editor, "/compact ");
    insert(editor, "/");
    await skillsLoaded();
    expect(option("pdf").getAttribute("aria-disabled")).toBe("true");
    expect(option("pdf").textContent).toContain("Not available with /compact");
    fireEvent.click(option("pdf"));
    expect(chips(editor)).toEqual(["/compact "]);
  });

  it("Enter dan Tab saat semua baris redup tidak melakukan apa-apa; menu tetap terbuka", async () => {
    const { editor, onSend, value } = await setup();
    insert(editor, "/learn ");
    insert(editor, "/pd"); // 38.2b2: mode dan model tetap aktif, jadi saring ke skill yang redup
    await skillsLoaded();
    for (const name of ["Enter", "Tab"]) expect(fireEvent.keyDown(editor, { key: name })).toBe(false);
    expect(menu()).toBeTruthy();
    expect(onSend).not.toHaveBeenCalled();
    expect(handlers.onLearn).not.toHaveBeenCalled();
    expect(value()).toBe("/learn /pd");
  });

  it("perintah redup bila skill sudah dipilih", async () => {
    const { editor } = await setup();
    insert(editor, "x ");
    await pick(editor, "pdf");
    window.getSelection()!.collapse(editor, 0);
    insert(editor, "/");
    expect(option("compact").textContent).toContain("Not available with /pdf");
    expect(option("goal").getAttribute("aria-disabled")).toBeNull();
  });

  it("web remote: skill ada, perintah disembunyikan", async () => {
    remote.value = true;
    const { editor } = await setup();
    insert(editor, "/");
    await skillsLoaded();
    expect(names()).toContain("pdf");
    expect(names()).not.toContain("goal");
    expect(names()).not.toContain("Usage");
  });
});

describe("mengirim skill", () => {
  it("mengirim nama lewat `skills`; teksnya nama tanpa garis miring", async () => {
    const { editor, onSend } = await setup();
    insert(editor, "Use ");
    await pick(editor, "pdf");
    insert(editor, "then ");
    await pick(editor, "notes");
    key(editor, "Enter");
    await waitFor(() => expect(onSend).toHaveBeenCalledWith("Use pdf then notes", { names: ["pdf", "notes"], draft: "Use /pdf then /notes " }));
  });

  it("/goal membawa skill; ditolak server: draf kembali", async () => {
    const onGoal = vi.fn(async () => false);
    const { editor, value } = await setup({ onGoal });
    insert(editor, "/goal ship with ");
    await pick(editor, "pdf");
    key(editor, "Enter");
    await waitFor(() => expect(onGoal).toHaveBeenCalledWith({ kind: "set", text: "ship with pdf" }, ["pdf"]));
    await waitFor(() => expect(value()).toBe("/goal ship with /pdf "));
  });

  it("/bg membawa skill", async () => {
    const onBackground = vi.fn(async () => true);
    const { editor } = await setup({ onBackground });
    insert(editor, "/bg read ");
    await pick(editor, "pdf");
    key(editor, "Enter");
    await waitFor(() => expect(onBackground).toHaveBeenCalledWith("read pdf", ["pdf"]));
  });

  it("/bg ditolak server: draf kembali", async () => {
    const onBackground = vi.fn(async () => false);
    const { editor, value } = await setup({ onBackground });
    insert(editor, "/bg read ");
    await pick(editor, "pdf");
    key(editor, "Enter");
    await waitFor(() => expect(onBackground).toHaveBeenCalledWith("read pdf", ["pdf"]));
    await waitFor(() => expect(value()).toBe("/bg read /pdf "));
  });

  it("saat agent bekerja: tidak diantre dan draf tetap", async () => {
    const onQueue = vi.fn();
    const { editor, onSend, value } = await setup({ onQueue, streaming: true, steering: true });
    insert(editor, "with ");
    await pick(editor, "pdf");
    key(editor, "Enter");
    expect(onQueue).not.toHaveBeenCalled();
    expect(onSend).not.toHaveBeenCalled();
    expect(value()).toBe("with /pdf ");
  });
});

describe("skill di badan permintaan", () => {
  it("PUT goal dan POST background membawa `skills`", async () => {
    const calls = stubBackend({ "PUT /api/conversations/c1/goal": { goal: null }, "POST /api/background": {} });
    await goalApi.set("c1", "ship", ["pdf"]);
    await backgroundApi.start("read", null, ["pdf"]);
    expect(calls.map((call) => call.body)).toEqual([{ text: "ship", skills: ["pdf"] }, { instruction: "read", skills: ["pdf"] }]);
  });
});
