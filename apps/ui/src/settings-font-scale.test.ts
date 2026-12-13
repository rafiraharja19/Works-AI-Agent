import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./styles.css", import.meta.url), "utf8");
const rule = (selector: string) => {
  const start = css.indexOf(`${selector} {`);
  return start < 0 ? null : css.slice(start, css.indexOf("}", start));
};

// Ukuran teks Settings sama dengan Orca, selalu aktif (Settings selalu layar penuh, 32.7).
describe("skala teks Settings", () => {
  it("token isi dipetakan ke ukuran Orca tanpa syarat atribut", () => {
    const body = rule(".settings-scale") ?? "";
    for (const line of [
      "--text-callout: var(--text-body)",
      "--text-footnote: var(--text-settings-detail)",
      "--text-caption: var(--text-settings-small)",
      "--text-control: var(--text-settings-small)",
      "--pane-heading: var(--text-headline)",
      "--pane-card-title: var(--text-headline)",
    ]) expect(body).toContain(line);
    expect(css).not.toContain("data-settings-size");
  });

  it("judul modal dan judul/deskripsi pane ada di :root", () => {
    const root = css.split(":root {").find((block) => block.includes("--settings-pane-title")) ?? "";
    expect(root).toContain("--settings-modal-title: calc(var(--text-body) + 5px)");
    expect(root).toContain("--settings-pane-title: var(--text-settings-title)");
    expect(root).toContain("--settings-pane-desc: var(--text-settings-page-desc)");
  });

  it("nilai token Orca", () => {
    expect(css).toMatch(/--text-settings-title:\s*1\.5rem/);
    expect(css).toMatch(/--text-settings-page-desc:\s*0\.875rem/);
    expect(css).toMatch(/--text-settings-detail:\s*0\.78125rem/);
    expect(css).toMatch(/--text-settings-small:\s*0\.75rem/);
  });
});
