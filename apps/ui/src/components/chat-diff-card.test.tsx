// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { QuestionCard } from "@/components/question-card/question-card";
import { ChatDiffView } from "@/components/chat-diff-view";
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
  it("marks added, removed, hunk, file, and context lines and keeps the +/- characters visible", () => {
    const { container } = render(<ChatDiffView diff={DIFF} />);
    const kinds = [...container.querySelectorAll("[data-diff]")].map((line) => [line.getAttribute("data-diff"), line.textContent]);
    expect(kinds).toEqual([
      ["file", "--- a/a.txt"],
      ["file", "+++ b/a.txt"],
      ["hunk", "@@ -1,3 +1,3 @@"],
      ["context", " satu"],
      ["remove", "-dua"],
      ["add", "+DUA BARU"],
      ["context", " tiga"],
    ]);
    expect(screen.getByRole("group", { name: "Proposed changes" })).toBeTruthy();
  });

  it("does not treat '---' or '+++' inside a hunk body as file headers", () => {
    const { container } = render(<ChatDiffView diff={["--- a/x.md", "+++ b/x.md", "@@ -1 +1 @@", "---", "+++"].join("\n")} />);
    const kinds = [...container.querySelectorAll("[data-diff]")].map((line) => line.getAttribute("data-diff"));
    expect(kinds).toEqual(["file", "file", "hunk", "remove", "add"]);
  });
});

describe("approval card with a diff", () => {
  it("shows the diff above the options and only the headline of the question text", () => {
    render(<QuestionCard questions={[approval({ diff: DIFF })]} onSubmit={vi.fn()} onClose={vi.fn()} />);
    const diff = screen.getByRole("group", { name: "Proposed changes" });
    expect(within(diff).getByText("+DUA BARU")).toBeTruthy();
    expect(within(diff).getByText("-dua")).toBeTruthy();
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
