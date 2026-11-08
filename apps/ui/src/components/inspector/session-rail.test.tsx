// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { Gauge } from "lucide-react";
import { InspectorCard, RailRow, SessionRail, SessionRailToggle, readRailOpen, writeRailOpen } from "./session-rail";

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
      <InspectorCard title="Context" summary="81%" icon={Gauge}>
        x
      </InspectorCard>,
    );
    const header = screen.getByRole("button", { name: /Context/ });
    const kids = Array.from(header.children).map((c) => c.tagName.toLowerCase());
    expect(kids[0]).toBe("svg");
    expect(kids.at(-1)).toBe("svg");
    expect(header.lastElementChild?.getAttribute("class")).toContain("rotate-90");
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
