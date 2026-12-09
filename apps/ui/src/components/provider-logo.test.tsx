// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { hasProviderSvg, KNOWN_PROVIDER_LOGOS, OFFICIAL_LOGOS, providerGroupLabel, ProviderLogo } from "@/components/provider-logo";

afterEach(cleanup);

describe("ProviderLogo (25d.3)", () => {
  it("tiap provider dikenal punya logo resmi lokal atau ikon generik eksplisit, tanpa jaringan", () => {
    for (const id of KNOWN_PROVIDER_LOGOS) {
      expect(hasProviderSvg(id)).toBe(true);
      const { container, unmount } = render(<ProviderLogo providerId={id} />);
      const root = container.firstElementChild as HTMLElement;
      expect(root.getAttribute("data-provider-logo")).toBe(id);
      expect(root.getAttribute("data-provider-logo-kind")).toBe(id in OFFICIAL_LOGOS ? "svg" : "generic");
      expect(root.getAttribute("aria-hidden")).toBe("true");
      const svg = root.querySelector("svg");
      expect(svg).not.toBeNull();
      expect(root.querySelector("img")).toBeNull();
      unmount();
    }
  });

  it("mengenali provider_id tidak peka huruf besar/kecil dan spasi tepi", () => {
    const { container } = render(<ProviderLogo providerId="  Gemini  " />);
    const root = container.firstElementChild as HTMLElement;
    expect(root.getAttribute("data-provider-logo")).toBe("gemini");
    expect(root.getAttribute("data-provider-logo-kind")).toBe("generic");
    expect(root.querySelector("svg")).not.toBeNull();
  });

  it("logo resmi memakai currentColor tanpa hex", () => {
    for (const svg of Object.values(OFFICIAL_LOGOS)) {
      expect(svg).toContain("currentColor");
      expect(svg).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    }
  });

  it("menampilkan huruf awal di kotak netral sebagai cadangan untuk provider tanpa SVG", () => {
    expect(hasProviderSvg("acme-gateway")).toBe(false);
    const { container } = render(<ProviderLogo providerId="acme-gateway" />);
    const root = container.firstElementChild as HTMLElement;
    expect(root.getAttribute("data-provider-logo")).toBe("acme-gateway");
    expect(root.getAttribute("data-provider-logo-kind")).toBe("fallback");
    expect(root.querySelector("svg")).toBeNull();
    expect(root.textContent).toBe("A");
    expect(root.className).toContain("bg-surface");
    expect(root.getAttribute("style")).toBeNull();
  });

  it("menggunakan '?' bila provider_id kosong atau hanya simbol", () => {
    const { container } = render(<ProviderLogo providerId="---" />);
    const root = container.firstElementChild as HTMLElement;
    expect(root.getAttribute("data-provider-logo-kind")).toBe("fallback");
    expect(root.textContent).toBe("?");
  });

  it("memetakan label grup ramah untuk provider dikenal dan mempertahankan nama provider kustom", () => {
    expect(providerGroupLabel("gemini")).toBe("Google Gemini");
    expect(providerGroupLabel("ollama")).toBe("Ollama (local)");
    expect(providerGroupLabel("anthropic")).toBe("Anthropic");
    expect(providerGroupLabel("acme-gateway")).toBe("acme-gateway");
    expect(providerGroupLabel("")).toBe("Other");
  });
});
