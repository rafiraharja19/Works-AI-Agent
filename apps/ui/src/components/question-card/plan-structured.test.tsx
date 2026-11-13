// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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

  it("menampilkan judul, langkah bernomor, dan grid meta Touches/Risk/Undo (7.6c)", () => {
    render(<QuestionCard questions={[plan(TEXT)]} onSubmit={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByTestId("plan-structured")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 4 }).textContent).toBe("Plan · Add dark mode");
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByText("src/theme.ts")).toBeTruthy();
    expect(screen.getByText("npm test")).toBeTruthy();
    expect(screen.getByText("Touches")).toBeTruthy();
    expect(screen.getByText("Shared file")).toBeTruthy();
    expect(screen.getByText("git restore")).toBeTruthy();
  });

  it("tag Revision N di pojok kanan hanya bila field revision ada", () => {
    const { unmount } = render(<QuestionCard questions={[plan(TEXT)]} onSubmit={vi.fn()} onClose={vi.fn()} />);
    expect(screen.queryByText(/Revision/)).toBeNull();
    unmount();
    render(<QuestionCard questions={[{ ...plan(TEXT), revision: 2 }]} onSubmit={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText("Revision 2")).toBeTruthy();
  });

  it("tombol: label mockup, jawaban tetap Run in Manual, tanpa Skip/Next (7.6c)", async () => {
    const onSubmit = vi.fn();
    render(<QuestionCard questions={[plan(TEXT)]} onSubmit={onSubmit} onClose={vi.fn()} />);
    expect(screen.queryByText("Skip")).toBeNull();
    expect(screen.queryByText("Next")).toBeNull();
    expect(screen.getByRole("button", { name: /Revise/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Approve and run/ }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0]![0][0].selected).toEqual(["Run in Manual"]);
  });

  it("bentuk tak dikenali jatuh kembali ke teks biasa", () => {
    render(<QuestionCard questions={[plan("Lakukan ini saja")]} onSubmit={vi.fn()} onClose={vi.fn()} />);
    expect(screen.queryByTestId("plan-structured")).toBeNull();
    expect(screen.getByText("Lakukan ini saja")).toBeTruthy();
  });
});
