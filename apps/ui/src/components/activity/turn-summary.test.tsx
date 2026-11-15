// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { TurnSummary } from "@/components/activity/turn-summary";
import { ActivityStreamHeader } from "@/components/activity/activity-stream-header";
import type { ToolActivityItem } from "@/lib/activity/model";
import { renderWithApp } from "@/test/render";

afterEach(cleanup);
const item = (id: string, over: Partial<ToolActivityItem> = {}): ToolActivityItem => ({ id, name: "run_shell", kind: "shell", summary: `Run ${id}`, status: "ok", ...over });

describe("TurnSummary (L5.1)", () => {
  it("hanya 'Worked for 1m 12s' dari durasi backend; label grup tidak diulang", async () => {
    renderWithApp(<TurnSummary items={[item("a"), item("b"), item("c", { kind: "read", name: "read_file" })]} durationMs={72_000} />);
    expect(await screen.findByText("Worked for 1m 12s")).toBeTruthy();
  });

  it("giliran dihentikan atau ada galat tetap hanya 'Worked for Ns'", async () => {
    renderWithApp(<TurnSummary items={[item("a", { status: "cancelled" })]} durationMs={4000} />);
    expect(await screen.findByText("Worked for 4.0s")).toBeTruthy();
    cleanup();
    renderWithApp(<TurnSummary items={[item("a", { status: "error" })]} durationMs={5000} />);
    expect(await screen.findByText("Worked for 5.0s")).toBeTruthy();
  });

  it("tanpa durationMs backend atau < 1 dtk: tidak tampil (jumlah durasi tool tidak dipakai)", () => {
    const { container, rerender } = renderWithApp(<TurnSummary items={[item("a", { duration_ms: 2000 })]} />);
    expect(container.querySelector("[data-turn-summary]")).toBeNull();
    rerender(<TurnSummary items={[item("a")]} durationMs={20} />);
    expect(container.querySelector("[data-turn-summary]")).toBeNull();
  });

  it("tanpa grup aktivitas atau masih ada yang berjalan tidak tampil", () => {
    const { container, rerender } = renderWithApp(<TurnSummary items={[]} durationMs={9000} />);
    expect(container.querySelector("[data-turn-summary]")).toBeNull();
    rerender(<TurnSummary items={[item("a", { status: "running" })]} durationMs={9000} />);
    expect(container.querySelector("[data-turn-summary]")).toBeNull();
  });
});

describe("header percobaan ulang provider (14b.9e)", () => {
  it("menampilkan nomor percobaan bila ada, pesan umum bila tidak", async () => {
    renderWithApp(<ActivityStreamHeader startedAt={Date.now()} stage="retrying" attempt={2} />);
    expect(await screen.findByText("AI server is busy, retrying (attempt 2)…")).toBeTruthy();
    cleanup();
    renderWithApp(<ActivityStreamHeader startedAt={Date.now()} stage="retrying" />);
    expect(await screen.findByText("AI server is busy, retrying…")).toBeTruthy();
  });
});
