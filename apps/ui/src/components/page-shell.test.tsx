// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PageShell } from "@/components/page-shell";
import { buttonVariants } from "@/components/ui/button";
import { PaneCard, PaneHeading, Row, pageInput } from "@/components/kit";
import { paneInput } from "@/components/settings/pane-form";

afterEach(cleanup);
const css = readFileSync(resolve(process.cwd(), "src/styles.css"), "utf8");

describe("skala halaman Tasks/Knowledge (11.2t0)", () => {
  it("pembungkus memakai .page-scale, lebar 768", () => {
    render(<PageShell><p>isi</p></PageShell>);
    const box = screen.getByText("isi").parentElement!;
    expect(box.className).toContain("page-scale");
    expect(box.className).toContain("max-w-3xl");
  });

  it("tombol halaman 30 px/13 px; Settings tetap sm (13 px normal, 25b.15)", () => {
    expect(buttonVariants({ size: "page" })).toContain("h-[30px]");
    expect(buttonVariants({ size: "page" })).toContain("text-footnote");
    expect(buttonVariants({ size: "sm" })).toContain("text-control");
  });

  it("input halaman 32 px/14 px; input Settings tidak berubah", () => {
    expect(pageInput).toContain("h-8");
    expect(pageInput).toContain("text-body");
    expect(paneInput).toContain("text-callout");
  });

  it("peta skala hanya di .page-scale: baris 14, meta 13, badge 12", () => {
    expect(css).toMatch(/\.page-scale\s*\{[^}]*--text-callout:\s*var\(--page-text-row\)[^}]*--text-footnote:\s*var\(--page-text-meta\)[^}]*--text-caption:\s*var\(--page-text-badge\)/);
    expect(css).toMatch(/--page-text-row:\s*var\(--text-body\)/);
  });

  it("judul kelompok 600 teks utama 1 px di atas isi; kartu memakai token grouped (P23/P24)", () => {
    expect(css).toMatch(/\.page-scale\s*\{[^}]*--pane-heading:\s*calc\(var\(--text-body\) \+ 1px\)/);
    expect(css).toMatch(/:root\[data-theme="light"\]\s*\{[^}]*--grouped-bg:\s*var\(--bg-elev\)[^}]*--grouped-card:\s*var\(--bg\)/);
    const { container } = render(<><PaneHeading>H</PaneHeading><PaneCard><Row label="L" /></PaneCard></>);
    expect(container.querySelector("h2")?.className).toContain("font-semibold");
    expect(container.querySelector("section")?.className).toContain("bg-grouped-card");
  });

  it("PaneHeading note: kalimat penjelas 400 muted, judul tetap 600 teks utama", () => {
    const { container } = render(<PaneHeading note="Penjelas.">Judul</PaneHeading>);
    const h2 = container.querySelector("h2");
    const note = h2?.querySelector("span");
    expect(h2?.className).toContain("font-semibold");
    expect(h2?.className).toContain("text-foreground");
    expect(note?.className).toContain("font-normal");
    expect(note?.className).toContain("text-muted-foreground");
    expect(note?.textContent).toBe(" · Penjelas.");
  });

  it("PaneCard/Row tidak membawa kelas halaman (dipakai Settings apa adanya)", () => {
    const { container } = render(<PaneCard title="T"><Row label="L" /></PaneCard>);
    expect(container.innerHTML).not.toContain("page-scale");
  });
});
