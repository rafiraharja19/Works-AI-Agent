// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { hasProviderSvg, KNOWN_PROVIDER_LOGOS, providerGroupLabel, ProviderLogo } from "@/components/provider-logo";

afterEach(cleanup);

describe("ProviderLogo (25d.3)", () => {
  it("merender SVG lokal tanpa sumber jaringan untuk provider yang dikenal", () => {
    for (const id of KNOWN_PROVIDER_LOGOS) {
      expect(hasProviderSvg(id)).toBe(true);
      const { container, unmount } = render(<ProviderLogo providerId={id} />);
      const root = container.firstElementChild as HTMLElement;
      expect(root.getAttribute("data-provider-logo")).toBe(id);
      expect(root.getAttribute("data-provider-logo-kind")).toBe("svg");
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
    expect(root.getAttribute("data-provider-logo-kind")).toBe("svg");
    expect(root.querySelector("svg")).not.toBeNull();
  });

  it("menampilkan huruf awal di kotak berwarna sebagai cadangan untuk provider tanpa SVG", () => {
    expect(hasProviderSvg("acme-gateway")).toBe(false);
    const { container } = render(<ProviderLogo providerId="acme-gateway" />);
    const root = container.firstElementChild as HTMLElement;
    expect(root.getAttribute("data-provider-logo")).toBe("acme-gateway");
    expect(root.getAttribute("data-provider-logo-kind")).toBe("fallback");
    expect(root.querySelector("svg")).toBeNull();
    expect(root.textContent).toBe("A");
    expect(root.style.backgroundColor).not.toBe("");
    expect(root.style.color).not.toBe("");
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
