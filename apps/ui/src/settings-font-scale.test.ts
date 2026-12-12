import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./styles.css", import.meta.url), "utf8");
const rule = (selector: string) => {
  const start = css.indexOf(`${selector} {`);
  return start < 0 ? null : css.slice(start, css.indexOf("}", start));
};

// Ukuran teks Settings sama dengan Orca hanya pada mode layar penuh; modal biasa tetap memakai ukuran lama (32.7).
describe("skala teks Settings", () => {
  it("layar penuh: token isi dipetakan ke ukuran Orca", () => {
    const body = rule(':root[data-settings-size="fullscreen"] .settings-scale') ?? "";
    for (const line of [
      "--text-callout: var(--text-body)", // label baris 14
      "--text-footnote: var(--text-settings-detail)", // deskripsi 12.5
      "--text-caption: var(--text-settings-small)", // badge 12
      "--text-control: var(--text-settings-small)", // tombol kecil 12
      "--pane-heading: var(--text-headline)", // judul kelompok 15
      "--pane-card-title: var(--text-headline)",
    ]) expect(body).toContain(line);
    const root = rule(':root[data-settings-size="fullscreen"]') ?? "";
    expect(root).toContain("--settings-modal-title: var(--text-body)");
    expect(root).toContain("--settings-pane-title: var(--text-settings-title)");
    expect(root).toContain("--settings-pane-desc: var(--text-settings-page-desc)");
  });
  it("modal: tidak ada pemetaan tanpa syarat, jadi ukuran lama tetap", () => {
    expect(css).not.toMatch(/^\.settings-scale \{/m);
    expect(css).not.toMatch(/^:root \{[^}]*--settings-pane-title/m);
  });
  it("nilai token Orca", () => {
    expect(css).toContain("--text-settings-title: 1.5rem");
    expect(css).toContain("--text-settings-page-desc: 0.875rem");
    expect(css).toContain("--text-settings-detail: 0.78125rem");
    expect(css).toContain("--text-settings-small: 0.75rem");
  });
});
