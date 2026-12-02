// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ChatArtifactQuiz } from "@/components/chat-artifact-quiz";

afterEach(cleanup);

const artifact = {
  title: "Git basics",
  questions: [
    {
      id: "q1",
      prompt: "Which command lists changed files?",
      options: [
        { id: "a", text: "git log", rationale: "Lists past commits." },
        { id: "b", text: "git status", rationale: "Compares the folder with the last commit." },
        { id: "c", text: "git fetch" },
      ],
      correct_option_id: "b",
      explanation: "Status shows changes.",
      hint: "Think of the current state.",
    },
    {
      id: "q2",
      prompt: "Second question?",
      options: [
        { id: "x", text: "One" },
        { id: "y", text: "Two" },
      ],
      correct_option_id: "x",
      explanation: "Because.",
    },
  ],
};

describe("ChatArtifactQuiz", () => {
  it("shows progress and numbered options", () => {
    render(<ChatArtifactQuiz artifact={artifact} />);
    expect(screen.getByText("Question 1 of 2")).toBeTruthy();
    expect(screen.getByRole("button", { name: /^1\s*git log/ })).toBeTruthy();
    expect((screen.getByRole("button", { name: "Next" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows the hint through a link-colored plain button", () => {
    render(<ChatArtifactQuiz artifact={artifact} />);
    const hint = screen.getByRole("button", { name: "Show hint" });
    expect(hint.className).toContain("text-accent-link");
    fireEvent.click(hint);
    expect(screen.getByText("Think of the current state.")).toBeTruthy();
  });

  it("merges the reasons into one callout, followed by one explanation (25b.16)", () => {
    const { container } = render(<ChatArtifactQuiz artifact={artifact} />);
    fireEvent.click(screen.getByRole("button", { name: /git log/ }));
    const callouts = container.querySelectorAll('[data-quiz="callout"]');
    expect(callouts).toHaveLength(1);
    expect(callouts[0].textContent).toBe("Not quite. Lists past commits. Compares the folder with the last commit.");
    expect(container.querySelector('[data-quiz="explain"]')?.textContent).toBe("Status shows changes.");
    expect(screen.queryByText(/Why this answer is right|Why your choice|^Explanation$/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Show hint" })).toBeNull();
  });

  it("keeps the other options' reasons behind a toggle", () => {
    const third = { id: "c", text: "git fetch", rationale: "Only downloads." };
    const first = artifact.questions[0];
    render(<ChatArtifactQuiz artifact={{ ...artifact, questions: [{ ...first, options: [first.options[0], first.options[1], third] }] }} />);
    fireEvent.click(screen.getByRole("button", { name: /git status/ }));
    expect(screen.queryByText("Only downloads.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "See why the other options are right or wrong" }));
    expect(screen.getByText("Only downloads.")).toBeTruthy();
  });

  it("marks a wrong answer with a callout and enables Next", () => {
    render(<ChatArtifactQuiz artifact={artifact} />);
    fireEvent.click(screen.getByRole("button", { name: /git log/ }));
    expect(screen.getByText("Not quite.")).toBeTruthy();
    expect(screen.getByLabelText("Your answer, wrong")).toBeTruthy();
    expect(screen.getByLabelText("Correct")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Next" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("picks an option with a number key and ignores unknown numbers", () => {
    render(<ChatArtifactQuiz artifact={artifact} />);
    const first = screen.getByRole("button", { name: /git log/ });
    fireEvent.keyDown(first, { key: "9" });
    expect(screen.queryByText("Correct.")).toBeNull();
    fireEvent.keyDown(first, { key: "2" });
    expect(screen.getByText("Correct.")).toBeTruthy();
  });

  it("finishes with a score, review and retry", () => {
    render(<ChatArtifactQuiz artifact={artifact} />);
    fireEvent.click(screen.getByRole("button", { name: /git status/ }));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("button", { name: /Two/ }));
    fireEvent.click(screen.getByRole("button", { name: "See score" }));
    expect(screen.getByText("1 of 2")).toBeTruthy();
    const title = screen.getByText("Second question?"); // tanpa nomor "2."
    expect(title.getAttribute("title")).toBe("Second question?");
    expect(title.className).toContain("truncate");
    expect(screen.getByText("git status")).toBeTruthy();
    expect(screen.getByText("Correct: One")).toBeTruthy();
    expect(screen.queryByText(/Your answer:/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    expect(screen.getByText("Question 2 of 2")).toBeTruthy();
    cleanup();
    render(<ChatArtifactQuiz artifact={artifact} />);
    fireEvent.click(screen.getByRole("button", { name: /git status/ }));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("button", { name: /One/ }));
    fireEvent.click(screen.getByRole("button", { name: "See score" }));
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.getByText("Question 1 of 2")).toBeTruthy();
  });

  it("uses design tokens only", () => {
    const source = readFileSync(new NodeURL("./chat-artifact-quiz.tsx", import.meta.url), "utf8");
    expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b|text-\[\d|rounded-\[|transition-all|bg-status-(success|danger)-bg\/\d/);
  });
});
