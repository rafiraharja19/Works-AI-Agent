// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(cleanup);
import { QuestionCard } from "@/components/question-card/question-card";
import { parsePlan } from "@/components/question-card/card-utils";
import type { AskUserQuestionItem } from "@/lib/chat-sse";

const TEXT = ["Goal: Add dark mode", "", "Steps:", "1. Read theme", "   path: src/theme.ts", "2. Run tests", "   run: npm test", "", "Risks:", "- Shared file", "", "Rollback: git restore"].join("\n");
const plan = (text: string): AskUserQuestionItem => ({
  question: `Review this plan. Nothing has been changed yet.\n\n${text}`,
  header: "Plan",
  multiSelect: false,
  kind: "plan",
  detail: { type: "text", text },
  options: [
    { id: "run_manual", label: "Run in Manual", tone: "primary" },
    { id: "revise", label: "Revise" },
  ],
});

describe("N14b-32: kartu rencana terstruktur", () => {
  it("parsePlan membaca tujuan, langkah, berkas, perintah, risiko, rollback", () => {
    expect(parsePlan(TEXT)).toEqual({
      goal: "Add dark mode",
      steps: [
        { text: "Read theme", paths: ["src/theme.ts"], commands: [] },
        { text: "Run tests", paths: [], commands: ["npm test"] },
      ],
      risks: ["Shared file"],
      rollback: "git restore",
    });
    expect(parsePlan("teks bebas")).toBeNull();
  });

  it("menampilkan langkah bernomor, chip, Risks dan How to undo", () => {
    render(<QuestionCard questions={[plan(TEXT)]} onSubmit={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByTestId("plan-structured")).toBeTruthy();
    expect(screen.getAllByRole("listitem").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("src/theme.ts")).toBeTruthy();
    expect(screen.getByText("npm test")).toBeTruthy();
    expect(screen.getByText("Risks")).toBeTruthy();
    expect(screen.getByText("How to undo")).toBeTruthy();
    expect(screen.getByText("2 steps · 1 files · 1 commands")).toBeTruthy();
  });

  it("bentuk tak dikenali jatuh kembali ke teks biasa", () => {
    render(<QuestionCard questions={[plan("Lakukan ini saja")]} onSubmit={vi.fn()} onClose={vi.fn()} />);
    expect(screen.queryByTestId("plan-structured")).toBeNull();
    expect(screen.getByText("Lakukan ini saja")).toBeTruthy();
  });
});
