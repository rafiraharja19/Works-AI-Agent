// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const load = vi.fn();
vi.mock("@/lib/favicon-cache", () => ({ faviconUrl: (d: string) => `/api/favicon?domain=${encodeURIComponent(d)}`, loadLocalFavicon: (p: string) => load(p) }));
import { SiteFavicon, faviconHost } from "./site-favicon";

afterEach(() => {
  cleanup();
  load.mockReset();
});

describe("SiteFavicon", () => {
  it("hanya host http(s) yang diminta", () => {
    expect(faviconHost("https://github.com/a?b=1")).toBe("github.com");
    expect(faviconHost("file:///C:/x")).toBe("");
    expect(faviconHost("not a url")).toBe("");
  });
  it("memuat lewat /api/favicon (blob) dan menampilkan gambar", async () => {
    load.mockResolvedValue("blob:abc");
    render(<SiteFavicon url="https://github.com/x" fallback={<span>G</span>} />);
    await waitFor(() => expect(document.querySelector("img[data-site-favicon='github.com']")?.getAttribute("src")).toBe("blob:abc"));
    expect(load).toHaveBeenCalledWith("/api/favicon?domain=github.com");
  });
  it("gagal -> fallback, URL non-http tidak memanggil backend", async () => {
    load.mockResolvedValue(null);
    render(<SiteFavicon url="https://nofav.test" fallback={<span>N</span>} />);
    await screen.findByText("N");
    cleanup();
    load.mockClear();
    render(<SiteFavicon url="about:blank" fallback={<span>B</span>} />);
    expect(screen.getByText("B")).toBeTruthy();
    expect(load).not.toHaveBeenCalled();
  });
});
