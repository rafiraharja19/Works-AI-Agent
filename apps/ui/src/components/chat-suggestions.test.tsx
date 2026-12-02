// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatSuggestionChips } from "@/components/chat-suggestions";

afterEach(cleanup);

const suggestions = [
  { label: "Summarize this", action: "summarize" },
  { label: "Turn it into a table", action: "table" },
  { label: "Write an email", action: "email" },
];

function setup(props: Partial<React.ComponentProps<typeof ChatSuggestionChips>> = {}) {
  const onPick = vi.fn();
  render(<ChatSuggestionChips suggestions={suggestions} fileName="report.pdf" onPick={onPick} {...props} />);
  return { onPick, dialog: screen.getByRole("dialog", { name: "Suggestions" }) };
}

describe("ChatSuggestionChips", () => {
  it("renders numbered rows, the hint and Skip, with the first row highlighted", () => {
    setup();
    expect(screen.getByText("Suggestions for report.pdf")).toBeTruthy();
    expect(screen.getByText("↑↓ to move · Enter to pick")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Summarize this/ }).hasAttribute("data-active")).toBe(true);
    expect(screen.getByRole("button", { name: /Turn it into a table/ }).hasAttribute("data-active")).toBe(false);
  });

  it("picks on click", () => {
    const { onPick } = setup();
    fireEvent.click(screen.getByRole("button", { name: /Turn it into a table/ }));
    expect(onPick).toHaveBeenCalledWith("Turn it into a table");
  });

  it("picks on number keys and ignores numbers beyond the list", () => {
    const { onPick, dialog } = setup();
    fireEvent.keyDown(dialog, { key: "3" });
    expect(onPick).toHaveBeenCalledWith("Write an email");
    fireEvent.keyDown(dialog, { key: "4" });
    expect(onPick).toHaveBeenCalledTimes(1);
  });

  it("moves with arrows and picks the active row on Enter", () => {
    const { onPick, dialog } = setup();
    fireEvent.keyDown(dialog, { key: "ArrowDown" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /Turn it into a table/ }));
    fireEvent.keyDown(dialog, { key: "ArrowUp" });
    fireEvent.keyDown(dialog, { key: "ArrowUp" }); // wraps to "Something else"
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /Something else/ }));
    fireEvent.keyDown(dialog, { key: "ArrowDown" });
    dialog.focus();
    fireEvent.keyDown(dialog, { key: "Enter" });
    expect(onPick).toHaveBeenCalledWith("Summarize this");
  });

  it("opens the free-text input and sends it", () => {
    const { onPick } = setup();
    fireEvent.click(screen.getByRole("button", { name: /Something else/ }));
    const input = screen.getByLabelText("Something else");
    const send = screen.getByRole("button", { name: "Send" }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    fireEvent.change(input, { target: { value: "  Translate it  " } });
    fireEvent.keyDown(input, { key: "1" });
    expect(onPick).not.toHaveBeenCalled();
    fireEvent.click(send);
    expect(onPick).toHaveBeenCalledWith("Translate it");
  });

  it("dismisses with Skip and with the close button", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    cleanup();
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Close suggestions" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("does not pick while disabled", () => {
    const { onPick, dialog } = setup({ disabled: true });
    fireEvent.keyDown(dialog, { key: "1" });
    expect(onPick).not.toHaveBeenCalled();
  });
});
