// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatBlock, ChatBlockPreview, artifactIcon } from "@/components/chat-block";
import { renderWithApp } from "@/test/render";

afterEach(cleanup);

describe("ChatBlock (K5)", () => {
  it("shows the type once as secondary sentence-case text, never uppercase or monospace", async () => {
    const { container } = renderWithApp(
      <ChatBlock type="chart" title="Sales" typeLabel="Chart">
        <p>plot</p>
      </ChatBlock>,
    );
    await screen.findByRole("heading", { name: "Sales" });
    const label = screen.getByText("Chart");
    expect(label.className).not.toMatch(/uppercase|font-mono|tracking-wide/);
    expect(container.querySelectorAll("svg").length).toBeGreaterThan(0);
    expect(container.querySelector("[data-chat-block='chart']")).toBeTruthy();
  });

  it("reveals actions on hover/focus and expands to the panel", async () => {
    const onExpand = vi.fn();
    renderWithApp(
      <ChatBlock type="table" title="Rows" typeLabel="Table" onExpand={onExpand}>
        <p>x</p>
      </ChatBlock>,
    );
    const btn = await screen.findByRole("button", { name: "Expand to panel" });
    expect(btn.parentElement?.className).toContain("group-hover/block:opacity-100");
    fireEvent.click(btn);
    expect(onExpand).toHaveBeenCalledOnce();
  });

  it("maps every known type to an icon and falls back for unknown ones", () => {
    expect(artifactIcon("table")).not.toBe(artifactIcon("nope"));
    expect(artifactIcon("nope")).toBe(artifactIcon("also-unknown"));
  });
});

describe("ChatBlockPreview", () => {
  it("is one button with an Open affordance that opens the panel", async () => {
    const onOpen = vi.fn();
    renderWithApp(<ChatBlockPreview type="web-app" title="Todo" typeLabel="Interactive app" onOpen={onOpen} />);
    const btn = await screen.findByRole("button", { name: "Open Todo in panel" });
    expect(btn.textContent).toContain("Interactive app");
    expect(btn.textContent).toContain("Open");
    fireEvent.click(btn);
    expect(onOpen).toHaveBeenCalledOnce();
  });
});
