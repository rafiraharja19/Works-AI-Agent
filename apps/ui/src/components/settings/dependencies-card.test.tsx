// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DependenciesCard, openDownloadPage, parseDiff } from "@/components/settings/dependencies-card";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const agent = (over: Record<string, unknown>) => ({ agent: "claude", name: "Claude Code", installed: "2.1.336", latest: "2.1.337", needs_update: true, can_update: true, update_command: null, download_url: null, status: "update_available", error: null, ...over });
const AGENTS = {
  agents: [
    agent({}),
    agent({ agent: "codex", name: "Codex", installed: "0.45.0", latest: "0.46.0", can_update: false, update_command: "npm install -g @openai/codex@latest" }),
    agent({ agent: "ollama", name: "Ollama", installed: "0.12.6", latest: "0.12.6", needs_update: false, can_update: false, status: "up_to_date", download_url: "https://ollama.com/download" }),
    agent({ agent: "lmstudio", name: "LM Studio", installed: "0.3.28", latest: null, needs_update: false, can_update: false, status: "check_unavailable", download_url: "https://lmstudio.ai/download" }),
  ],
};
const rule = (over: Record<string, unknown>) => ({ rule: "ponytail", installed_sha: "3f9a1c0d2e4b", latest_sha: "8b21e7a4c9d0", needs_update: true, status: "update_available", error: null, source: "bundled", ...over });
const RULES = { rules: [rule({}), rule({ rule: "caveman", installed_sha: "c70de5a19b36", latest_sha: "c70de5a19b36", needs_update: false, status: "up_to_date", source: "override" })] };
const HASH = "a".repeat(64);
const preview = (over: Record<string, unknown> = {}) => ({ ...rule({}), size_old: 1200, size_new: 1300, lines_changed: 3, changes: [], diff: ["@@ -1,2 +1,2 @@", " same", "-old <b>bold</b>", "+new <img src=x onerror=alert(1)>"], truncated: false, preview_hash: HASH, ...over });
const base = (extra: Record<string, unknown> = {}) => ({ "GET /api/external-agents/versions": AGENTS, "GET /api/prompt-rules/versions": RULES, ...extra });
const row = (id: string) => within(document.querySelector(`[data-dependency="${id}"]`) as HTMLElement);
const err = (status: number, code: string) => new Response(JSON.stringify({ detail: { code, message: code } }), { status, headers: { "Content-Type": "application/json" } });

describe("DependenciesCard", () => {
  it("shows the right action per program and enables Update all", async () => {
    stubBackend(base());
    renderWithApp(<DependenciesCard />);
    await screen.findByText("Claude Code");
    expect((row("claude").getByRole("button", { name: "Update" }) as HTMLButtonElement).disabled).toBe(false);
    expect((row("codex").getByRole("button", { name: "Copy command" }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByText("npm install -g @openai/codex@latest")).toBeTruthy();
    expect(row("ollama").queryByRole("button", { name: "Update" })).toBeNull();
    expect((row("lmstudio").getByRole("button", { name: "Open download page" }) as HTMLButtonElement).disabled).toBe(false);
    expect(row("lmstudio").getByText("Latest version unknown")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Update all" }) as HTMLButtonElement).disabled).toBe(false);
    expect(document.querySelectorAll("[data-provider-logo]").length).toBeGreaterThanOrEqual(6);
  });

  it("disables Update all when nothing can be updated directly", async () => {
    stubBackend(base({ "GET /api/external-agents/versions": { agents: AGENTS.agents.map((a) => ({ ...a, can_update: false })) } }));
    renderWithApp(<DependenciesCard />);
    await screen.findByText("Claude Code");
    expect((screen.getByRole("button", { name: "Update all" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("updates without a dialog, sends confirm:true and shows the result inline", async () => {
    const calls = stubBackend(base({ "POST /api/external-agents/claude/update": { agent: "claude", ok: true, from_version: "2.1.336", to_version: "2.1.337", error: null, output: "" } }));
    renderWithApp(<DependenciesCard />);
    await screen.findByText("Claude Code");
    fireEvent.click(row("claude").getByRole("button", { name: "Update" }));
    await screen.findByText(/Updated Claude Code 2\.1\.336/);
    expect(calls.find((c) => c.key === "POST /api/external-agents/claude/update")?.body).toEqual({ confirm: true });
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("shows an indeterminate progress bar and locks the other buttons while updating", async () => {
    let finish: (value: Response) => void = () => {};
    stubBackend(base());
    const inner = globalThis.fetch;
    vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => (String(input).endsWith("/claude/update") ? new Promise<Response>((resolve) => (finish = resolve)) : inner(input, init)));
    renderWithApp(<DependenciesCard />);
    await screen.findByText("Claude Code");
    fireEvent.click(row("claude").getByRole("button", { name: "Update" }));
    const bar = await screen.findByRole("progressbar");
    expect(bar.hasAttribute("aria-valuenow")).toBe(false);
    expect((screen.getByRole("button", { name: "Check again" }) as HTMLButtonElement).disabled).toBe(true);
    expect((row("codex").getByRole("button", { name: "Copy command" }) as HTMLButtonElement).disabled).toBe(true);
    finish(new Response(JSON.stringify({ agent: "claude", ok: true, from_version: "1", to_version: "2", error: null, output: "" }), { status: 200 }));
    await waitFor(() => expect(screen.queryByRole("progressbar")).toBeNull());
  });

  it("shows a failed update with output and a Retry button", async () => {
    stubBackend(base({ "POST /api/external-agents/claude/update": { agent: "claude", ok: false, from_version: "2.1.336", to_version: null, error: "update_failed", output: "EACCES denied" } }));
    renderWithApp(<DependenciesCard />);
    await screen.findByText("Claude Code");
    fireEvent.click(row("claude").getByRole("button", { name: "Update" }));
    await screen.findByText(/Update failed/);
    expect(screen.getByText("EACCES denied")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
  });

  it("copies the command", async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    stubBackend(base());
    renderWithApp(<DependenciesCard />);
    await screen.findByText("Claude Code");
    fireEvent.click(row("codex").getByRole("button", { name: "Copy command" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("npm install -g @openai/codex@latest"));
    await screen.findByText("Copied");
  });

  it("opens download pages only over https", () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    expect(openDownloadPage("http://ollama.com/download")).toBe(false);
    expect(openDownloadPage("javascript:alert(1)")).toBe(false);
    expect(openDownloadPage("https://ollama.com/download")).toBe(true);
    expect(open).toHaveBeenCalledTimes(1);
    expect(open.mock.calls[0]?.[2]).toContain("noopener");
  });

  it("renders the diff as plain text and numbers the lines", async () => {
    stubBackend(base({ "GET /api/prompt-rules/ponytail/preview": preview() }));
    renderWithApp(<DependenciesCard />);
    await screen.findByText("Claude Code");
    fireEvent.click(row("ponytail").getByRole("button", { name: "Preview" }));
    const diff = await screen.findByRole("region", { name: /diff/i });
    expect(diff.textContent).toContain("old <b>bold</b>");
    expect(diff.querySelector("b, img")).toBeNull();
    await waitFor(() => expect((row("ponytail").getByRole("button", { name: "Apply update" }) as HTMLButtonElement).disabled).toBe(false));
  });

  it("keeps Apply disabled for a long diff until it is scrolled to the end, then sends preview_hash", async () => {
    const lines = Array.from({ length: 30 }, (_, i) => `+line ${i}`);
    const calls = stubBackend(
      base({
        "GET /api/prompt-rules/ponytail/preview": preview({ diff: ["@@ -1,0 +1,30 @@", ...lines], lines_changed: 30 }),
        "POST /api/prompt-rules/ponytail/update": { rule: "ponytail", ok: true, from_sha: "3f9a1c0d2e4b", to_sha: "8b21e7a4c9d0", error: null },
      }),
    );
    const sizes = vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(1000);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(100);
    renderWithApp(<DependenciesCard />);
    await screen.findByText("Claude Code");
    fireEvent.click(row("ponytail").getByRole("button", { name: "Preview" }));
    const diff = await screen.findByRole("region", { name: /diff/i });
    expect((row("ponytail").getByRole("button", { name: "Apply update" }) as HTMLButtonElement).disabled).toBe(true);
    vi.spyOn(HTMLElement.prototype, "scrollTop", "get").mockReturnValue(900);
    fireEvent.scroll(diff);
    await waitFor(() => expect((row("ponytail").getByRole("button", { name: "Apply update" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(row("ponytail").getByRole("button", { name: "Apply update" }));
    await screen.findByText(/rules updated 3f9a1c0d2e4b/);
    expect(calls.find((c) => c.key === "POST /api/prompt-rules/ponytail/update")?.body).toEqual({ confirm: true, preview_hash: HASH });
    sizes.mockRestore();
  });

  it("blocks Apply when the diff is truncated", async () => {
    stubBackend(base({ "GET /api/prompt-rules/ponytail/preview": preview({ truncated: true }) }));
    renderWithApp(<DependenciesCard />);
    await screen.findByText("Claude Code");
    fireEvent.click(row("ponytail").getByRole("button", { name: "Preview" }));
    await screen.findByText(/too large to review in full/);
    expect((row("ponytail").getByRole("button", { name: "Apply update" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("asks to preview again on 409 preview_changed", async () => {
    stubBackend(base({ "GET /api/prompt-rules/ponytail/preview": preview(), "POST /api/prompt-rules/ponytail/update": () => err(409, "preview_changed") }));
    renderWithApp(<DependenciesCard />);
    await screen.findByText("Claude Code");
    fireEvent.click(row("ponytail").getByRole("button", { name: "Preview" }));
    await screen.findByRole("region", { name: /diff/i });
    await waitFor(() => expect((row("ponytail").getByRole("button", { name: "Apply update" }) as HTMLButtonElement).disabled).toBe(false)); // diff fits: gate opens after the first layout check
    fireEvent.click(row("ponytail").getByRole("button", { name: "Apply update" }));
    await screen.findByText(/preview is out of date/i);
    expect(row("ponytail").getByRole("button", { name: /Preview again/ })).toBeTruthy();
  });

  it("re-arms the scroll gate after Preview again and dims the outdated diff", async () => {
    const long = (hash: string) => preview({ diff: ["@@ -1,0 +1,30 @@", ...Array.from({ length: 30 }, (_, i) => `+line ${i}`)], lines_changed: 30, preview_hash: hash });
    let fetched = 0;
    stubBackend(base({ "GET /api/prompt-rules/ponytail/preview": () => long(++fetched === 1 ? HASH : "b".repeat(64)), "POST /api/prompt-rules/ponytail/update": () => err(409, "preview_changed") }));
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(1000);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(100);
    const top = vi.spyOn(HTMLElement.prototype, "scrollTop", "get").mockReturnValue(0);
    const apply = () => row("ponytail").getByRole("button", { name: "Apply update" }) as HTMLButtonElement;
    renderWithApp(<DependenciesCard />);
    await screen.findByText("Claude Code");
    fireEvent.click(row("ponytail").getByRole("button", { name: "Preview" }));
    const diff = await screen.findByRole("region", { name: /diff/i });
    expect(diff.tabIndex).toBe(0); // keyboard: focus, then PageDown/End
    top.mockReturnValue(900);
    fireEvent.scroll(diff);
    await waitFor(() => expect(apply().disabled).toBe(false));
    fireEvent.click(apply());
    await screen.findByText(/preview is out of date/i);
    expect(screen.getByText("Outdated")).toBeTruthy();
    expect(screen.getByRole("region", { name: /diff/i }).className).toContain("opacity-50");
    top.mockReturnValue(0);
    fireEvent.click(row("ponytail").getByRole("button", { name: /Preview again/ }));
    await waitFor(() => expect(screen.getByRole("region", { name: /diff/i }).className).not.toContain("opacity-50"));
    expect(apply().disabled).toBe(true);
    expect(screen.queryByText("Outdated")).toBeNull();
    top.mockReturnValue(900);
    fireEvent.scroll(screen.getByRole("region", { name: /diff/i }));
    await waitFor(() => expect(apply().disabled).toBe(false));
  });

  it("gates even a short diff when it overflows the box", async () => {
    stubBackend(base({ "GET /api/prompt-rules/ponytail/preview": preview() }));
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(500);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(100);
    vi.spyOn(HTMLElement.prototype, "scrollTop", "get").mockReturnValue(0);
    renderWithApp(<DependenciesCard />);
    await screen.findByText("Claude Code");
    fireEvent.click(row("ponytail").getByRole("button", { name: "Preview" }));
    await screen.findByRole("region", { name: /diff/i });
    expect((row("ponytail").getByRole("button", { name: "Apply update" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows the injection guard reason as plain text", async () => {
    stubBackend(base({ "GET /api/prompt-rules/ponytail/preview": preview({ status: "rejected", error: "unsafe_content", latest_sha: "8b21e7a4c9d0", diff: [], preview_hash: null, detail: [{ label: "ignore previous <b>x</b>", line: 42 }] }) }));
    renderWithApp(<DependenciesCard />);
    await screen.findByText("Claude Code");
    fireEvent.click(row("ponytail").getByRole("button", { name: "Preview" }));
    await screen.findByText(/Blocked by the injection guard/);
    expect(screen.getByText(/Line 42/).textContent).toContain("ignore previous <b>x</b>");
  });

  it("Check again asks the backend to bypass its cache", async () => {
    stubBackend(base());
    renderWithApp(<DependenciesCard />);
    await screen.findByText("Claude Code");
    const urls = () => vi.mocked(fetch).mock.calls.map((c) => String(c[0]));
    expect(urls().some((u) => u.includes("refresh=1"))).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: /Check again/ }));
    await waitFor(() => expect(urls().filter((u) => u.includes("refresh=1")).length).toBe(2));
  });

  it("resets an override to built-in without a dialog", async () => {
    const calls = stubBackend(base({ "POST /api/prompt-rules/caveman/reset": { rule: "caveman", ok: true, from_sha: "c70de5a19b36", to_sha: "0123456789ab", error: null } }));
    renderWithApp(<DependenciesCard />);
    await screen.findByText("Claude Code");
    expect(row("ponytail").queryByRole("button", { name: "Reset to built-in" })).toBeNull();
    fireEvent.click(row("caveman").getByRole("button", { name: "Reset to built-in" }));
    await screen.findByText(/^Caveman reset to built-in/);
    expect(calls.find((c) => c.key === "POST /api/prompt-rules/caveman/reset")?.body).toEqual({ confirm: true });
  });

  it("shows an error with Retry when the version check fails", async () => {
    stubBackend({});
    renderWithApp(<DependenciesCard />);
    expect((await screen.findAllByRole("button", { name: "Retry" })).length).toBeGreaterThan(0);
  });
});

describe("parseDiff", () => {
  it("numbers old and new lines from the hunk header", () => {
    expect(parseDiff(["@@ -10,2 +20,2 @@", " a", "-b", "+c"]).map((r) => [r.kind, r.oldNo, r.newNo, r.text])).toEqual([
      ["@", "", "", "@@ -10,2 +20,2 @@"],
      [" ", 10, 20, "a"],
      ["-", 11, "", "b"],
      ["+", "", 21, "c"],
    ]);
  });
});
