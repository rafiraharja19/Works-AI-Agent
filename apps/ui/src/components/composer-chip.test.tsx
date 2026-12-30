// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ChatComposer } from "@/components/chat-composer";
import { availableCommands, composerChip } from "@/lib/composer-commands";
import { renderWithApp } from "@/test/render";

const remote = vi.hoisted(() => ({ value: false }));
vi.mock("@/lib/api", async (original) => ({ ...(await original<typeof import("@/lib/api")>()), isRemoteBrowser: () => remote.value }));

beforeAll(() => {
  Object.defineProperty(window, "matchMedia", { configurable: true, value: (query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }) });
});
afterEach(() => {
  cleanup();
  remote.value = false;
});

const run = vi.fn(async () => undefined);
const handlers = { onSideChat: run, onCompact: run, onModel: run, onLearn: run, onGoal: run, onBackground: run, onMode: run };
const commands = availableCommands(
  { btw: run, compact: run, model: run, learn: run, goal: run, bg: run, plan: run, manual: run, auto: run },
  { plugins: [{ command: "/notes:weekly", description: "Write the weekly note" }] },
);

describe("composerChip: hanya posisi yang dijalankan parser", () => {
  const at = (text: string) => {
    const chip = composerChip(text, commands);
    return chip ? [chip.command.name, chip.start, chip.end] : null;
  };
  it("mengambil nama di awal pesan beserta satu spasi", () => {
    expect(at("/goal ")).toEqual(["/goal", 0, 6]);
    expect(at("/GOAL fix tests")).toEqual(["/goal", 0, 6]);
    expect(at("\n /bg do it")).toEqual(["/bg", 2, 6]);
    expect(at("/learn\nfolder")).toEqual(["/learn", 0, 6]);
    expect(at("/notes:weekly x")).toEqual(["/notes:weekly", 0, 14]);
    expect(at("/plan ")).toEqual(["/plan", 0, 6]);
    expect(at("/plan now")).toEqual(["/plan", 0, 6]); // 38.2b2: mode boleh diikuti teks
  });
  it.each(["/goal", "/goals x", "/nothing x", "say /goal x", "/goal/file x", "https://x.com/goal x", "/btw hi", "Remind me ", ""])("teks biasa: %j", (text) => {
    expect(at(text)).toBeNull();
  });
});

async function setup(props: Partial<React.ComponentProps<typeof ChatComposer>> = {}) {
  const onDraftChange = vi.fn();
  const onSend = vi.fn(async () => true);
  const view = renderWithApp(<ChatComposer attachments={[]} prefill={null} onSend={onSend} onDraftChange={onDraftChange} {...handlers} {...props} />);
  const editor = await screen.findByRole("textbox");
  editor.focus();
  return { ...view, editor, onDraftChange, onSend, value: () => onDraftChange.mock.lastCall?.[0] as string };
}

const chipOf = (editor: HTMLElement) => editor.querySelector<HTMLElement>("[data-composer-chip]");

/** Ketik ala browser: isi seluruh editor diganti lalu caret di ujung. */
function type(editor: HTMLElement, text: string) {
  editor.textContent = text;
  setSelection(editor, text.length);
  fireEvent.input(editor, { inputType: "insertText", data: text.slice(-1) });
}

/** Titik DOM untuk offset di nilai draf (chip = panjang sumbernya, atomik). */
function point(editor: HTMLElement, offset: number): [Node, number] {
  let rest = offset;
  const nodes = [...editor.childNodes];
  for (let i = 0; i < nodes.length; i += 1) {
    const node = nodes[i]!;
    if (node instanceof HTMLElement && node.dataset.composerChip !== undefined) {
      if (rest === 0) return [editor, i];
      rest -= node.dataset.composerChip.length;
      if (rest <= 0 && nodes[i + 1]?.nodeType !== Node.TEXT_NODE) return [editor, i + 1];
      continue;
    }
    const text = node.nodeType === Node.TEXT_NODE ? (node as Text) : (node.firstChild as Text | null);
    if (!text) continue;
    if (rest <= text.data.length) return [text, rest];
    rest -= text.data.length;
  }
  return [editor, nodes.length];
}

function setSelection(editor: HTMLElement, start: number, end = start) {
  window.getSelection()!.setBaseAndExtent(...point(editor, start), ...point(editor, end));
}

function selected(editor: HTMLElement): [number, number] {
  const range = window.getSelection()!.getRangeAt(0);
  const offset = (node: Node, at: number) => {
    const before = document.createRange();
    before.setStart(editor, 0);
    before.setEnd(node, at);
    const fragment = before.cloneContents();
    fragment.querySelectorAll<HTMLElement>("[data-composer-chip]").forEach((chip) => chip.replaceWith(chip.dataset.composerChip!));
    return fragment.textContent!.length;
  };
  return [offset(range.startContainer, range.startOffset), offset(range.endContainer, range.endOffset)];
}

function clipboard(text = "", html = "") {
  const data: Record<string, string> = { "text/plain": text, "text/html": html };
  return { data, getData: (kind: string) => data[kind] ?? "", setData: (kind: string, value: string) => void (data[kind] = value), items: [] };
}

describe("chip perintah di editor", () => {
  it("menjadi chip saat spasi diketik; nilai draf tetap teks", async () => {
    const { editor, value } = await setup();
    type(editor, "/goal");
    expect(chipOf(editor)).toBeNull();
    type(editor, "/goal ");
    const chip = chipOf(editor)!;
    expect(chip.getAttribute("contenteditable")).toBe("false");
    expect(chip.textContent).toBe("Command: goal");
    expect(chip.querySelector("svg")).toBeTruthy();
    expect(value()).toBe("/goal ");
    expect(selected(editor)).toEqual([6, 6]);
  });

  it.each(["/nothing ", "/home/user/a.txt ", "see https://x.com/goal ", "say /goal "])("tetap teks: %j", async (text) => {
    const { editor, value } = await setup();
    type(editor, text);
    expect(chipOf(editor)).toBeNull();
    expect(value()).toBe(text);
  });

  it("tanpa penangan, di web remote, atau saat menjawab kartu: tetap teks", async () => {
    for (const props of [{ onGoal: undefined }, { answerTarget: { onAnswer: run, placeholder: "Answer" } }]) {
      const { editor, unmount } = await setup(props);
      type(editor, "/goal ");
      expect(chipOf(editor)).toBeNull();
      unmount();
    }
    remote.value = true;
    const { editor } = await setup();
    type(editor, "/goal ");
    expect(chipOf(editor)).toBeNull();
  });

  it("draf yang dipulihkan langsung menjadi chip, argumen dan link utuh", async () => {
    const { editor } = await setup({ initialDraft: "/goal ship https://example.com now" });
    expect(chipOf(editor)).toBeTruthy();
    expect(editor.querySelector("[data-composer-link]")?.textContent).toBe("https://example.com");
  });

  it("perintah mode dari menu menjadi chip dan tetap chip bila diikuti teks", async () => {
    const { editor, value } = await setup();
    type(editor, "/aut");
    fireEvent.keyDown(editor, { key: "Enter" });
    await waitFor(() => expect(chipOf(editor)).toBeTruthy());
    expect(value()).toBe("/auto ");
    type(editor, "/auto now");
    expect(chipOf(editor)).toBeTruthy(); // 38.2b2: teks sesudah mode adalah pesannya
    expect(value()).toBe("/auto now");
  });

  it("Backspace di belakang chip dan Delete di depannya menghapus sekali; urungkan dan ulangi", async () => {
    const { editor, value } = await setup({ initialDraft: "/goal fix" });
    setSelection(editor, 6);
    fireEvent.keyDown(editor, { key: "Backspace" });
    expect(value()).toBe("fix");
    expect(chipOf(editor)).toBeNull();
    expect(selected(editor)).toEqual([0, 0]);
    fireEvent.keyDown(editor, { key: "z", ctrlKey: true });
    expect(value()).toBe("/goal fix");
    expect(chipOf(editor)).toBeTruthy();
    fireEvent.keyDown(editor, { key: "y", ctrlKey: true });
    expect(value()).toBe("fix");
    fireEvent.keyDown(editor, { key: "z", ctrlKey: true });
    setSelection(editor, 0);
    fireEvent.keyDown(editor, { key: "Delete" });
    expect(value()).toBe("fix");
  });

  it("Backspace di tengah atau akhir argumen dibiarkan ke browser", async () => {
    const { editor } = await setup({ initialDraft: "/goal fix" });
    for (const caret of [7, 9]) {
      setSelection(editor, caret);
      expect(fireEvent.keyDown(editor, { key: "Backspace" })).toBe(true);
    }
  });

  it("panah melewati chip sekali; Shift+panah memilihnya utuh", async () => {
    const { editor } = await setup({ initialDraft: "/goal fix" });
    setSelection(editor, 6);
    fireEvent.keyDown(editor, { key: "ArrowLeft" });
    expect(selected(editor)).toEqual([0, 0]);
    fireEvent.keyDown(editor, { key: "ArrowRight" });
    expect(selected(editor)).toEqual([6, 6]);
    fireEvent.keyDown(editor, { key: "ArrowLeft", shiftKey: true });
    expect(selected(editor)).toEqual([0, 6]);
    setSelection(editor, 0);
    fireEvent.keyDown(editor, { key: "ArrowRight", shiftKey: true });
    expect(selected(editor)).toEqual([0, 6]);
  });

  it("klik memilih chip utuh; salin, potong, dan seret menghasilkan teks perintah", async () => {
    const { editor, value } = await setup({ initialDraft: "/goal fix" });
    fireEvent.click(chipOf(editor)!.querySelector("[data-composer-chip-name]")!);
    expect(selected(editor)).toEqual([0, 6]);
    const copy = clipboard();
    fireEvent.copy(editor, { clipboardData: copy });
    expect(copy.data["text/plain"]).toBe("/goal ");
    const drag = clipboard();
    fireEvent.dragStart(editor, { dataTransfer: drag });
    expect(drag.data["text/plain"]).toBe("/goal ");
    setSelection(editor, 0, 9);
    const cut = clipboard();
    fireEvent.cut(editor, { clipboardData: cut });
    expect(cut.data["text/plain"]).toBe("/goal fix");
    expect(value()).toBe("");
  });

  it("pilih semua lalu hapus mengosongkan kolom", async () => {
    const { editor, value } = await setup({ initialDraft: "/goal fix" });
    setSelection(editor, 0, 9);
    fireEvent.keyDown(editor, { key: "Backspace" });
    expect(value()).toBe("");
    expect(chipOf(editor)).toBeNull();
  });

  it("tempel teks, HTML, dan beberapa baris di samping chip", async () => {
    const { editor, value } = await setup({ initialDraft: "/goal " });
    setSelection(editor, 6);
    fireEvent.paste(editor, { clipboardData: clipboard("one\r\ntwo", "<b>one</b><br>two") });
    expect(value()).toBe("/goal one\ntwo");
    expect(chipOf(editor)).toBeTruthy();
    expect(editor.querySelector("b")).toBeNull();
    setSelection(editor, 0, 13);
    fireEvent.paste(editor, { clipboardData: clipboard("/bg run") });
    expect(value()).toBe("/bg run");
    expect(chipOf(editor)?.textContent).toBe("Command: bg");
  });

  it("IME di samping chip tidak membangun ulang DOM sampai komposisi selesai", async () => {
    const { editor, value } = await setup({ initialDraft: "/goal " });
    const chip = chipOf(editor);
    fireEvent.compositionStart(editor);
    const node = document.createTextNode("に");
    editor.insertBefore(node, chip!.nextSibling);
    fireEvent.input(editor, { inputType: "insertCompositionText", isComposing: true });
    expect(chipOf(editor)).toBe(chip);
    expect(value()).toBe("/goal ");
    node.data = "日本";
    fireEvent.compositionEnd(editor);
    expect(value()).toBe("/goal 日本");
    expect(chipOf(editor)).toBeTruthy();
  });

  it("daftar otomatis dan tingkatnya tetap bekerja di bawah chip", async () => {
    const { editor, value } = await setup({ initialDraft: "/goal plan\n- one" });
    setSelection(editor, 16);
    fireEvent.keyDown(editor, { key: "Enter", shiftKey: true });
    expect(value()).toBe("/goal plan\n- one\n- ");
    fireEvent.keyDown(editor, { key: "Tab" });
    expect(value()).toBe("/goal plan\n- one\n   - ");
    expect(chipOf(editor)).toBeTruthy();
  });

  it("dua panel: chip dan hapus hanya berlaku di kolomnya sendiri", async () => {
    renderWithApp(
      <>
        <ChatComposer attachments={[]} prefill={null} onSend={vi.fn(async () => true)} initialDraft="/goal a" {...handlers} />
        <ChatComposer attachments={[]} prefill={null} onSend={vi.fn(async () => true)} initialDraft="/goal b" {...handlers} />
      </>,
    );
    const [first, second] = await screen.findAllByRole("textbox");
    second!.focus();
    setSelection(second!, 6);
    fireEvent.keyDown(second!, { key: "Backspace" });
    expect(chipOf(first!)).toBeTruthy();
    expect(chipOf(second!)).toBeNull();
    expect(second!.textContent).toBe("b");
  });

  it("chip menjaga komposer tetap terbuka setelah fokus pergi", async () => {
    const { editor, container } = await setup({ initialDraft: "/goal " });
    fireEvent.blur(editor);
    expect(container.querySelector("[data-composer-state]")?.getAttribute("data-composer-state")).toBe("open");
  });

  it("mengirim teks perintah ke penangan yang sama", async () => {
    const onGoal = vi.fn(async () => undefined);
    const { editor } = await setup({ initialDraft: "/goal fix tests", onGoal });
    fireEvent.keyDown(editor, { key: "Enter" });
    await waitFor(() => expect(onGoal).toHaveBeenCalledWith({ kind: "set", text: "fix tests" }));
  });
});
