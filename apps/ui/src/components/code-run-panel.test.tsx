// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CodeRunPanel } from "./code-run-panel";

vi.mock("@/lib/python-runner", () => ({
  runPython: (_code: string, onEvent: (e: unknown) => void) => {
    onEvent({ type: "stdout", text: "hello\n" });
    onEvent({ type: "stdout", text: "world\n" });
    onEvent({ type: "stderr", text: "boom\n" });
    return { stop: () => undefined, result: Promise.resolve({ ok: false, durationMs: 5 }) };
  },
}));

describe("CodeRunPanel output (9.9b)", () => {
  beforeEach(() => document.documentElement.setAttribute("data-theme", "dark"));
  afterEach(cleanup);

  it("renders output through CodeView, one block per stream, stderr tinted", async () => {
    const { container } = render(<CodeRunPanel code="print('x')" runKey={0} onClose={() => undefined} />);
    await waitFor(() => expect(container.querySelectorAll("[data-code-view]").length).toBe(2));
    expect(container.querySelector("pre:not([data-code-view])")).toBeNull();
    const [out, err] = [...container.querySelectorAll<HTMLElement>("[data-code-view]")];
    expect([...out.querySelectorAll("[data-line]")].map((l) => l.textContent)).toEqual(["hello", "world"]);
    expect(err.closest("[data-code-run-stderr]")).not.toBeNull();
    expect(err.style.color).toBe("var(--status-danger)");
    expect(screen.getByRole("status")).toBeTruthy();
  });
});
