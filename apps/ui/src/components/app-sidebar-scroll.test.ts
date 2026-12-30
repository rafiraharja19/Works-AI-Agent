import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const src = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (file: string) => readFileSync(join(src, file), "utf8");

// 38.2l: jsdom tidak menghitung layout; yang dijaga adalah kait tiap area gulir ke aturan CSS-nya.
describe("sidebar scroll areas (38.2l)", () => {
  const css = read("styles.css");

  it("fades the bottom edge only while a scroll timeline is active", () => {
    expect(css).toMatch(/\.scroll-fade \{[^}]*scroll-padding-bottom:[^}]*animation-timeline: scroll\(self\);/s);
    // Arah gradien hanya dari keyframes: daftar yang muat tidak punya mask (tiap frame ikon bergerak di dalamnya mahal).
    expect(css).toMatch(/\.scroll-fade \{[^}]*mask-image: linear-gradient\(var\(--scroll-fade-dir\),/);
    expect(css).toMatch(/@property --scroll-fade-dir \{\s*syntax: "\*";\s*inherits: false;\s*\}/);
    expect(css).toMatch(/@keyframes scroll-fade-out \{\s*from \{\s*--scroll-fade: 28px;\s*--scroll-fade-dir: to bottom;\s*\}\s*to \{\s*--scroll-fade: 0px;\s*--scroll-fade-dir: to bottom;/);
    expect(css).toMatch(/@property --scroll-fade \{[^}]*initial-value: 0px;/s);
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
    expect(read("components/app-sidebar.tsx")).toMatch(/data-sidebar-scroll=.*sidebar-scroll scroll-fade/);
    const teams = read("components/bots/team-list.tsx");
    expect(teams).toMatch(/scroll-fade flex min-h-0 flex-1 flex-col items-center[^"]*\[scrollbar-width:none\]/);
    expect(teams).toMatch(/data-team-list="expanded" className="sidebar-scroll scroll-fade /);
    expect(read("components/sidebar-recents.tsx")).toMatch(/<OverlayScroll className="scroll-fade /);
  });
});
