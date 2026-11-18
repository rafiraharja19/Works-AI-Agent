// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EnvironmentCard } from "@/components/inspector/environment-card";
import { GitRow } from "@/components/inspector/git-row";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const git = { branch: "feat", is_worktree: true, repo: "me/works", branches: ["feat", "main"], worktrees: [{ path: "D:/w/main", branch: "main", head: "abc" }, { path: "D:/w/feat", branch: "feat", head: "def" }] };
const base = {
  "GET /api/conversations/c1/git": { git },
  "GET /api/conversations/c1/git/pr": { github: "connected", pr: { number: 123, title: "Add x", url: "https://github.com/me/works/pull/123", ci: "failure" } },
};
const open = async () => {
  fireEvent.pointerDown(await screen.findByRole("button", { name: "Branch and worktree" }), { button: 0, ctrlKey: false });
  return screen.findByRole("menu");
};

describe("GitRow", () => {
  it("menampilkan cabang, pill worktree, repo, dan #PR dengan titik CI; bukan repo = tersembunyi", async () => {
    stubBackend(base);
    const { unmount } = renderWithApp(<GitRow conversationId="c1" pending={false} folder="D:/w/feat" />, "/chat");
    expect(await screen.findByText("feat")).toBeTruthy();
    expect(screen.getByText("worktree")).toBeTruthy();
    expect(screen.getByText("me/works")).toBeTruthy();
    const pr = await screen.findByRole("button", { name: "Open pull request #123, CI failed" });
    expect(pr.querySelector("[data-ci=failure]")).toBeTruthy();
    unmount();
    const calls = stubBackend({ "GET /api/conversations/c1/git": { git: null } });
    renderWithApp(<GitRow conversationId="c1" pending={false} folder="D:/x" />, "/chat");
    await waitFor(() => expect(calls.length).toBe(1));
    expect(screen.queryByRole("button", { name: "Branch and worktree" })).toBeNull();
  });

  it("klik #123 membuka URL PR di browser sistem", async () => {
    stubBackend(base);
    const openSpy = vi.fn();
    vi.stubGlobal("open", openSpy);
    renderWithApp(<GitRow conversationId="c1" pending={false} folder="D:/w/feat" />, "/chat");
    fireEvent.click(await screen.findByRole("button", { name: /Open pull request #123/ }));
    expect(openSpy).toHaveBeenCalledWith("https://github.com/me/works/pull/123", "_blank", "noopener,noreferrer");
  });

  it("Connect GitHub membuka katalog; tanpa baris repo", async () => {
    stubBackend({ ...base, "GET /api/conversations/c1/git/pr": { github: "not_connected", catalog_id: "github" } });
    const { router } = renderWithApp(<GitRow conversationId="c1" pending={false} folder="D:/w/feat" />, "/chat");
    fireEvent.click(await screen.findByRole("button", { name: "Connect GitHub" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/knowledge"));
    expect(router.state.location.search).toMatchObject({ tab: "skills", view: "catalog", item: "github" });
    expect(screen.queryByText("me/works")).toBeNull();
  });

  it("ganti branch sukses: POST switch lalu memuat ulang git", async () => {
    const calls = stubBackend({ ...base, "POST /api/conversations/c1/git/switch": { git } });
    renderWithApp(<GitRow conversationId="c1" pending={false} folder="D:/w/feat" />, "/chat");
    await open();
    fireEvent.click(screen.getByRole("menuitem", { name: "main" }));
    await waitFor(() => expect(calls.find((c) => c.key === "POST /api/conversations/c1/git/switch")?.body).toEqual({ branch: "main" }));
    await waitFor(() => expect(calls.filter((c) => c.key === "GET /api/conversations/c1/git").length).toBeGreaterThanOrEqual(2));
  });

  it("ganti branch kotor: galat 12px di popover, menu tetap terbuka", async () => {
    stubBackend({
      ...base,
      "POST /api/conversations/c1/git/switch": () => new Response(JSON.stringify({ detail: { code: "git_dirty", message: "Commit atau simpan perubahan dulu." } }), { status: 409, headers: { "Content-Type": "application/json" } }),
    });
    renderWithApp(<GitRow conversationId="c1" pending={false} folder="D:/w/feat" />, "/chat");
    await open();
    fireEvent.click(screen.getByRole("menuitem", { name: "main" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("uncommitted changes");
    expect(alert.className).toContain("text-destructive-text");
    expect(screen.getByRole("menu")).toBeTruthy();
  });

  it("pilih worktree memanggil PUT work-folder lalu memuat ulang folder dan git", async () => {
    const calls = stubBackend({ ...base, "GET /api/conversations/c1/work-folder": { work_folder: "D:/w/feat", is_default: false }, "PUT /api/conversations/c1/work-folder": { work_folder: "D:/w/main", is_default: false } });
    renderWithApp(<GitRow conversationId="c1" pending={false} folder="D:/w/feat" />, "/chat");
    await open();
    fireEvent.click(screen.getByText("D:/w/main"));
    await waitFor(() => expect(calls.find((c) => c.key === "PUT /api/conversations/c1/work-folder")?.body).toEqual({ path: "D:/w/main" }));
    await waitFor(() => expect(calls.filter((c) => c.key === "GET /api/conversations/c1/git").length).toBeGreaterThanOrEqual(2));
  });

  it("Esc menutup popover dan fokus kembali ke pemicu", async () => {
    stubBackend(base);
    renderWithApp(<GitRow conversationId="c1" pending={false} folder="D:/w/feat" />, "/chat");
    const trigger = await screen.findByRole("button", { name: "Branch and worktree" });
    await open();
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it("memuat ulang git saat giliran selesai dan tiap 15 detik", async () => {
    const calls = stubBackend(base);
    const Harness = () => {
      const [pending, setPending] = useState(true);
      return (
        <>
          <button onClick={() => setPending(false)}>done</button>
          <GitRow conversationId="c1" pending={pending} folder="D:/w/feat" />
        </>
      );
    };
    const view = renderWithApp(<Harness />, "/chat");
    await screen.findByText("feat");
    const gets = () => calls.filter((c) => c.key === "GET /api/conversations/c1/git").length;
    const before = gets();
    fireEvent.click(screen.getByText("done"));
    await waitFor(() => expect(gets()).toBeGreaterThan(before));
    const opts = view.client.getQueryCache().find({ queryKey: ["git", "c1"] })?.observers[0]?.options as { refetchInterval?: number } | undefined;
    expect(opts?.refetchInterval).toBe(15000);
  });

  it("EnvironmentCard menampilkan baris Git di bawah folder", async () => {
    stubBackend({
      ...base,
      "GET /api/conversations/c1/model": { model: "m", available: [] },
      "GET /api/conversations/c1/work-folder": { work_folder: "D:/w/feat", is_default: false },
      "GET /api/remote": { enabled: false, hostname: null },
    });
    renderWithApp(<EnvironmentCard conversationId="c1" />, "/chat");
    expect(await screen.findByRole("button", { name: "Branch and worktree" })).toBeTruthy();
  });
});
