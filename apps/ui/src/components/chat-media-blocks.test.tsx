// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ChatArtifactImage } from "@/components/chat-artifact-image";
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { renderWithApp } from "@/test/render";

afterEach(cleanup);
const read = (name: string) => readFileSync(new NodeURL(`./${name}`, import.meta.url), "utf8");

describe("blok media (10b-3, K5)", () => {
  it("gambar menjaga rasio dan tingginya dibatasi 320 px", async () => {
    renderWithApp(<ChatArtifactImage artifact={{ type: "image", url: "data:image/png;base64,AAAA", title: "Foto" }} />);
    const img = await screen.findByAltText("Foto");
    expect(img.className).toContain("max-h-80");
    expect(img.className).toContain("object-contain");
    expect(img.className.split(" ")).not.toContain("w-full");
    expect(img.getAttribute("loading")).toBe("lazy");
  });

  it("tidak ada label kapital/monospace pada blok media dan data", () => {
    for (const f of ["chat-artifact-image.tsx", "chat-artifact-audio.tsx", "chat-artifact-status.tsx", "chat-artifact-card.tsx", "chat-block.tsx"]) {
      expect(read(f), f).not.toMatch(/uppercase|tracking-wide|font-mono/);
    }
  });
});
