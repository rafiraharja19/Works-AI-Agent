// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { GoogleSettingsStatus } from "@/components/settings/google-section";
import { resetGoogleStatusForTests, setGoogleStatus } from "@/lib/files/google/status";
import { driveSink } from "@/lib/files/sinks/drive";
import { CodeBlock } from "@/components/chat-code-block";

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === "undefined") {
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const LONG_PYTHON = Array.from({ length: 60 }, (_, i) => `x_${i} = ${i}`).join("\n");

describe("CodeBlock expanded dialog (25c.3, T4)", () => {
  it("stays below --window-controls-h and renders Close as a ToolbarButton in the header", () => {
    render(<CodeBlock language="python" code={LONG_PYTHON} info='title="kalkulator.py"' />);

    const expandButton = screen.getByRole("button", { name: /Expand/ });
    fireEvent.click(expandButton);

    const dialog = document.querySelector<HTMLElement>("[data-chat-code-dialog]");
    expect(dialog).not.toBeNull();
    expect(dialog!.className).toContain("max-h-[calc(100vh-var(--window-controls-h)-16px)]");
    expect(dialog!.className).toContain("top-[calc(50%+var(--window-controls-h)/2)]");
    expect(dialog!.className).not.toContain("max-h-[90vh]");

    // No floating Radix DialogPrimitive.Close direct child button
    const directButtons = Array.from(dialog!.children).filter((el) => el.tagName === "BUTTON");
    expect(directButtons).toHaveLength(0);

    // Exactly one Close button, rendered as a ToolbarButton alongside Copy code in the header toolbar
    const closeButtons = screen.getAllByRole("button", { name: "Close" });
    expect(closeButtons).toHaveLength(1);
    const closeButton = closeButtons[0];
    expect(closeButton.className).toContain("min-h-7");
    expect(closeButton.className).toContain("hover:bg-[var(--code-fg)]/10");
    expect(closeButton.className).not.toContain("absolute");
    expect(closeButton.className).not.toContain("opacity-70");

    const copyButton = Array.from(dialog!.querySelectorAll("button")).find(
      (btn) => btn.getAttribute("aria-label") === "Copy code",
    );
    expect(copyButton).toBeDefined();
    expect(closeButton.parentElement).toBe(copyButton!.parentElement);

    // Thin divider precedes the Close button
    const prev = closeButton.previousElementSibling;
    expect(prev?.getAttribute("aria-hidden")).toBe("true");
    expect(prev?.className).toContain("w-px");

    // Clicking Close dismisses the expanded modal
    fireEvent.click(closeButton);
    expect(document.querySelector("[data-chat-code-dialog]")).toBeNull();
  });
});

const driveStatus = () =>
  setGoogleStatus({ drive: { configured: true, connected: true, save_folder: { id: "f", name: "Reports" } } } as unknown as GoogleSettingsStatus);

describe("CodeBlock Save to Google Drive (25d.6)", () => {
  it("Download button opens the save menu and uploads to Drive", async () => {
    driveStatus();
    vi.spyOn(driveSink, "available").mockReturnValue(true);
    vi.spyOn(driveSink, "preload").mockImplementation(() => undefined);
    const save = vi.spyOn(driveSink, "save").mockResolvedValue({ ok: true, url: "https://example.test/f", folderName: "Reports" });
    render(<CodeBlock language="python" code={LONG_PYTHON} info='title="a.py"' />);
    fireEvent.click(screen.getByRole("button", { name: /Expand/ }));
    fireEvent.keyDown(await screen.findByRole("button", { name: "Download" }), { key: "Enter" });
    fireEvent.click(await screen.findByText("Save to Google Drive"));
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls[0]?.[1]).toBe("a.py");
    resetGoogleStatusForTests();
  });
});
