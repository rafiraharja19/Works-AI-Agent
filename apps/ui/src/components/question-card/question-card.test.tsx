// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { QuestionAnswered, QuestionCancelled, QuestionCard } from "@/components/question-card/question-card";
import { approvalTitle, cardKind, formatCountdown, remainingSeconds } from "@/components/question-card/card-utils";
import { sanitizeAskUserQuestions, type AskUserQuestionAnswerInput, type AskUserQuestionItem } from "@/lib/chat-sse";

const submitter = () => vi.fn(async (_answers: AskUserQuestionAnswerInput[]) => true);

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const CODE = ["def hitung():", "    for i in range(3):", "        print(i)", ""].join("\n");

const approval = (extra: Partial<AskUserQuestionItem> = {}): AskUserQuestionItem => ({
  kind: "approval",
  header: "Approval",
  question: "Allow Works to do this?\nRun a command",
  multiSelect: false,
  tool: "run_shell",
  target: "npm test",
  reason: "Works wants to run something on your computer.",
  detail: { type: "command", text: CODE },
  options: [
    { id: "approve", label: "Allow once", tone: "primary" },
    { id: "approve_session", label: "Allow for this chat", tone: "neutral" },
    { id: "deny", label: "Deny", tone: "neutral" },
  ],
  ...extra,
});

const choice = (extra: Partial<AskUserQuestionItem> = {}): AskUserQuestionItem => ({
  header: "Approach",
  question: "Which approach?",
  multiSelect: false,
  options: [
    { id: "opt-1", label: "Split by report type" },
    { id: "opt-2", label: "One long report" },
    { id: "opt-3", label: "Per team" },
  ],
  ...extra,
});

describe("QuestionCard: kartu izin (K2)", () => {
  it("7.3: header 13px dengan ikon terminal, deskripsi, dan blok perintah bernomor baris (bukan Shield)", () => {
    render(<QuestionCard questions={[approval()]} onSubmit={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText("Run command")).toBeTruthy();
    expect(screen.getByText("Works wants to run something on your computer.")).toBeTruthy();
    const block = document.querySelector("[data-detail]") as HTMLElement;
    expect(block.textContent).toContain("for i in range(3):");
    expect(block.textContent).toContain("3 lines");
    expect(document.querySelector("[data-question-card]")?.getAttribute("data-kind")).toBe("approval");
    expect(document.querySelector("[data-question-card] svg.lucide-terminal")).toBeTruthy();
    expect(document.querySelector("[data-question-card] svg.lucide-shield")).toBeNull();
  });

  it("7.3: edit file = ikon file-diff, path di header, diff berwarna dengan hitungan +N −M", () => {
    const diff = ["--- a/x.ts", "+++ b/x.ts", "@@ -20,3 +20,4 @@", " if (!v) return null", "-  return a(v)", "+  return a(v, {", "+    in: tz,", "+  })", ""].join("\n");
    render(<QuestionCard questions={[approval({ tool: "edit_file", target: "src/x.ts", diff, detail: { type: "diff", text: diff } })]} onSubmit={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText("Edit file")).toBeTruthy();
    expect(screen.getByText("src/x.ts")).toBeTruthy();
    expect(document.querySelector("svg.lucide-file-diff")).toBeTruthy();
    expect(screen.getByText("+3 −1 lines")).toBeTruthy();
    expect(document.querySelectorAll("[data-detail] [data-diff-line=add]").length).toBe(3);
    expect(document.querySelectorAll("[data-detail] [data-diff-line=remove]").length).toBe(1);
    // 9.9a-m: dua kolom nomor (lama + baru), kolom tanda, nomor selalu tampil
    const first = document.querySelector("[data-detail] [data-line]")!;
    expect([first.querySelector("[data-old-no]")?.textContent, first.querySelector("[data-new-no]")?.textContent]).toEqual(["20", "20"]);
    expect(document.querySelector("[data-detail] [data-diff-line=add] [data-diff-sign]")?.textContent).toBe("+");
  });

  it("jawaban mengirim id opsi dan label yang diganti tidak mengubahnya; tanpa Skip dan tanpa tombol tutup", async () => {
    const onSubmit = submitter();
    render(
      <QuestionCard
        questions={[approval({ options: [{ id: "approve", label: "Izinkan sekali", tone: "primary" }, { id: "deny", label: "Tolak" }] })]}
        onSubmit={onSubmit}
        onClose={vi.fn()}
      />,
    );
    expect(screen.queryByRole("button", { name: /Skip/ })).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: /Izinkan sekali/ }));
    await Promise.resolve();
    expect(onSubmit).toHaveBeenCalledWith([{ question: "Allow Works to do this?\nRun a command", selected: ["approve"], other_text: null }]);
  });

  it("angka 1-3 memilih opsi izin langsung", () => {
    const onSubmit = submitter();
    render(<QuestionCard questions={[approval()]} onSubmit={onSubmit} onClose={vi.fn()} />);
    fireEvent.keyDown(document.querySelector("[data-question-card]")!, { key: "3" });
    expect(onSubmit.mock.calls[0]![0][0].selected).toEqual(["deny"]);
  });

  it("7.3: blok perintah menggulir (max-h 128 px), opsi tidak; perintah panjang punya jumlah baris", () => {
    const long = Array.from({ length: 25 }, (_, i) => `echo ${i}`).join("\n");
    render(<QuestionCard questions={[approval({ detail: { type: "command", text: long } })]} onSubmit={vi.fn()} onClose={vi.fn()} />);
    const view = document.querySelector<HTMLElement>("[data-detail] [data-code-view]")!;
    expect(view.style.maxHeight).toBe("128px");
    expect(view.textContent).toContain("echo 24");
    expect(view.querySelector("[data-line=\"25\"] [data-line-number]")?.textContent).toBe("25"); // nomor selalu tampil di kartu izin
    expect(screen.getByText("25 lines")).toBeTruthy();
    expect(document.querySelector("[data-options]")?.closest("[data-detail]")).toBeNull();
  });

  it("N14b-34: Copy menyalin isi detail", () => {
    const writeText = vi.fn();
    Object.assign(navigator, { clipboard: { writeText } });
    render(<QuestionCard questions={[approval({ detail: { type: "text", text: "npm test" } })]} onSubmit={vi.fn()} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    expect(writeText).toHaveBeenCalledWith("npm test");
  });

  it("kedaluwarsa: hitung mundur lalu 'not run' tanpa opsi", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-02T10:00:00Z"));
    render(<QuestionCard questions={[approval({ expires_at: "2026-11-02T10:09:42Z" })]} onSubmit={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByRole("timer").textContent).toBe("Expires in 9:42");
    cleanup();
    render(<QuestionCard questions={[approval({ expires_at: "2026-11-02T09:59:00Z" })]} onSubmit={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByRole("timer").textContent).toBe("Expired");
    expect(screen.getByText(/The command was not run/)).toBeTruthy();
    expect(document.querySelector("[data-expired] .opacity-40")).toBeTruthy();
    expect(screen.queryByRole("radio")).toBeNull();
  });

  it("14c-4: kartu terbuka berubah ke Expired sendiri saat waktu habis, tanpa interaksi, dan memberi tahu induk sekali", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-02T10:00:00Z"));
    const onExpired = vi.fn();
    render(<QuestionCard questions={[approval({ expires_at: "2026-11-02T10:00:03Z" })]} onSubmit={vi.fn()} onClose={vi.fn()} onExpired={onExpired} />);
    expect(screen.getByRole("timer").textContent).toBe("Expires in 0:03");
    expect(screen.queryByText(/The command was not run/)).toBeNull();
    act(() => { vi.advanceTimersByTime(4000); });
    expect(screen.getByRole("timer").textContent).toBe("Expired");
    expect(screen.getByText(/The command was not run/)).toBeTruthy();
    expect(screen.queryByRole("radio")).toBeNull();
    expect(onExpired).toHaveBeenCalledTimes(1);
  });

  it("payload tanpa kind/id dirender sebagai pertanyaan dan dijawab dengan label", () => {
    const onSubmit = submitter();
    const untyped: AskUserQuestionItem = { header: "Approval", question: "Allow the agent to do this?\nRun it", multiSelect: false, options: [{ label: "Yes" }, { label: "No" }] };
    expect(cardKind(untyped)).toBe("question");
    render(<QuestionCard questions={[untyped]} onSubmit={onSubmit} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Yes/ }));
    expect(onSubmit.mock.calls[0]![0][0].selected).toEqual(["Yes"]);
  });
});

describe("QuestionCard: pertanyaan", () => {
  it("opsi bernomor; pilih lalu Submit mengirim label; tanpa Skip dan tanpa ×", async () => {
    const onSubmit = submitter();
    render(<QuestionCard questions={[choice()]} onSubmit={onSubmit} onClose={vi.fn()} />);
    const radios = screen.getAllByRole("radio");
    expect(within(radios[0]!).getByText("1")).toBeTruthy();
    expect(within(radios[3]!).getByText("4")).toBeTruthy(); // "Other"
    fireEvent.click(radios[1]!);
    fireEvent.click(screen.getByRole("button", { name: /Submit/ }));
    await Promise.resolve();
    expect(onSubmit.mock.calls[0]![0][0]).toMatchObject({ selected: ["One long report"], other_text: null });
    expect(screen.queryByRole("button", { name: /Skip/ })).toBeNull();
  });

  it("7.2: Submit tanpa pilihan menampilkan galat inline dan tidak mengirim; memilih menghapusnya", () => {
    const onSubmit = submitter();
    render(<QuestionCard questions={[choice()]} onSubmit={onSubmit} onClose={vi.fn()} />);
    expect(document.querySelector("[data-question-card]")?.className).not.toContain("min-h-48");
    fireEvent.click(screen.getByRole("button", { name: /Submit/ }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText("Choose an option first")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("radio")[0]!);
    expect(screen.queryByText("Choose an option first")).toBeNull();
  });

  it("7.2: Back muncul di langkah 2+ dan mengembalikan pilihan langkah 1", () => {
    render(<QuestionCard questions={[choice(), choice({ question: "Format?" })]} onSubmit={submitter()} onClose={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
    fireEvent.click(screen.getAllByRole("radio")[1]!);
    fireEvent.click(screen.getByRole("button", { name: /Next/ }));
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getAllByRole("radio")[1]!.getAttribute("aria-checked")).toBe("true");
  });

  it("7.2: 'Other…' membawa petunjuk composer hanya saat composer menjawab kartu", () => {
    render(<QuestionCard questions={[choice()]} composerAnswers onSubmit={submitter()} onClose={vi.fn()} />);
    expect(screen.getByText("Type your own answer in the composer")).toBeTruthy();
    cleanup();
    render(<QuestionCard questions={[choice()]} onSubmit={submitter()} onClose={vi.fn()} />);
    expect(screen.queryByText("Type your own answer in the composer")).toBeNull();
  });

  it("7.2: Confirm = judul, deskripsi, tombol utama + 'Not now'; tanpa header", () => {
    const q = choice({ question: "Open the PR now?\nPushes the branch.", options: [{ id: "a", label: "Open PR" }, { id: "b", label: "Not now" }] });
    render(<QuestionCard questions={[q]} onSubmit={submitter()} onClose={vi.fn()} />);
    expect(screen.getByText("Open the PR now?")).toBeTruthy();
    expect(screen.getByText("Pushes the branch.")).toBeTruthy();
    expect(screen.queryByText("Approach")).toBeNull();
    expect(screen.getByRole("button", { name: /Not now/ })).toBeTruthy();
  });

  it("konfirmasi dua opsi = dua tombol mendatar; Ctrl+Enter memilih yang utama", () => {
    const onSubmit = submitter();
    const q = choice({ options: [{ id: "opt-1", label: "Merge" }, { id: "opt-2", label: "Not now" }] });
    render(<QuestionCard questions={[q]} onSubmit={onSubmit} onClose={vi.fn()} />);
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
    const merge = screen.getByRole("button", { name: /Merge/ });
    expect(merge.getAttribute("aria-keyshortcuts")).toBe("Control+Enter");
    fireEvent.keyDown(document.querySelector("[data-question-card]")!, { key: "Enter", ctrlKey: true });
    expect(onSubmit.mock.calls[0]![0][0].selected).toEqual(["Merge"]);
  });

  it("gagal kirim menampilkan Retry yang mengirim ulang jawaban yang sama", async () => {
    const onSubmit = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const q = choice({ options: [{ id: "opt-1", label: "Merge" }, { id: "opt-2", label: "Not now" }] });
    render(<QuestionCard questions={[q]} onSubmit={onSubmit} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Merge/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
    await Promise.resolve();
    expect(onSubmit).toHaveBeenCalledTimes(2);
    expect(onSubmit.mock.calls[1]![0]).toEqual(onSubmit.mock.calls[0]![0]);
  });

  it("banyak pertanyaan: '1 of 2', Next lalu Submit", async () => {
    const onSubmit = submitter();
    render(<QuestionCard questions={[choice(), choice({ question: "Format?" })]} onSubmit={onSubmit} onClose={vi.fn()} />);
    expect(screen.getByText("1 of 2")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("radio")[0]!);
    fireEvent.click(screen.getByRole("button", { name: /Next/ }));
    expect(screen.getByText("Format?")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("radio")[0]!);
    fireEvent.click(screen.getByRole("button", { name: /Submit/ }));
    await Promise.resolve();
    expect(onSubmit.mock.calls[0]![0]).toHaveLength(2);
  });
});

describe("QuestionAnswered dan helper", () => {
  it("ringkasan jawaban memakai label dari id", () => {
    render(<QuestionAnswered questions={[choice()]} answers={[{ question: "Which approach?", selected: ["opt-1"], other_text: null }]} />);
    expect(document.querySelector("[data-ask-summary]")?.textContent).toContain("Split by report type");
  });

  it("Answered: satu baris tanpa kartu, Show membuka rincian", () => {
    render(<QuestionAnswered questions={[choice()]} answers={[{ question: "Which approach?", selected: ["opt-1"], other_text: null }]} />);
    const row = document.querySelector("[data-ask-summary]")!;
    expect(row.tagName).toBe("DETAILS");
    expect(row.querySelector("summary")?.textContent).toMatch(/^Answered · .*Show/);
    expect(row.className).not.toMatch(/border|bg-/);
  });

  it("Cancelled: baris dengan pertanyaan", () => {
    render(<QuestionCancelled question={"How should I restructure?\nmore"} />);
    expect(screen.getByRole("status").textContent).toBe("Cancelled · How should I restructure?");
  });

  it("judul tool, hitung mundur, dan sanitizer meneruskan metadata kartu", () => {
    expect(approvalTitle("run_shell")).toBe("Run command");
    expect(approvalTitle("tak_dikenal")).toBe("Allow this action?");
    expect(remainingSeconds("2026-11-02T10:00:10Z", Date.parse("2026-11-02T10:00:00Z"))).toBe(10);
    expect(remainingSeconds(null, 0)).toBeNull();
    expect(formatCountdown(65)).toBe("1:05");
    const [clean] = sanitizeAskUserQuestions([{ ...approval(), expires_at: "2026-11-02T10:00:00Z" }]);
    expect(clean).toMatchObject({ kind: "approval", tool: "run_shell", target: "npm test", detail: { type: "command" } });
    expect(clean!.options[0]).toMatchObject({ id: "approve", tone: "primary" });
  });

  it("kartu gagal menyebut sebab; kartu tak berlaku tanpa Retry", () => {
    const { rerender } = render(<QuestionCard questions={[approval()]} onSubmit={submitter()} failed failedCode="provider_unconfigured" />);
    expect(screen.getByRole("alert").textContent).toContain("Works isn't connected to an AI provider. Finish setup in Settings, then Retry.");
    expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
    rerender(<QuestionCard questions={[approval()]} onSubmit={submitter()} failed failedCode="http_404" />);
    expect(screen.getByRole("alert").textContent).toContain("This request is no longer valid.");
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
    rerender(<QuestionCard questions={[approval()]} onSubmit={submitter()} failed />);
    expect(screen.getByRole("alert").textContent).toContain("Couldn't send your answer.");
  });
});

describe("penanda taint web di kartu izin", () => {
  it("tampil dengan origin bila giliran bertaint web", () => {
    render(<QuestionCard questions={[approval({ tainted_by: "web:example.com" })]} onSubmit={submitter()} />);
    expect(screen.getByTestId("taint-badge").textContent).toBe("From untrusted web content · example.com");
  });
  it("tanpa origin untuk lampiran web", () => {
    render(<QuestionCard questions={[approval({ tainted_by: "web:attachment" })]} onSubmit={submitter()} />);
    expect(screen.getByTestId("taint-badge").textContent).toBe("From untrusted web content");
  });
  it("tidak tampil tanpa taint", () => {
    render(<QuestionCard questions={[approval()]} onSubmit={submitter()} />);
    expect(screen.queryByTestId("taint-badge")).toBeNull();
  });
  it("sanitizer meneruskan tainted_by", () => {
    expect(sanitizeAskUserQuestions([approval({ tainted_by: "web_search" })])[0]?.tainted_by).toBe("web_search");
  });
});
