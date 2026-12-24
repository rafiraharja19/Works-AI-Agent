// @vitest-environment jsdom
import { pickOption } from "@/test/pick-option";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { QuestionCard } from "@/components/question-card/question-card";
import { RuleSavedRow } from "@/components/question-card/rule-panel";
import type { AskUserQuestionItem } from "@/lib/chat-sse";
import { approvalsApi, type CardRule, type RulePreview } from "@/lib/settings-api";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView = vi.fn();
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }),
  });
});

const preview: RulePreview = {
  tool: "run_shell",
  scopes: ["folder", "everywhere"],
  scope: "folder",
  folder: "D:\\Code\\invoices",
  suggestion: "npm test*",
  pattern: "npm test*",
  matches: ["npm test"],
  excludes: ["npm install"],
};

beforeEach(() => {
  vi.spyOn(approvalsApi, "previewCardRule").mockImplementation(async (_id, params = {}) => ({
    ...preview,
    pattern: params.pattern ?? preview.pattern,
    scope: params.scope ?? preview.scope,
  }));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const approval: AskUserQuestionItem = {
  header: "Permission",
  question: "Run npm test?",
  multiSelect: false,
  kind: "approval",
  tool: "run_shell",
  options: [
    { id: "approve", label: "Allow once", tone: "primary" },
    { id: "approve_session", label: "Allow for this chat", tone: "neutral" },
    { id: "deny", label: "Deny", tone: "neutral" },
  ],
};

const mount = (extra: { failedRule?: CardRule; failed?: boolean } = {}) => {
  const onSubmit = vi.fn(async () => true);
  render(<QuestionCard questions={[approval]} pendingId="p1" onSubmit={onSubmit} onClose={vi.fn()} {...extra} />);
  return onSubmit;
};

const openPanel = async () => {
  fireEvent.click(await screen.findByText("Always allow…"));
  return screen.getByRole("group", { name: "Edit rule" });
};

const save = () => screen.getByRole("button", { name: "Save rule and allow" }) as HTMLButtonElement;

describe("kartu izin: Always allow (26.4)", () => {
  it("kartu yang boleh dibuatkan aturan menampilkan Allow / Always allow… / Deny", async () => {
    mount();
    await screen.findByText("Always allow…");
    expect(screen.queryByText("Allow for this chat")).toBeNull();
    expect(screen.queryByText("Allow once")).toBeNull();
  });

  it("kartu yang ditolak server tetap seperti semula", async () => {
    vi.mocked(approvalsApi.previewCardRule).mockRejectedValue(new Error("rule_not_allowed"));
    mount();
    await waitFor(() => expect(approvalsApi.previewCardRule).toHaveBeenCalled());
    expect(screen.getByText("Allow for this chat")).toBeTruthy();
    expect(screen.queryByText("Always allow…")).toBeNull();
  });

  it("angka 2 membuka panel tanpa menjawab kartu", async () => {
    const onSubmit = mount();
    const option = await screen.findByText("Always allow…");
    fireEvent.keyDown(option, { key: "2" });
    expect(screen.getByRole("group", { name: "Edit rule" })).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("panel terisi saran; Save mengirim pola dan cakupan", async () => {
    const onSubmit = mount();
    await openPanel();
    expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe("npm test*");
    expect(screen.getByText(/Matches:/)).toBeTruthy();
    fireEvent.click(save());
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith(expect.any(Array), { pattern: "npm test*", scope: "folder", tool: "run_shell", folder: "D:\\Code\\invoices" });
  });

  it("Where dipilih lewat menu (T6)", async () => {
    const onSubmit = mount();
    await openPanel();
    pickOption("Where", "Everywhere");
    await waitFor(() => expect(save().disabled).toBe(false));
    fireEvent.click(save());
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.any(Array), expect.objectContaining({ scope: "everywhere" })));
  });

  it("pola yang diubah ditahan sampai pratinjaunya tiba", async () => {
    const onSubmit = mount();
    await openPanel();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "npm *" } });
    expect(save().disabled).toBe(true);
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" });
    expect(onSubmit).not.toHaveBeenCalled();
    await waitFor(() => expect(save().disabled).toBe(false));
  });

  it("Ctrl+Enter di panel menyimpan aturan, bukan Allow biasa", async () => {
    const onSubmit = mount();
    await openPanel();
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter", ctrlKey: true });
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith(expect.any(Array), expect.objectContaining({ pattern: "npm test*" }));
  });

  it("Escape menutup panel saja", async () => {
    const onSubmit = mount();
    await openPanel();
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Escape" });
    expect(screen.queryByRole("group", { name: "Edit rule" })).toBeNull();
    expect(screen.getByText("Always allow…")).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("simpan yang gagal membuka panel lagi tanpa Retry yang mengirim Allow polos", async () => {
    const onSubmit = mount({ failed: true, failedRule: { pattern: "npm *", scope: "everywhere", tool: "run_shell", folder: null } });
    await screen.findByRole("group", { name: "Edit rule" });
    expect(screen.getByRole("alert").textContent).toContain("Couldn't send your answer.");
    expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe("npm *");
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("baris Rule saved menyebut pola dan folder", () => {
    const onManage = vi.fn();
    render(<RuleSavedRow rule={{ pattern: "npm test*", scope: "folder", tool: "run_shell", folder: "D:\\Code\\invoices" }} onManage={onManage} />);
    expect(screen.getByRole("status").textContent).toContain("Allowed · Rule saved: run commands matching npm test* in D:\\Code\\invoices.");
    fireEvent.click(screen.getByRole("button", { name: "Manage in Approvals & safety" }));
    expect(onManage).toHaveBeenCalled();
  });
});
