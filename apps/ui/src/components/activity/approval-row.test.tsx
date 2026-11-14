// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ApprovalRow } from "@/components/activity/approval-row";
import type { ToolActivityItem } from "@/lib/activity/model";

const item = (extra: Partial<ToolActivityItem> = {}): ToolActivityItem => ({ id: "c1", name: "run_shell", kind: "shell", summary: "Run command npm test", target: "npm test", status: "ok", ...extra });

afterEach(cleanup);

describe("ApprovalRow (G4c)", () => {
  it("baris datar dari data tool call: judul sesuai keputusan + perintah", () => {
    render(<ApprovalRow item={item({ approval: { decision: "allow_chat", answered_at: 1 } })} />);
    const row = document.querySelector("[data-approval-row]") as HTMLElement;
    expect(row.textContent).toContain("Allowed for this chat");
    expect(row.textContent).toContain("npm test");
    expect(screen.queryByText("Show")).toBeNull();
  });

  it("ditolak tampil 'Denied'; tanpa jawaban tersimpan tidak ada baris", () => {
    const { rerender } = render(<ApprovalRow item={item({ approval: { decision: "deny", answered_at: 1 } })} />);
    expect(document.querySelector("[data-approval-row]")?.textContent).toContain("Denied");
    rerender(<ApprovalRow item={item()} />);
    expect(document.querySelector("[data-approval-row]")).toBeNull();
  });

  it("hasil tidak pasti (execution_uncertain): judul 'Result unknown'", () => {
    render(<ApprovalRow item={item({ status: "error", error_code: "execution_uncertain", approval: { decision: "allow_once", answered_at: 1 } })} />);
    expect(document.querySelector("[data-approval-row]")?.textContent).toContain("Result unknown");
  });

  it("kartu kedaluwarsa dijawab Allow: judul 'Expired', bukan 'Allowed once'", () => {
    render(<ApprovalRow item={item({ status: "error", error_code: "approval_expired", approval: { decision: "allow_once", answered_at: 1 } })} />);
    const text = document.querySelector("[data-approval-row]")?.textContent ?? "";
    expect(text).toContain("Expired");
    expect(text).toContain("npm test");
    expect(text).not.toContain("Allowed once");
  });
});
