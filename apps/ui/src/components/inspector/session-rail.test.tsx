// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { Gauge } from "lucide-react";
import { InspectorCard, RailRow, SessionRail, SessionRailToggle, railNeedsAutoClose, readRailOpen, writeRailOpen } from "./session-rail";

describe("Session rail (14b.5c)", () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(cleanup);

  it("tertutup bawaan dan pilihan diingat", () => {
    expect(readRailOpen()).toBe(false);
    writeRailOpen(true);
    expect(readRailOpen()).toBe(true);
    writeRailOpen(false);
    expect(readRailOpen()).toBe(false);
  });

  it("toggle punya nama Hide/Show session rail dan aria-pressed", () => {
    const { rerender } = render(<SessionRailToggle open={false} onToggle={() => {}} />);
    const closed = screen.getByRole("button", { name: "Show session rail" });
    expect(closed.getAttribute("aria-pressed")).toBe("false");
    rerender(<SessionRailToggle open onToggle={() => {}} />);
    expect(screen.getByRole("button", { name: "Hide session rail" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("rail tertutup tidak merender apa pun, terbuka merender landmark", () => {
    const { rerender } = render(<SessionRail open={false}>isi</SessionRail>);
    expect(screen.queryByLabelText("Session rail")).toBeNull();
    rerender(<SessionRail open>isi</SessionRail>);
    expect(screen.getByLabelText("Session rail").textContent).toContain("isi");
  });

  it("rail mengambang (5.8): tanpa latar dan border-l, lebar 258, kartu masuk bertahap", () => {
    render(
      <SessionRail open>
        <div key="a">a</div>
        <div key="b">b</div>
      </SessionRail>,
    );
    const rail = screen.getByLabelText("Session rail");
    expect(rail.className).not.toMatch(/(^| )bg-|border-l/);
    expect(rail.style.width).toBe("258px");
    const slots = rail.querySelectorAll("[data-rail-slot]");
    expect(slots).toHaveLength(2);
  });

  it("tutup otomatis: docked dan kolom (area − 282) < 620 → tutup; overlay atau belum terukur → tidak", () => {
    expect(railNeedsAutoClose(true, 901)).toBe(true); // 619
    expect(railNeedsAutoClose(true, 902)).toBe(false); // 620
    expect(railNeedsAutoClose(true, 640)).toBe(true);
    expect(railNeedsAutoClose(false, 640)).toBe(false);
    expect(railNeedsAutoClose(true, 0)).toBe(false);
  });

  it("overlay (5.8b, docked=false): panel surface-2, Esc dan klik luar memanggil onDismiss, klik di dalam tidak", async () => {
    const onDismiss = vi.fn();
    render(
      <div>
        <SessionRailToggle open onToggle={() => {}} />
        <span>luar</span>
        <SessionRail open docked={false} onDismiss={onDismiss}>
          <div key="a">a</div>
        </SessionRail>
      </div>,
    );
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    const rail = screen.getByLabelText("Session rail");
    expect(rail.hasAttribute("data-overlay")).toBe(true);
    expect(rail.className).toMatch(/bg-surface-2/);
    expect(rail.style.width).toBe("274px");
    fireEvent.pointerDown(rail);
    fireEvent.pointerDown(screen.getByRole("button", { name: "Hide session rail" }));
    expect(onDismiss).not.toHaveBeenCalled();
    fireEvent.pointerDown(screen.getByText("luar"));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onDismiss).toHaveBeenCalledTimes(2);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Hide session rail" }));
  });

  it("overlay: fokus masuk ke rail saat dibuka pengguna; docked tidak punya pendengar Esc/klik luar", async () => {
    const onDismiss = vi.fn();
    const { rerender } = render(<SessionRail open={false} docked={false} onDismiss={onDismiss}>x</SessionRail>);
    rerender(<SessionRail open docked={false} onDismiss={onDismiss}>x</SessionRail>);
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(document.activeElement).toBe(screen.getByLabelText("Session rail"));
    rerender(<SessionRail open docked onDismiss={onDismiss}>x</SessionRail>);
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.pointerDown(document.body);
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it("kartu: header membuka dan menutup isi dengan aria-expanded", () => {
    render(
      <InspectorCard title="Files" summary="3" defaultOpen={false}>
        isi kartu
      </InspectorCard>,
    );
    const header = screen.getByRole("button", { name: /Files/ });
    expect(header.getAttribute("aria-expanded")).toBe("false");
    const body = screen.getByText("isi kartu").closest("[inert], .grid");
    expect(body?.hasAttribute("inert")).toBe(true);
    fireEvent.click(header);
    expect(header.getAttribute("aria-expanded")).toBe("true");
    expect(body?.hasAttribute("inert")).toBe(false);
  });

  it("kartu: ikon depan opsional dan chevron paling akhir (4.6)", () => {
    render(
      <InspectorCard title="Context" summary="81%" icon={Gauge} defaultOpen>
        x
      </InspectorCard>,
    );
    const header = screen.getByRole("button", { name: /Context/ });
    const kids = Array.from(header.children).map((c) => c.tagName.toLowerCase());
    expect(kids[0]).toBe("svg");
    expect(kids.at(-1)).toBe("svg");
    expect(header.lastElementChild?.getAttribute("class")).toContain("rotate-90");
  });

  it("kartu: memakai border-rail 1 px (--border-strong) di Session rail (25c.5)", () => {
    render(
      <InspectorCard title="Context" summary="12%" defaultOpen>
        x
      </InspectorCard>,
    );
    const card = screen.getByRole("region", { name: "Context" });
    expect(card.className).toContain("border-rail");
    expect(card.className).not.toContain("border-hairline");
  });

  it("RailRow: 24px dengan ikon 14px", () => {
    render(<RailRow icon={Gauge}>baris</RailRow>);
    expect(screen.getByText("baris").className).toContain("h-6");
  });

  it("chat.tsx tidak lagi punya panel berkas tiga varian (M6.1)", () => {
    const source = readFileSync(new NodeURL("../../routes/chat.tsx", import.meta.url), "utf8");
    for (const gone of ["filesPeek", "centerPadding", "overlapPadding", "PanelRightOpen", "data-files-toggle", "translateX"]) {
      expect(source.includes(gone), gone).toBe(false);
    }
  });
});
