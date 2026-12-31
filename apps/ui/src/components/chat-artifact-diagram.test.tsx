// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ChatArtifactDiagram } from "@/components/chat-artifact-diagram";
import { PreviewThemeContext } from "@/lib/use-code-theme";

vi.mock("mermaid", () => ({
  default: {
    initialize: vi.fn(),
    parse: vi.fn(async (code: string) => !code.includes("broken")),
    render: vi.fn(async (_id: string, code: string) => ({
      svg: `<svg viewBox="0 0 200 ${code.includes("tall") ? 900 : 100}"><g class="node" id="n1"><rect></rect></g></svg>`,
    })),
  },
}));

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

const artifact = (content: string, title?: string) => ({ type: "diagram", title, content });
const drawn = () => waitFor(() => expect(document.querySelector("g.node")).toBeTruthy());
const openMenu = () => fireEvent.keyDown(screen.getByRole("button", { name: "More actions" }), { key: "Enter" });

describe("inline diagram card", () => {
  it("has a headed frame with Copy, More actions and Expand to panel", async () => {
    const onExpand = vi.fn();
    render(<ChatArtifactDiagram artifact={artifact("flowchart LR; a-->b", "Sign-in flow")} variant="inline" onExpand={onExpand} />);
    await drawn();
    const header = document.querySelector("[data-chat-block='diagram'] > header")!;
    expect(header.textContent).toBe("Sign-in flowDiagram");
    for (const name of ["Copy diagram code", "More actions", "Expand to panel"]) {
      expect(header.contains(screen.getByRole("button", { name }))).toBe(true);
    }
    fireEvent.click(screen.getByRole("button", { name: "Expand to panel" }));
    expect(onExpand).toHaveBeenCalledOnce();
  });

  it("shows the type once and no Expand for a fenced block", async () => {
    render(<ChatArtifactDiagram artifact={artifact("flowchart LR; fence-->b", "Diagram")} variant="inline" />);
    await drawn();
    expect(document.querySelector("[data-chat-block='diagram'] > header")!.textContent).toBe("Diagram");
    expect(screen.queryByRole("button", { name: "Expand to panel" })).toBeNull();
  });

  it("menu holds Save as SVG, Save as PNG and a checkable View source", async () => {
    render(<ChatArtifactDiagram artifact={artifact("flowchart LR; menu-->b")} variant="inline" />);
    await drawn();
    openMenu();
    expect((await screen.findAllByRole("menuitem")).map((item) => item.textContent?.trim())).toEqual(["Save as SVG", "Save as PNG"]);
    const view = screen.getByRole("menuitemcheckbox", { name: "View source" });
    expect(view.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(view);
    await waitFor(() => expect(document.querySelector("[data-diagram-source]")?.textContent).toContain("menu-->b"));
    openMenu();
    fireEvent.click(await screen.findByRole("menuitemcheckbox", { name: "View source" }));
    await waitFor(() => expect(document.querySelector("[data-diagram-source]")).toBeNull());
  });

  it("copies the diagram code", async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const onEvent = vi.fn();
    render(<ChatArtifactDiagram artifact={artifact("flowchart LR; copy-->b")} variant="inline" onEvent={onEvent} />);
    fireEvent.click(screen.getByRole("button", { name: "Copy diagram code" }));
    await waitFor(() => expect(onEvent).toHaveBeenCalledWith("copy"));
    expect(writeText).toHaveBeenCalledWith("flowchart LR; copy-->b");
  });

  it("zoom group scales the drawing and reset shows the percentage", async () => {
    render(<ChatArtifactDiagram artifact={artifact("flowchart LR; zoom-->b")} variant="inline" />);
    await drawn();
    const box = () => (document.querySelector("g.node")!.closest("svg")!.parentElement as HTMLElement).style.width;
    expect(box()).toBe("200px");
    const reset = screen.getByRole("button", { name: "Reset zoom" });
    fireEvent.click(screen.getByRole("button", { name: "Zoom in on diagram" }));
    expect(box()).toBe("250px");
    expect(reset.textContent).toBe("125%");
    fireEvent.click(screen.getByRole("button", { name: "Zoom out on diagram" }));
    fireEvent.click(screen.getByRole("button", { name: "Zoom out on diagram" }));
    expect(box()).toBe("150px");
    fireEvent.click(reset);
    expect(box()).toBe("200px");
  });

  it("keeps a bottom space as tall as the zoom group under the drawing", async () => {
    vi.stubGlobal("ResizeObserver", class {
      constructor(private run: () => void) {}
      observe() { this.run(); }
      disconnect() {}
    });
    const height = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(30);
    render(<ChatArtifactDiagram artifact={artifact("flowchart LR; pad-->b")} variant="inline" />);
    await drawn();
    const scroller = document.querySelector<HTMLElement>("[data-diagram-canvas] > div")!;
    await waitFor(() => expect(scroller.style.paddingBottom).toBe("48px"));
    height.mockRestore();
    vi.unstubAllGlobals();
  });

  it("offers Fit to screen in the card footer for tall diagrams only", async () => {
    render(<ChatArtifactDiagram artifact={artifact("flowchart TD; tall-->b")} variant="inline" />);
    const fit = await screen.findByRole("button", { name: "Fit to screen" });
    expect(fit.closest("footer")).toBeTruthy();
    fireEvent.click(fit);
    expect(fit.getAttribute("aria-pressed")).toBe("true");
  });

  it("failed render shows the callout, Try to fix, and a menu with View source only", async () => {
    const onRepair = vi.fn();
    render(<ChatArtifactDiagram artifact={artifact("broken one")} variant="inline" onRepair={onRepair} />);
    const fix = await screen.findByRole("button", { name: "Try to fix" });
    expect(document.querySelector("[data-diagram-error]")!.textContent).toContain("Could not draw this diagram. Invalid Mermaid syntax");
    expect(screen.queryByRole("group", { name: "Zoom" })).toBeNull();
    fireEvent.click(fix);
    expect(onRepair).toHaveBeenCalledWith("broken one", "Invalid Mermaid syntax");
    openMenu();
    expect(await screen.findByRole("menuitemcheckbox", { name: "View source" })).toBeTruthy();
    expect(screen.queryAllByRole("menuitem")).toHaveLength(0);
  });

  it("failed render without a repair handler has no Try to fix", async () => {
    render(<ChatArtifactDiagram artifact={artifact("broken two")} variant="inline" />);
    await waitFor(() => expect(document.querySelector("[data-diagram-error]")).toBeTruthy());
    expect(screen.queryByRole("button", { name: "Try to fix" })).toBeNull();
  });
});

describe("diagram di tab berkas bertema lain (34.18e)", () => {
  afterEach(() => delete document.documentElement.dataset.theme);

  it("digambar memakai tema wadah, bukan tema aplikasi, dan layar penuhnya ikut", async () => {
    const mermaid = (await import("mermaid")).default;
    document.documentElement.dataset.theme = "dark";
    const diagram = <ChatArtifactDiagram artifact={artifact("flowchart LR; scoped-->b")} />;
    const view = render(diagram);
    await drawn();
    expect(vi.mocked(mermaid.initialize).mock.lastCall![0].themeVariables.darkMode).toBe(true);
    view.rerender(<PreviewThemeContext.Provider value="light">{diagram}</PreviewThemeContext.Provider>);
    await waitFor(() => expect(vi.mocked(mermaid.initialize).mock.lastCall![0].themeVariables.darkMode).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Expand to fullscreen" }));
    expect(screen.getByRole("dialog").getAttribute("data-theme")).toBe("light");
  });
});

describe("panel diagram", () => {
  it("opens a radius-16 fullscreen dialog with one exit button and keeps the node highlight", async () => {
    const onEvent = vi.fn();
    render(<ChatArtifactDiagram artifact={artifact("flowchart LR; full-->b", "Flow")} onEvent={onEvent} />);
    await drawn();
    fireEvent.click(document.querySelector("g.node rect")!);
    expect(document.querySelector("g.node")!.classList.contains("works-node-selected")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Expand to fullscreen" }));
    const dialog = screen.getByRole("dialog", { name: "Flow" });
    expect(onEvent).toHaveBeenCalledWith("expand", "fullscreen");
    expect(dialog.firstElementChild!.className).toContain("rounded-2xl");
    expect(screen.getAllByRole("button", { name: "Exit fullscreen" })).toHaveLength(1);
    expect(dialog.querySelector("g.node")!.classList.contains("works-node-selected")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Exit fullscreen" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Expand to fullscreen" }));
  });
});

// Reduced motion memberi semua elemen `transition-duration: 0.01ms`; Mermaid mengukur tepat sesudah menulis gaya, jadi tanpa
// pengecualian ini ukuran lama yang terbaca, viewBox salah, dan kartu tampak kosong.
describe("ukuran diagram saat reduced motion", () => {
  it("styles.css mematikan transisi di div ukur Mermaid (`#d` + id render)", async () => {
    render(<ChatArtifactDiagram artifact={artifact("flowchart LR; motion-->b")} variant="inline" />);
    await drawn();
    const mermaid = (await import("mermaid")).default;
    expect(vi.mocked(mermaid.render).mock.lastCall?.[0]).toMatch(/^mermaid-/);
    const css = readFileSync(resolve(__dirname, "../styles.css"), "utf8");
    expect(css).toMatch(/\[id\^="dmermaid-"\] \*\s*\{\s*transition-property: none !important;/);
  });
});
