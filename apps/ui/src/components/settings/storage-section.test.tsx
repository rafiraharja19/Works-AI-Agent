// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StorageSection } from "@/components/settings/storage-section";
import { folderState, sectionsOf, toggleNode, type StorageNode } from "@/lib/storage";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const GB = 1024 ** 3;
const leaf = (id: string, name: string, size: number, status: "safe" | "check" | "keep", loses: string | null = null): StorageNode => ({ id, name, size, status, reason: `Why ${name}.`, loses, location: `C:/x/${name}` });
const folder = (id: string, name: string, children: StorageNode[]): StorageNode => ({ id, name, size: children.reduce((sum, child) => sum + child.size, 0), status: null, reason: null, loses: null, location: null, children });

const tree = [
  folder("works", "Works data", [
    folder("backups", "backups", [leaf("backup", "works-1.db", 100, "check", "You can no longer restore this backup.")]),
    leaf("cache", "Browser cache", GB, "safe"),
    leaf("db", "works.db", 500, "keep"),
  ]),
  folder("copies", "Coding task copies", [folder("proj", "proj", [leaf("unmerged", "task-7", 200, "check", "2 commits are lost for good. They cannot be recovered."), leaf("merged", "task-8", 300, "safe")])]),
];

const view = (over: Record<string, unknown> = {}) => ({
  state: "done",
  started_at: "2026-01-01T00:00:00Z",
  progress: { entries: 9, current: "" },
  result: { tree, notes: [], disk_free: 33 * GB, finished_at: "2026-01-01T00:00:01Z" },
  clean: { state: "idle", started_at: null, progress: { done: 0, total: 0, current: "" }, result: null },
  ...over,
});

const item = (name: string) => screen.getByRole("treeitem", { name: new RegExp(name) });
const box = (name: string) => item(name).getAttribute("aria-checked");

describe("storage selection (ST-3)", () => {
  it("a folder ticks only its safe items, and unticking keeps a Check item ticked by hand", () => {
    const [works, copies] = tree;
    expect([...toggleNode(works!, new Set())]).toEqual(["cache"]);
    expect([...toggleNode(works!, new Set(["cache", "backup"]))]).toEqual(["backup"]);
    expect(folderState(copies!, new Set(["merged"]))).toBe("all");
    expect(folderState(folder("f", "f", [leaf("a", "a", 1, "check")]), new Set())).toBeNull();
    expect([...toggleNode(leaf("k", "k", 1, "keep"), new Set())]).toEqual([]);
  });

  it("splits what is deleted from what goes to the Recycle Bin, and finds permanent loss", () => {
    const parts = sectionsOf(tree, new Set(["backup", "cache", "unmerged"]));
    expect(parts.recycled.map((entry) => entry.node.id)).toEqual(["backup"]);
    expect(parts.deleted.map((entry) => entry.node.id)).toEqual(["cache", "unmerged"]);
    expect(parts.permanent.map((entry) => entry.node.id)).toEqual(["unmerged"]);
  });
});

describe("Storage pane", () => {
  it("ticks Check items one by one and never a Keep item", async () => {
    stubBackend({ "GET /api/storage": view() });
    renderWithApp(<StorageSection />);
    fireEvent.click(await screen.findByRole("button", { name: "Select safe items" }));
    expect(box("Works data")).toBe("true");
    expect(screen.getByText(/2 selected/)).toBeTruthy();
    expect(item("works\\.db").hasAttribute("aria-checked")).toBe(false);
    fireEvent.keyDown(item("Coding task copies"), { key: "ArrowRight" });
    fireEvent.keyDown(item("proj"), { key: "ArrowRight" });
    expect(box("task-7")).toBe("false");
    fireEvent.keyDown(item("task-7"), { key: " " });
    expect(box("task-7")).toBe("true");
    expect(screen.getByText(/3 selected/)).toBeTruthy();
  });

  it("sends accept_loss only for the losses the dialog listed, after the extra tick", async () => {
    const calls = stubBackend({ "GET /api/storage": view(), "POST /api/storage/clean": view().clean });
    renderWithApp(<StorageSection />);
    fireEvent.click(await screen.findByRole("button", { name: "Select safe items" }));
    fireEvent.keyDown(item("Coding task copies"), { key: "ArrowRight" });
    fireEvent.keyDown(item("proj"), { key: "ArrowRight" });
    fireEvent.keyDown(item("task-7"), { key: " " });
    fireEvent.click(screen.getByRole("button", { name: "Clean…" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText(/2 commits are lost for good/)).toBeTruthy();
    const clean = within(dialog).getByRole("button", { name: "Clean" }) as HTMLButtonElement;
    expect(clean.disabled).toBe(true);
    await waitFor(() => expect(document.activeElement).toBe(within(dialog).getByRole("button", { name: "Cancel" })));
    fireEvent.click(within(dialog).getByRole("checkbox"));
    fireEvent.click(clean);
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/storage/clean")).toBe(true));
    const body = calls.find((call) => call.key === "POST /api/storage/clean")!.body as { ids: string[]; accept_loss: string[] };
    expect([...body.ids].sort()).toEqual(["cache", "merged", "unmerged"]);
    expect(body.accept_loss).toEqual(["unmerged"]);
  });

  it("reports a partial cleanup per item and asks for a new scan", async () => {
    const calls = stubBackend({
      "GET /api/storage": view({
        clean: {
          state: "done",
          started_at: "2026-01-01T00:00:02Z",
          progress: { done: 3, total: 3, current: "" },
          result: {
            items: [
              { id: "cache", name: "Browser cache", outcome: "cleaned", reason: null, freed: GB, recycled: 0 },
              { id: "merged", name: "task-8", outcome: "skipped", reason: "It is in use.", freed: 0, recycled: 0 },
              { id: "backup", name: "works-1.db", outcome: "failed", reason: "Access was denied.", freed: 0, recycled: 0 },
            ],
            freed_bytes: GB,
            recycled_bytes: 2 * 1024 * 1024,
            finished_at: "2026-01-01T00:00:09Z",
          },
        },
      }),
      "POST /api/storage/scan": view({ state: "running" }),
    });
    renderWithApp(<StorageSection />);
    const result = await screen.findByRole("region", { name: "Last cleanup" });
    expect(result.textContent).toContain("1.0 GB freed");
    expect(result.textContent).toContain("2 MB moved to the Recycle Bin");
    expect(result.textContent).toContain("It is in use.");
    expect(result.textContent).toContain("Access was denied.");
    expect(result.textContent).toContain("Used by Works");
    expect(screen.getByRole("button", { name: "Select safe items" })).toHaveProperty("disabled", true);
    fireEvent.click(within(result).getByRole("button", { name: "Scan again" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/storage/scan")).toBe(true));
  });

  it("drops the before and after sizes once a newer scan has replaced them", async () => {
    stubBackend({
      "GET /api/storage": view({
        clean: { state: "done", started_at: null, progress: { done: 1, total: 1, current: "" }, result: { items: [], freed_bytes: GB, recycled_bytes: 0, finished_at: "2026-01-01T00:00:00Z" } },
      }),
    });
    renderWithApp(<StorageSection />);
    const result = await screen.findByRole("region", { name: "Last cleanup" });
    expect(result.textContent).toContain("1.0 GB freed");
    expect(result.textContent).not.toContain("Used by Works");
  });

  it("offers Compact only when the backend reports it", async () => {
    stubBackend({ "GET /api/storage": view() });
    renderWithApp(<StorageSection />);
    fireEvent.click(await screen.findByRole("treeitem", { name: /works\.db/ }));
    expect(screen.getByText("Why works.db.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Compact" })).toBeNull();
    cleanup();

    const compact = { state: "idle", size_bytes: 500, reclaimable_bytes: 5 * 1024 * 1024, freed_bytes: null, message: null, finished_at: null };
    const calls = stubBackend({
      "GET /api/storage": view({ compact }),
      "POST /api/storage/compact": () => new Response(JSON.stringify({ detail: { code: "work_running", message: "Wait for the running work to finish." } }), { status: 409, headers: { "Content-Type": "application/json" } }),
    });
    renderWithApp(<StorageSection />);
    fireEvent.click(await screen.findByRole("treeitem", { name: /works\.db/ }));
    fireEvent.click(screen.getByRole("button", { name: "Compact" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Compact the database?" });
    expect(dialog.textContent).toContain("Works makes a backup first");
    expect(dialog.textContent).toContain("can't use Works until it finishes");
    await waitFor(() => expect(document.activeElement).toBe(within(dialog).getByRole("button", { name: "Cancel" })));
    expect(calls.some((call) => call.key === "POST /api/storage/compact")).toBe(false);
    fireEvent.click(within(dialog).getByRole("button", { name: "Compact" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Wait for the running work to finish.");
    expect(calls.some((call) => call.key === "POST /api/storage/compact")).toBe(true);
  });

  it("says Works is paused while compacting, and shows a failure without opening the row", async () => {
    const compact = { state: "running", size_bytes: 500, reclaimable_bytes: 0, freed_bytes: null, message: null, finished_at: null };
    stubBackend({ "GET /api/storage": view({ compact }) });
    renderWithApp(<StorageSection />);
    expect(await screen.findByText("Compacting the database. Works is paused until this finishes.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Measure again" })).toHaveProperty("disabled", true);
    expect(screen.getByRole("button", { name: "Select safe items" })).toHaveProperty("disabled", true);
    cleanup();

    stubBackend({ "GET /api/storage": view({ compact: { ...compact, state: "error", message: "The safety backup could not be made." } }) });
    renderWithApp(<StorageSection />);
    expect((await screen.findByRole("alert")).textContent).toBe("The safety backup could not be made.");
  });

  it("starts a scan on first visit and can cancel it", async () => {
    const running = view({ state: "running", result: null, progress: { entries: 1200, current: "backups" } });
    const calls = stubBackend({ "GET /api/storage": running, "POST /api/storage/scan/cancel": running });
    renderWithApp(<StorageSection />);
    expect(await screen.findByText("Measuring…")).toBeTruthy();
    expect(screen.getByText(/1,200 items read/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/storage/scan/cancel")).toBe(true));
    cleanup();

    const fresh = stubBackend({ "GET /api/storage": view({ state: "idle", result: null }), "POST /api/storage/scan": running });
    renderWithApp(<StorageSection />);
    await waitFor(() => expect(fresh.filter((call) => call.key === "POST /api/storage/scan")).toHaveLength(1));
  });
});
