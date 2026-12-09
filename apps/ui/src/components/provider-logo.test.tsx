// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { BrandLogo, BRAND_LOGOS, hasBrandLogo, hasProviderSvg, KNOWN_PROVIDER_LOGOS, OFFICIAL_LOGOS, providerGroupLabel, ProviderLogo } from "@/components/provider-logo";

afterEach(cleanup);

describe("ProviderLogo (25d.3)", () => {
  it("tiap provider dikenal punya logo resmi lokal atau ikon generik eksplisit, tanpa jaringan", () => {
    for (const id of KNOWN_PROVIDER_LOGOS) {
      expect(hasProviderSvg(id)).toBe(true);
      const { container, unmount } = render(<ProviderLogo providerId={id} />);
      const root = container.firstElementChild as HTMLElement;
      expect(root.getAttribute("data-provider-logo")).toBe(id);
      expect(root.getAttribute("data-provider-logo-kind")).toBe(OFFICIAL_LOGOS[id] ? (OFFICIAL_LOGOS[id]!.src ? "img" : "svg") : "generic");
      expect(root.getAttribute("aria-hidden")).toBe("true");
      expect(root.querySelector("svg, img")).not.toBeNull();
      unmount();
    }
  });

  it("mengenali provider_id tidak peka huruf besar/kecil dan spasi tepi", () => {
    const { container } = render(<ProviderLogo providerId="  Gemini  " />);
    const root = container.firstElementChild as HTMLElement;
    expect(root.getAttribute("data-provider-logo")).toBe("gemini");
    expect(root.getAttribute("data-provider-logo-kind")).toBe("img");
    expect(root.querySelector("img")?.getAttribute("src")).toBeTruthy();
    expect(render(<ProviderLogo providerId="groq" />).container.firstElementChild?.getAttribute("data-provider-logo-kind")).toBe("generic");
  });

  it("logo monokrom memakai currentColor tanpa hex; logo berwarna membawa warna merek di berkasnya", () => {
    for (const [id, logo] of Object.entries(OFFICIAL_LOGOS)) {
      if (logo.colored || !logo.svg) continue;
      expect(logo.svg, id).toContain("currentColor");
      expect(logo.svg, id).not.toMatch(/#[0-9a-f]{3,8}\b/i);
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

describe("BrandLogo (30.5b)", () => {
  it("tiap merek dikenal dirender sebagai logo dekoratif", () => {
    for (const id of Object.keys(BRAND_LOGOS)) {
      const { container, unmount } = render(<BrandLogo name={id} />);
      const mark = container.querySelector(`[data-provider-logo="${id}"]`);
      expect(mark, id).not.toBeNull();
      expect(mark?.getAttribute("aria-hidden")).toBe("true");
      unmount();
    }
  });
  it("alias dan huruf besar dipetakan; nama tak dikenal memakai fallback", () => {
    expect(hasBrandLogo("Claude-Code")).toBe(true);
    expect(hasBrandLogo("tavily_api_key")).toBe(true);
    expect(hasBrandLogo("constructor")).toBe(false);
    const { container } = render(<BrandLogo name="my-own-server" fallback={<i data-testid="fb" />} />);
    expect(container.querySelector("[data-testid=fb]")).not.toBeNull();
    expect(container.querySelector("[data-provider-logo]")).toBeNull();
  });
});
