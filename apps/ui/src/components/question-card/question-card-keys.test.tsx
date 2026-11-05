// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ChatComposer } from "@/components/chat-composer";
import { ChatDock } from "@/components/chat-dock";
import { DockHint } from "@/components/dock-hint";
import { ArrowUp } from "lucide-react";
import { QuestionCard } from "@/components/question-card/question-card";
import type { AskUserQuestionAnswerInput, AskUserQuestionItem } from "@/lib/chat-sse";
import { renderWithApp } from "@/test/render";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView = vi.fn();
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }),
  });
});

afterEach(cleanup);

const submitter = () => vi.fn(async (_answers: AskUserQuestionAnswerInput[]) => true);

const choice = (extra: Partial<AskUserQuestionItem> = {}): AskUserQuestionItem => ({
  header: "Approach",
  question: "Which approach?",
  multiSelect: false,
  options: [{ label: "Alpha" }, { label: "Beta" }, { label: "Gamma" }],
  ...extra,
});

describe("QuestionCard: papan ketik dan fokus (16c)", () => {
  it("fokus ke opsi pertama saat muncul dan kartu digulir ke tampilan", async () => {
    render(<QuestionCard questions={[choice()]} onSubmit={submitter()} onClose={vi.fn()} />);
    await waitFor(() => expect(document.activeElement).toBe(screen.getAllByRole("radio")[0]));
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
  });

  it("tidak merebut fokus bila composer sedang diketik", async () => {
    const input = document.createElement("div");
    input.setAttribute("data-composer-input", "");
    input.setAttribute("contenteditable", "true");
    input.textContent = "sedang mengetik";
    document.body.appendChild(input);
    input.focus();
    render(<QuestionCard questions={[choice()]} onSubmit={submitter()} onClose={vi.fn()} />);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(document.activeElement).toBe(input);
    input.remove();
  });

  it("roving tabindex: hanya satu opsi di urutan tab; panah memindahkan fokus", async () => {
    render(<QuestionCard questions={[choice()]} onSubmit={submitter()} onClose={vi.fn()} />);
    const radios = screen.getAllByRole("radio");
    await waitFor(() => expect(document.activeElement).toBe(radios[0]));
    expect(radios.map((radio) => radio.getAttribute("tabindex"))).toEqual(["0", "-1", "-1", "-1"]);
    fireEvent.keyDown(radios[0]!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(radios[1]);
    expect(radios.map((radio) => radio.getAttribute("tabindex"))).toEqual(["-1", "0", "-1", "-1"]);
    fireEvent.keyDown(radios[1]!, { key: "ArrowUp" });
    expect(document.activeElement).toBe(radios[0]);
  });

  it("Ctrl+Enter mengirim pilihan yang sedang dipilih; role=group dengan nama dari pertanyaan", async () => {
    const onSubmit = submitter();
    render(<QuestionCard questions={[choice()]} onSubmit={onSubmit} onClose={vi.fn()} />);
    expect(screen.getByRole("group", { name: "Which approach?" })).toBeTruthy();
    fireEvent.click(screen.getAllByRole("radio")[2]!);
    fireEvent.keyDown(document.querySelector("[data-question-card]")!, { key: "Enter", ctrlKey: true });
    expect(onSubmit.mock.calls[0]![0][0].selected).toEqual(["Gamma"]);
  });
});

describe("jawaban bebas lewat composer (16d)", () => {
  it("Other memindahkan fokus ke composer dan tidak membuka kotak input kedua", () => {
    const onOther = vi.fn();
    render(<QuestionCard questions={[choice()]} composerAnswers onOther={onOther} onSubmit={submitter()} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("radio", { name: /Other/ }));
    expect(onOther).toHaveBeenCalled();
    expect(screen.queryByPlaceholderText("Type your answer…")).toBeNull();
  });

  async function composer(answerTarget: { onAnswer: (text: string) => void; placeholder: string }) {
    const onSend = vi.fn(async () => true);
    renderWithApp(<ChatComposer answerTarget={answerTarget} attachments={[]} prefill={null} onSend={onSend} />);
    return { onSend, editor: await screen.findByRole("textbox") };
  }
  const type = (editor: HTMLElement, text: string) => {
    editor.textContent = text;
    fireEvent.input(editor);
  };

  it("composer memakai placeholder jawaban dan mengirim teks sebagai jawaban, bukan pesan", async () => {
    const onAnswer = vi.fn();
    const { onSend, editor } = await composer({ onAnswer, placeholder: "Type your own answer" });
    expect(editor.getAttribute("aria-label")).toBe("Type your own answer");
    type(editor, "pakai cara lain");
    fireEvent.keyDown(editor, { key: "Enter" });
    await waitFor(() => expect(onAnswer).toHaveBeenCalledWith("pakai cara lain"));
    expect(onSend).not.toHaveBeenCalled();
  });
});

describe("chip menunggu di dock (K1)", () => {
  it("tampil bila kartu di luar layar dan memanggil handler", async () => {
    const onWaiting = vi.fn();
    renderWithApp(
      <ChatDock showJump={false} onJump={() => undefined} queued={[]} onDequeue={() => undefined} hint={<DockHint icon={ArrowUp} text="Waiting for your answer to continue" />} onHintClick={onWaiting}>
        <p>x</p>
      </ChatDock>,
    );
    fireEvent.click(await screen.findByRole("button", { name: /Waiting for your answer/ }));
    expect(onWaiting).toHaveBeenCalled();
  });

  it("tidak tampil bila tidak menunggu", async () => {
    renderWithApp(
      <ChatDock showJump={false} onJump={() => undefined} queued={[]} onDequeue={() => undefined}>
        <p>x</p>
      </ChatDock>,
    );
    await screen.findByText("x");
    expect(screen.queryByText(/Waiting for your answer/)).toBeNull();
  });
});
