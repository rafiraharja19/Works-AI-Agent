// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { QuestionCard } from "@/components/question-card/question-card";
import { sanitizeAskUserQuestions, type AskUserQuestionAnswerInput, type AskUserQuestionItem } from "@/lib/chat-sse";
import { pickChoices } from "@/lib/inbox-question";

const card: AskUserQuestionItem = {
  kind: "approval",
  header: "Approval",
  question: "Allow Works to do this?\nRead a file outside your allowed folders",
  multiSelect: false,
  tool: "outside_access",
  target: "C:\\Luar\\a.txt",
  desktop_only: true,
  options: [
    { id: "approve", label: "Allow once", tone: "primary" },
    { id: "approve_session", label: "Allow for this chat", tone: "neutral" },
    { id: "deny", label: "Deny", tone: "neutral" },
  ],
};

const submitter = () => vi.fn(async (_answers: AskUserQuestionAnswerInput[]) => true);
const bridge = (approveCard: unknown) => ((window as unknown as { works: unknown }).works = { desktop: { approveCard } });
// "Allow for this chat" ditahan sampai aturan kartu selesai diperiksa (rule-panel), jadi tunggu tombolnya aktif.
const click = async (name: RegExp) => {
  await waitFor(() => expect((screen.getByRole("radio", { name }) as HTMLButtonElement).disabled).toBe(false));
  await act(async () => void fireEvent.click(screen.getByRole("radio", { name })));
};
const mount = (onSubmit = submitter()) => {
  render(<QuestionCard questions={[card]} pendingId="p-1" onSubmit={onSubmit} />);
  return onSubmit;
};

afterEach(() => {
  cleanup();
  delete (window as unknown as { works?: unknown }).works;
});

describe("kartu akses di luar folder (paket B)", () => {
  it("menyetujui: dialog komputer dulu, baru jawaban dikirim; lingkup mengikuti tombol", async () => {
    for (const [name, scope] of [[/Allow once/, "once"], [/Allow for this chat/, "session"]] as const) {
      const order: string[] = [];
      const approveCard = vi.fn(async () => (order.push("dialog"), { ok: true }));
      bridge(approveCard);
      const onSubmit = mount(vi.fn(async () => (order.push("jawaban"), true)));
      await click(name);
      expect(approveCard).toHaveBeenCalledWith({ pendingId: "p-1", scope });
      expect(order).toEqual(["dialog", "jawaban"]);
      expect(onSubmit).toHaveBeenCalledTimes(1);
      cleanup();
    }
  });

  it("batal di dialog: tidak ada jawaban, kartu tetap bisa dijawab, tanpa galat", async () => {
    bridge(vi.fn(async () => ({ cancelled: true })));
    const onSubmit = mount();
    await click(/Allow once/);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
    expect((screen.getByRole("radio", { name: /Allow once/ }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("galat dialog tampil, jawaban tidak dikirim", async () => {
    bridge(vi.fn(async () => ({ error: { code: "folder_changed", message: "The files changed while the dialog was open." } })));
    const onSubmit = mount();
    await click(/Allow once/);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain("The files changed while the dialog was open.");
  });

  it("menolak tidak memanggil dialog", async () => {
    const approveCard = vi.fn();
    bridge(approveCard);
    const onSubmit = mount();
    await click(/Deny/);
    expect(approveCard).not.toHaveBeenCalled();
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("tanpa jembatan desktop: hanya Deny, dengan penjelasan; Ctrl+Enter tidak menjawab", async () => {
    const onSubmit = mount();
    expect(screen.getByText("Approve this on your computer.")).toBeTruthy();
    expect(screen.queryByText("Allow once")).toBeNull();
    expect(screen.queryByText("Allow for this chat")).toBeNull();
    await act(async () => void fireEvent.keyDown(document.querySelector("[data-question-card]")!, { key: "Enter", ctrlKey: true }));
    expect(onSubmit).not.toHaveBeenCalled();
    await click(/Deny/);
    expect(onSubmit).toHaveBeenCalledWith([{ question: card.question, selected: ["deny"], other_text: null }]);
  });

  it("desktop_only selamat dari pembersih (muat ulang), dan Inbox hanya menawarkan Deny", () => {
    expect(sanitizeAskUserQuestions([card])[0]!.desktop_only).toBe(true);
    const choices = pickChoices({ pending_question: { id: "p-1", questions: [card] } });
    expect(choices?.options.map((option) => option.label)).toEqual(["Deny"]);
  });
});
