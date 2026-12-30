import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const src = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (file: string) => readFileSync(join(src, file), "utf8");

// 38.2l: jsdom tidak menghitung layout; yang dijaga adalah kait tiap area gulir ke aturan CSS-nya.
describe("sidebar scroll areas (38.2l)", () => {
  const css = read("styles.css");

  // 38.2s (keputusan pemilik 2026-12-30): tanpa tepi memudar; isi terpotong rapi di tepi area.
  it("has no fading edge on any side panel scroll area", () => {
    expect(css).not.toMatch(/scroll-fade|animation-timeline: scroll/);
    for (const file of ["components/app-sidebar.tsx", "components/bots/team-list.tsx", "components/sidebar-recents.tsx"]) expect(read(file)).not.toContain("scroll-fade");
  });

  it("draws a 2 px thumb without shifting content", () => {
    expect(css).toMatch(/\.sidebar-scroll \{\s*scrollbar-gutter: stable;/);
    expect(css).toMatch(/\.sidebar-scroll::-webkit-scrollbar \{\s*width: 6px;/);
    expect(css).toMatch(/\.sidebar-scroll::-webkit-scrollbar-thumb \{\s*border-width: 2px;/);
  });

  it("keeps the thumb visible on the light shell, where border-strong is nearly the background", () => {
    expect(css).toMatch(/:root\[data-theme="light"\] \.sidebar-scroll::-webkit-scrollbar-thumb \{\s*background-color: color-mix\(in srgb, var\(--muted\) 50%, transparent\);/);
  });

  it("draws the Recents line in the same grey as the Team list thumb, in the side panel only", () => {
    expect(css).toMatch(/\.sidebar-overlay-thumb \{\s*background-color: var\(--border-strong\);/);
    expect(css).toMatch(/:root\[data-theme="light"\] \.sidebar-overlay-thumb \{\s*background-color: color-mix\(in srgb, var\(--muted\) 50%, transparent\);/);
    expect(read("components/sidebar-recents.tsx")).toContain('thumbClassName="sidebar-overlay-thumb"');
    expect(read("components/ui/overlay-scroll.tsx")).toContain('thumbClassName = "bg-accent/60"');
  });

  it("marks every sidebar scroll area", () => {
    expect(read("components/app-sidebar.tsx")).toMatch(/data-sidebar-scroll=.*sidebar-scroll [^>]*overflow-y-auto/);
    const teams = read("components/bots/team-list.tsx");
    expect(teams).toMatch(/flex min-h-0 flex-1 flex-col items-center[^"]*\[scrollbar-width:none\]/);
    expect(teams).toMatch(/data-team-list="expanded" className="sidebar-scroll flex [^"]*overflow-y-auto/);
    expect(read("components/sidebar-recents.tsx")).toMatch(/<OverlayScroll className="space-y-0\.5 /);
  });
});

// 38.2w: jsdom tidak menghitung layout (ukuran nyata di skrip Electron 38-2w); yang dijaga aturan kelasnya.
describe("Teams uses the space Recents leaves (38.2w)", () => {
  const source = read("components/app-sidebar.tsx");

  it("lets Recents ask only for its content, up to the height it had before", () => {
    // `height` di flex item berbasis 0 hanya membatasi tinggi minimum otomatis: min(isi, batas).
    expect(source).toContain('!open ? "shrink-0" : grow ? "h-[max(min(240px,70%),calc(100%-458px))] flex-1" : "min-h-0"');
  });

  it("no longer caps the Teams list", () => {
    expect(source).not.toContain("max-h-[420px]");
  });
});
