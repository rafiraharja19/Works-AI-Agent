// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { TurnSummary } from "@/components/activity/turn-summary";
import { ActivityStreamHeader } from "@/components/activity/activity-stream-header";
import type { ToolActivityItem } from "@/lib/activity/model";
import { renderWithApp } from "@/test/render";

afterEach(cleanup);
const item = (id: string, over: Partial<ToolActivityItem> = {}): ToolActivityItem => ({ id, name: "run_shell", kind: "shell", summary: `Run ${id}`, status: "ok", ...over });

describe("TurnSummary (14b.9e)", () => {
  it("'Worked for 1m 12s · read 1 file · ran 2 commands' dari durasi giliran", async () => {
    renderWithApp(<TurnSummary items={[item("a"), item("b"), item("c", { kind: "read", name: "read_file" })]} durationMs={72_000} />);
    expect(await screen.findByText("Worked for 1m 12s · read 1 file · ran 2 commands")).toBeTruthy();
  });

  it("edit memuat +N −N dan galat menambah '· 1 failed'", async () => {
    renderWithApp(
      <TurnSummary items={[item("a", { kind: "edit", name: "edit", stats: { lines_added: 4, lines_removed: 1 } }), item("b", { status: "error" })]} durationMs={5000} />,
    );
    expect(await screen.findByText(/Worked for 5\.0s · edited 1 file \+4 −1 · ran 1 command · 1 failed/)).toBeTruthy();
  });

  it("tanpa durationMs backend: hanya label (jumlah durasi tool tidak dipakai); < 1 dtk juga hanya label", async () => {
    renderWithApp(<TurnSummary items={[item("a", { duration_ms: 2000 }), item("b", { duration_ms: 1000 })]} />);
    expect(await screen.findByText("ran 2 commands")).toBeTruthy();
    cleanup();
    renderWithApp(<TurnSummary items={[item("a")]} durationMs={20} />);
    expect(await screen.findByText("ran 1 command")).toBeTruthy();
  });

  it("urutan mockup: edited, read, ran, tunggal '1 file', jamak '3 files'", async () => {
    const edit = { kind: "edit", name: "edit", stats: { lines_added: 4, lines_removed: 1 } } as const;
    const read = { kind: "read", name: "read_file" } as const;
    renderWithApp(<TurnSummary items={[item("a"), item("b", read), item("c", read), item("d", read), item("e", edit)]} durationMs={72_000} />);
    expect(await screen.findByText("Worked for 1m 12s · edited 1 file +4 −1 · read 3 files · ran 1 command")).toBeTruthy();
  });

  it("G4b: giliran dihentikan berakhir '· stopped'", async () => {
    renderWithApp(<TurnSummary items={[item("a", { status: "cancelled" })]} durationMs={4000} />);
    expect(await screen.findByText("Worked for 4.0s · ran 1 command · stopped")).toBeTruthy();
  });

  it("tanpa tool atau masih ada yang berjalan tidak tampil", () => {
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
