// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ChatArtifactBlock } from "@/components/chat-artifact-block";
import { ChatArtifactDocument } from "@/components/chat-artifact-document";
import { fetchDocumentExport } from "@/lib/chat-sse";
import { setChatPrefill } from "@/lib/chat-store";
import type { GoogleSettingsStatus } from "@/components/settings/google-section";
import { resetGoogleStatusForTests, setGoogleStatus } from "@/lib/files/google/status";
import { driveSink } from "@/lib/files/sinks/drive";
import { localSink } from "@/lib/files/sinks/local";
vi.mock("@/lib/chat-store", async (importOriginal) => ({ ...(await importOriginal<object>()), setChatPrefill: vi.fn() }));
vi.mock("@/lib/chat-sse", async (importOriginal) => ({ ...(await importOriginal<object>()), fetchDocumentExport: vi.fn(async () => new Blob(["x"])) }));

beforeAll(() => {
  // Radix memakai API yang belum ada di jsdom.
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.setPointerCapture ??= () => undefined;
  Element.prototype.releasePointerCapture ??= () => undefined;
  Element.prototype.scrollIntoView ??= () => undefined;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

afterEach(cleanup);

const artifact = { type: "document", title: "Notes", content: "# Hello\n\nbody" };

function openMenu() {
  const trigger = screen.getByRole("button", { name: "More actions" });
  fireEvent.keyDown(trigger, { key: "Enter" });
  return trigger;
}

describe("document actions menu", () => {
  it("is a real menu: trigger announces a menu and items are menuitems", async () => {
    render(<ChatArtifactDocument artifact={artifact} />);
    const trigger = screen.getByRole("button", { name: "More actions" });
    expect(trigger.getAttribute("aria-haspopup")).toBe("menu");
    openMenu();
    const items = await screen.findAllByRole("menuitem");
    expect(items.map((item) => item.textContent?.trim())).toEqual(["Download as Markdown", "Download as PDF", "Download as Word", "Request revision"]);
  });

  it("moves focus between items with the arrow keys", async () => {
    render(<ChatArtifactDocument artifact={artifact} />);
    openMenu();
    const items = await screen.findAllByRole("menuitem");
    await waitFor(() => expect(document.activeElement).toBe(items[0]));
    fireEvent.keyDown(items[0]!, { key: "ArrowDown" });
    await waitFor(() => expect(document.activeElement).toBe(items[1]));
    fireEvent.keyDown(items[1]!, { key: "ArrowUp" });
    await waitFor(() => expect(document.activeElement).toBe(items[0]));
  });

  it("Escape closes the menu", async () => {
    render(<ChatArtifactDocument artifact={artifact} />);
    openMenu();
    const items = await screen.findAllByRole("menuitem");
    fireEvent.keyDown(items[0]!, { key: "Escape" });
    await waitFor(() => expect(screen.queryAllByRole("menuitem")).toHaveLength(0));
  });

  it("choosing Markdown downloads the file and closes the menu", async () => {
    render(<ChatArtifactDocument artifact={artifact} />);
    openMenu();
    const [markdown] = await screen.findAllByRole("menuitem");
    const save = vi.spyOn(localSink, "save").mockResolvedValue({ ok: true });
    fireEvent.click(markdown!);
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls[0]?.[1]).toBe("Notes.md");
    expect(await (save.mock.calls[0]![0] as Blob).text()).toBe(artifact.content);
    await waitFor(() => expect(screen.queryAllByRole("menuitem")).toHaveLength(0));
  });
});

describe("code block stability on parent re-render", () => {
  it("keeps the same <pre data-code-view> DOM node connected across parent re-renders", () => {
    const docArtifact = {
      type: "document",
      title: "Patch",
      content: "# Changes\n\n```diff\n-old line\n+new line\n```",
    };
    function Host() {
      const [tick, setTick] = useState(0);
      const [clone, setClone] = useState(false);
      const passed = clone ? { ...docArtifact } : docArtifact;
      return (
        <div>
          <button type="button" onClick={() => setTick((n) => n + 1)}>
            rerender-{tick}
          </button>
          <button type="button" onClick={() => setClone((v) => !v)}>
            clone
          </button>
          <ChatArtifactDocument artifact={passed} />
        </div>
      );
    }

    render(<Host />);
    const preBefore = document.querySelector("pre[data-code-view]");
    expect(preBefore).not.toBeNull();
    expect(preBefore!.isConnected).toBe(true);

    // Re-render parent dengan referensi artifact identik
    fireEvent.click(screen.getByRole("button", { name: "rerender-0" }));
    const preAfterSameRef = document.querySelector("pre[data-code-view]");
    expect(preBefore!.isConnected).toBe(true);
    expect(preAfterSameRef).toBe(preBefore);

    // Re-render parent dengan objek artifact baru tetapi content identik
    fireEvent.click(screen.getByRole("button", { name: "clone" }));
    const preAfterClone = document.querySelector("pre[data-code-view]");
    expect(preBefore!.isConnected).toBe(true);
    expect(preAfterClone).toBe(preBefore);
  });
});

describe("source", () => {
  const source = readFileSync(new NodeURL("./chat-artifact-document.tsx", import.meta.url), "utf8");

  it("no longer hand-rolls a menu or uses raw buttons", () => {
    expect(source).not.toContain('role="menu"');
    expect(source).not.toContain('role="menuitem"');
    expect(source).not.toMatch(/<button\b/);
    expect(source).toContain("DropdownMenu");
  });
});

const driveStatus = () =>
  setGoogleStatus({ drive: { configured: true, connected: true, save_folder: { id: "f", name: "Reports" } } } as unknown as GoogleSettingsStatus);

describe("document Save to Google Drive (25d.6)", () => {
  it("Markdown submenu offers Save to Google Drive and uploads the export", async () => {
    driveStatus();
    vi.spyOn(driveSink, "available").mockReturnValue(true);
    vi.spyOn(driveSink, "preload").mockImplementation(() => undefined);
    const save = vi.spyOn(driveSink, "save").mockResolvedValue({ ok: true, url: "https://example.test/f", folderName: "Reports" });
    render(<ChatArtifactDocument artifact={artifact} />);
    openMenu();
    const sub = await screen.findByText("Download as Markdown");
    fireEvent.keyDown(sub, { key: "ArrowRight" });
    fireEvent.click(await screen.findByText("Save to Google Drive"));
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls[0]?.[1]).toBe("Notes.md");
    resetGoogleStatusForTests();
  });
});

describe("document card head (25b.5)", () => {
  const dispatch = (type: string) => (
    <ChatArtifactBlock artifact={{ ...artifact, type }} pending={false} onSend={() => undefined} onOpenPanel={() => undefined} onRespondToAction={async () => ({ ok: true })} />
  );

  it("in chat: one frame, Copy and the menu sit in its head", () => {
    const { container } = render(dispatch("document"));
    expect(container.querySelectorAll("[data-chat-block]")).toHaveLength(1);
    expect(container.querySelectorAll("header")).toHaveLength(1);
    const header = container.querySelector("header")!;
    for (const name of ["Copy", "More actions", "Expand to panel"]) expect(header.contains(screen.getByRole("button", { name }))).toBe(true);
    expect(screen.queryByRole("toolbar")).toBeNull();
  });

  it("without onExpand (preview panel): no frame, no header, actions stay available", () => {
    const { container } = render(<ChatArtifactDocument artifact={artifact} />);
    expect(container.querySelector("[data-chat-block], header")).toBeNull();
    expect(screen.getByRole("button", { name: "Copy" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "More actions" })).toBeTruthy();
  });

  it("Request revision keeps the selected text and moves focus to the composer", async () => {
    render(
      <>
        <div data-composer-input="" tabIndex={0} />
        <ChatArtifactDocument artifact={artifact} />
      </>,
    );
    const range = document.createRange();
    range.selectNodeContents(screen.getByText("body"));
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    openMenu();
    const item = await screen.findByRole("menuitem", { name: "Request revision" });
    window.getSelection()!.removeAllRanges();
    fireEvent.click(item);
    expect(vi.mocked(setChatPrefill)).toHaveBeenLastCalledWith('Revise the following part of "Notes": "body" — ');
    await waitFor(() => expect(document.activeElement).toBe(document.querySelector("[data-composer-input]")));
  });

  it("a running PDF export shows as a disabled menu item", async () => {
    let finish!: (blob: Blob) => void;
    vi.mocked(fetchDocumentExport).mockImplementationOnce(() => new Promise<Blob>((resolve) => (finish = resolve)));
    vi.spyOn(localSink, "save").mockResolvedValue({ ok: true });
    render(<ChatArtifactDocument artifact={artifact} />);
    openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: "Download as PDF" }));
    await waitFor(() => expect(screen.queryAllByRole("menuitem")).toHaveLength(0));
    openMenu();
    const busy = await screen.findByRole("menuitem", { name: "Download as PDF" });
    expect(busy.getAttribute("aria-disabled")).toBe("true");
    finish(new Blob(["x"]));
    await waitFor(() => expect(screen.getByRole("menuitem", { name: "Download as PDF" }).getAttribute("aria-disabled")).toBeNull());
  });
});
