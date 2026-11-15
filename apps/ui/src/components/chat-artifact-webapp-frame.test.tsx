// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { ChatArtifactWebApp, WEBAPP_LOAD_TIMEOUT_MS } from "@/components/chat-artifact-webapp";
import { renderWithApp } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const app = { type: "web-app", title: "Todo", content: "<p>hi</p>", source: { type: "plugin", name: "Planner" } };

describe("WebAppFrame (K5)", () => {
  it("names its source and shows the suggestion permission row", async () => {
    renderWithApp(<ChatArtifactWebApp artifact={app} variant="inline" />);
    expect(await screen.findByText("From Planner")).toBeTruthy();
    expect(screen.getByText(/can suggest messages/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Allow" })).toBeTruthy();
  });

  it("times out with Retry and Open in panel, and Retry remounts the iframe", async () => {
    const onOpenPanel = vi.fn();
    // jsdom langsung memicu load pada iframe; cegat di fase tangkap agar React tidak pernah melihatnya.
    const swallow = (event: Event) => event.stopPropagation();
    document.addEventListener("load", swallow, true);
    onTestFinished(() => document.removeEventListener("load", swallow, true));
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderWithApp(<ChatArtifactWebApp artifact={app} variant="inline" onOpenPanel={onOpenPanel} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });
    expect(screen.getByTitle("Todo")).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(WEBAPP_LOAD_TIMEOUT_MS + 10);
    });
    expect(screen.getByRole("alert").textContent).toContain("too long");
    fireEvent.click(screen.getByRole("button", { name: "Open in panel" }));
    expect(onOpenPanel).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByTitle("Todo")).toBeTruthy();
  });

  it("tampil sebagai placeholder sampai masuk viewport, baru memasang iframe", async () => {
    let notify: (entries: Array<{ isIntersecting: boolean }>) => void = () => undefined;
    class FakeObserver {
      constructor(callback: typeof notify) {
        notify = callback;
      }
      observe() {}
      disconnect() {}
    }
    vi.stubGlobal("IntersectionObserver", FakeObserver);
    onTestFinished(() => void vi.unstubAllGlobals());
    renderWithApp(<ChatArtifactWebApp artifact={app} variant="inline" />);
    expect(await screen.findByText("Interactive app")).toBeTruthy();
    expect(screen.queryByTitle("Todo")).toBeNull();
    act(() => notify([{ isIntersecting: true }]));
    expect(screen.getByTitle("Todo")).toBeTruthy();
  });

  it("baris izin: Allow menjadi Allowed dan nonaktif, hanya lewat klik tepercaya", async () => {
    renderWithApp(<ChatArtifactWebApp artifact={app} variant="inline" />);
    const allow = await screen.findByRole("button", { name: "Allow" });
    // fireEvent menghasilkan event tak tepercaya (isTrusted=false): izin tidak boleh berubah.
    fireEvent.click(allow);
    expect(screen.queryByRole("button", { name: "Allowed" })).toBeNull();
  });

  it("does not time out once the iframe has loaded", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderWithApp(<ChatArtifactWebApp artifact={app} variant="inline" />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });
    fireEvent.load(screen.getByTitle("Todo"));
    act(() => {
      vi.advanceTimersByTime(WEBAPP_LOAD_TIMEOUT_MS + 10);
    });
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("WebAppFrame dokumen terpisah", () => {
  it("memuat /webapp-frame.html (bukan srcdoc) ber-sandbox tanpa allow-same-origin, dan mengirim HTML hanya setelah dokumen siap", async () => {
    renderWithApp(<ChatArtifactWebApp artifact={app} variant="panel" />);
    const iframe = (await screen.findByTitle("Todo")) as HTMLIFrameElement;
    expect(iframe.getAttribute("srcdoc")).toBeNull();
    expect(iframe.getAttribute("src")).toMatch(/webapp-frame\.html$/);
    expect(iframe.getAttribute("sandbox")).toBe("allow-scripts");
    const post = vi.fn();
    Object.defineProperty(iframe, "contentWindow", { value: { postMessage: post }, configurable: true });
    const send = (source: unknown) => act(() => void window.dispatchEvent(new MessageEvent("message", { data: { source: "__works_webapp_ready__" }, source: source as Window })));
    send(window); // bukan dari iframe: diabaikan
    expect(post).not.toHaveBeenCalled();
    send(iframe.contentWindow);
    expect(post).toHaveBeenCalledOnce();
    const [message] = post.mock.calls[0];
    expect(message.source).toBe("__works_webapp_html__");
    expect(message.html).toContain("<p>hi</p>");
    expect(message.html).toContain("window.sendPrompt");
  });
});
