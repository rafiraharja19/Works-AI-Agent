// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ChatComposer } from "@/components/chat-composer";
import { renderWithApp } from "@/test/render";

beforeAll(() => {
  Object.defineProperty(window, "matchMedia", { configurable: true, value: (query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }) });
});
afterEach(cleanup);

describe("slash menu box", () => {
  it.each(["/goal fix tests", "/home/user/notes.txt"])("is not shown for %j", async (text) => {
    renderWithApp(<ChatComposer attachments={[]} prefill={null} onSend={vi.fn(async () => true)} onGoal={vi.fn(async () => undefined)} />);
    const editor = await screen.findByRole("textbox");
    editor.textContent = "/";
    fireEvent.input(editor);
    expect(screen.getByRole("listbox")).toBeTruthy();
    editor.textContent = text;
    fireEvent.input(editor);
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(editor.getAttribute("aria-expanded")).toBe("false");
  });
});
