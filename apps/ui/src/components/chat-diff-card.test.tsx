// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { QuestionCard } from "@/components/question-card/question-card";
import { ChatDiffView, diffLanguage } from "@/components/chat-diff-view";
import { sanitizeAskUserQuestions, type AskUserQuestionItem } from "@/lib/chat-sse";

afterEach(cleanup);

const DIFF = ["--- a/a.txt", "+++ b/a.txt", "@@ -1,3 +1,3 @@", " satu", "-dua", "+DUA BARU", " tiga", ""].join("\n");

const approval = (overrides: Partial<AskUserQuestionItem> = {}): AskUserQuestionItem => ({
  question: `Allow the agent to do this?\nEdit 1 file: a.txt\n\n${DIFF}`,
  kind: "approval",
  header: "Approval",
  multiSelect: false,
  options: [
    { label: "Approve", description: "Run this once." },
    { label: "Reject", description: "Do not do it." },
  ],
  ...overrides,
});

describe("ChatDiffView", () => {
  it("marks added, removed, hunk-less context rows with sign column and old/new numbers; headers are dropped", () => {
    const { container } = render(<ChatDiffView diff={DIFF} />);
    const rows = [...container.querySelectorAll("[data-line]")].map((row) => [
      row.getAttribute("data-diff-line") ?? "context",
      row.querySelector("[data-old-no]")?.textContent,
      row.querySelector("[data-new-no]")?.textContent,
      row.querySelector("[data-diff-sign]")?.textContent,
    ]);
    expect(rows.map((r) => r.slice(0, 4))).toEqual([
      ["context", "1", "1", ""],
      ["remove", "2", "", "−"],
      ["add", "", "2", "+"],
      ["context", "3", "3", ""],
    ]);
    expect(screen.getByRole("group", { name: "Proposed changes" })).toBeTruthy();
  });

  it("drops file headers and keeps only hunk rows", () => {
    const { container } = render(<ChatDiffView diff={["--- a/x.md", "+++ b/x.md", "@@ -1 +1 @@", "-a", "+b"].join("\n")} />);
    expect([...container.querySelectorAll("[data-line]")].map((row) => row.getAttribute("data-diff-line"))).toEqual(["remove", "add"]);
  });

  it("derives the highlight language from the file extension in the header", () => {
    expect(diffLanguage(DIFF)).toBe("text");
    expect(diffLanguage(["--- a/x.ts", "+++ b/x.ts", "@@ -1 +1 @@", "-a", "+b"].join("\n"))).toBe("typescript");
    expect(diffLanguage(["@@ -1 +1 @@", "-a", "+b"].join("\n"))).toBeUndefined();
  });
});


describe("approval card with a diff", () => {
  it("shows the diff above the options and only the headline of the question text", () => {
    render(<QuestionCard questions={[approval({ diff: DIFF })]} onSubmit={vi.fn()} onClose={vi.fn()} />);
    const diff = screen.getByRole("group", { name: "Proposed changes" });
    expect(within(diff).getByText("DUA BARU")).toBeTruthy();
    expect(within(diff).getByText("dua")).toBeTruthy();
    const headline = screen.getByText(/Allow the agent to do this\?/);
    expect(headline.textContent).toContain("Edit 1 file: a.txt");
    expect(headline.textContent).not.toContain("DUA BARU"); // diff tidak diulang sebagai teks mentah
    expect(screen.getByRole("radio", { name: /Approve/ })).toBeTruthy();
    expect(screen.getByRole("radio", { name: /Reject/ })).toBeTruthy();
  });

  it("without a diff the question card is unchanged", () => {
    render(<QuestionCard questions={[approval({ question: "Pilih satu?" })]} onSubmit={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText("Pilih satu?")).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Proposed changes" })).toBeNull();
  });
});

describe("sanitizeAskUserQuestions", () => {
  const raw = (extra: Record<string, unknown>) => [{ ...approval(), ...extra }];

  it("keeps a string diff", () => {
    expect(sanitizeAskUserQuestions(raw({ diff: DIFF }))[0]?.diff).toBe(DIFF);
  });

  it("drops a diff that is not a non-empty string", () => {
    for (const diff of [42, null, {}, "", "   "]) expect(sanitizeAskUserQuestions(raw({ diff }))[0]).not.toHaveProperty("diff");
  });
});
