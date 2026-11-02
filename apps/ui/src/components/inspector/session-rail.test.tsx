// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { InspectorCard, SessionRail, SessionRailToggle, readRailOpen, writeRailOpen } from "./session-rail";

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

  it("kartu: header membuka dan menutup isi dengan aria-expanded", () => {
    render(
      <InspectorCard title="Files" summary="3" defaultOpen={false}>
        isi kartu
      </InspectorCard>,
    );
    const header = screen.getByRole("button", { name: /Files/ });
    expect(header.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("isi kartu")).toBeNull();
    fireEvent.click(header);
    expect(header.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("isi kartu")).toBeTruthy();
  });

  it("chat.tsx tidak lagi punya panel berkas tiga varian (M6.1)", () => {
    const source = readFileSync(new NodeURL("../../routes/chat.tsx", import.meta.url), "utf8");
    for (const gone of ["filesPeek", "centerPadding", "overlapPadding", "PanelRightOpen", "data-files-toggle", "translateX"]) {
      expect(source.includes(gone), gone).toBe(false);
    }
  });
});
