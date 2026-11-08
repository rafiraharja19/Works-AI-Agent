import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buttonVariants } from "@/components/ui/button";

/** 4.1 token global: utilitas hairline, radius kontrol, scrollbar tipis, dan pemakaiannya di Button. */
const css = readFileSync(join(import.meta.dirname, "styles.css"), "utf8");

describe("4.1 token global", () => {
  it("hairline 0.5px dan varian strong", () => {
    expect(css).toMatch(/\.border-hairline\s*\{\s*border:\s*0\.5px solid var\(--border\);/);
    expect(css).toMatch(/\.border-hairline-strong\s*\{\s*border:\s*0\.5px solid var\(--border-strong\);/);
  });

  it("radius kontrol 8px", () => {
    expect(css).toMatch(/--radius-control:\s*8px/);
  });

  it("scrollbar: thumb radius kontrol, hover --muted tanpa mereset clip, scrollbar-width hanya di @supports not", () => {
    expect(css).toMatch(/::-webkit-scrollbar-thumb:hover\s*\{\s*background-color:\s*var\(--muted\)/);
    expect(css).toMatch(/@supports not selector\(::-webkit-scrollbar\)\s*\{\s*\*\s*\{\s*scrollbar-width:\s*thin/);
    expect(css.replace(/@supports not selector[\s\S]*?\n\}\n/, "")).not.toMatch(/(^|\n)\s*\*\s*\{[^}]*scrollbar-width/);
  });

  it("Button secondary memakai hairline-strong dan radius kontrol, tanpa pop up", () => {
    const cls = buttonVariants({ variant: "secondary" });
    expect(cls).toContain("border-hairline-strong");
    expect(cls).toContain("rounded-control");
    expect(cls).not.toMatch(/hover:(-translate|scale|shadow)/);
  });
});
