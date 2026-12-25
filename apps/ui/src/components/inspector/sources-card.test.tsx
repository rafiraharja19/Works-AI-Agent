// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CitationChip } from "@/components/citation-chip";
import { SourcesCard, sourceAge } from "@/components/inspector/sources-card";
import type { ChatMessage } from "@/lib/chat-store";
import type { WebSource } from "@/lib/chat-sse";
import { setHighlightedSource } from "@/lib/source-highlight";
import { setSelectedAnswer } from "@/lib/source-answer";
import { openLink } from "@/lib/open-link";

const navigate = vi.fn();
vi.mock("@/lib/open-link", () => ({ openLink: vi.fn() }));
let tavilySource: "gui" | "env" | "none" = "gui";
const apiFetch = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch }));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => navigate }));
vi.mock("@tanstack/react-query", () => ({ useQuery: () => ({ data: { secrets: [{ name: "tavily_api_key", source: tavilySource }] } }) }));

afterEach(() => {
  tavilySource = "gui";
  navigate.mockClear();
  cleanup();
  setHighlightedSource(null);
  setSelectedAnswer(null);
});

const source = (n: number, extra: Partial<WebSource> = {}): WebSource => ({
  title: `Judul ${n}`,
  url: `https://s${n}.example/a`,
  domain: `s${n}.example`,
  snippet: "",
  favicon: "",
  n,
  ...extra,
});
const bot = (id: string, webSources?: WebSource[]) => ({ id, role: "bot", text: "jawaban", webSources }) as unknown as ChatMessage;

describe("SourcesCard tujuan tautan (34.8)", () => {
  it("klik memanggil openLink dan tidak membawa target=_blank; Ctrl/tengah meneruskan opt-out", () => {
    render(<SourcesCard messages={[bot("a", [source(1)])]} />);
    const link = screen.getByRole("link", { name: /Judul 1/ });
    expect(link.getAttribute("target")).toBeNull();
    expect(fireEvent.click(link)).toBe(false); // default dicegah: tidak lewat navigasi bawaan
    expect(openLink).toHaveBeenLastCalledWith("https://s1.example/a", expect.objectContaining({ source: "sources-card" }));
    fireEvent.click(link, { ctrlKey: true });
    expect(vi.mocked(openLink).mock.lastCall?.[1].click?.ctrlKey).toBe(true);
    fireEvent(link, new MouseEvent("auxclick", { bubbles: true, cancelable: true, button: 1 }));
    expect(vi.mocked(openLink)).toHaveBeenCalledTimes(3);
  });
});

describe("SourcesCard (14b.5f)", () => {
  it("memakai jawaban terbaru secara bawaan; tautan aman", () => {
    render(<SourcesCard messages={[bot("a", [source(1)]), bot("b", [source(2), source(3)])]} />);
    expect(screen.getByText("For latest answer")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Sources" })).toBeTruthy();
    expect(screen.queryByText("Judul 1")).toBeNull();
    const link = screen.getByText("Judul 2").closest("a");
    expect(link?.getAttribute("rel")).toBe("noopener noreferrer");
    expect(link?.getAttribute("target")).toBeNull(); // 34.8: lewat openLink
  });

  it("disembunyikan tanpa jawaban; jawaban tanpa sumber menampilkan keadaan kosong", () => {
    const { unmount } = render(<SourcesCard messages={[]} />);
    expect(screen.queryByRole("region", { name: "Sources" })).toBeNull();
    unmount();
    render(<SourcesCard messages={[bot("a", [source(1)]), bot("c")]} />);
    expect(screen.getByText("No sources for this answer")).toBeTruthy();
  });

  it("tanpa sumber di jawaban mana pun dan pencarian web aktif: kartu disembunyikan (C-05)", () => {
    render(<SourcesCard messages={[bot("a")]} />);
    expect(screen.queryByRole("region", { name: "Sources" })).toBeNull();
  });

  it("kunci pencarian kosong: teks kosong menjelaskan dan aksi membuka Settings › Models & keys", () => {
    tavilySource = "none";
    render(<SourcesCard messages={[bot("a")]} />);
    expect(screen.getByText("Web search is off. Add a search key to see sources here.")).toBeTruthy();
    expect(screen.queryByText("No sources for this answer")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add search key" }));
    expect(navigate).toHaveBeenCalledWith({ to: "/settings", search: { section: "models", at: "keys" } });
  });

  it("kunci Tavily terisi, jawaban lain bersumber: teks bawaan tanpa aksi", () => {
    render(<SourcesCard messages={[bot("a", [source(1)]), bot("b")]} />);
    expect(screen.getByText("No sources for this answer")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add search key" })).toBeNull();
  });

  it("memilih jawaban lama mengganti isi kartu dan subjudul", () => {
    render(<SourcesCard messages={[bot("a", [source(1)]), bot("b", [source(2), source(3)])]} />);
    act(() => setSelectedAnswer("a"));
    expect(screen.getByText("Answer 1 of 2")).toBeTruthy();
    expect(screen.getByText("Judul 1")).toBeTruthy();
    expect(screen.queryByText("Judul 2")).toBeNull();
    act(() => setSelectedAnswer("b"));
    expect(screen.getByText("For latest answer")).toBeTruthy();
  });

  it("pill Official hanya untuk tier official; fallback favicon huruf", () => {
    render(<SourcesCard messages={[bot("a", [source(1, { source_tier: "official" }), source(2, { source_tier: "credible", favicon: "x.png" })])]} />);
    expect(screen.getAllByText("Official")).toHaveLength(1);
    expect(screen.getAllByText("s")).toHaveLength(2); // favicon non-lokal (x.png) tidak dimuat -> lencana huruf
  });

  it("favicon dari backend lokal tampil sebagai gambar; gagal atau URL luar tetap lencana huruf", async () => {
    apiFetch.mockImplementation(async (path: string) => {
      if (path.includes("ada.com")) return { blob: async () => new Blob(["x"], { type: "image/png" }) };
      throw new Error("404");
    });
    URL.createObjectURL = vi.fn(() => "blob:favicon-ada");
    const web = (n: number, domain: string, favicon: string) => source(n, { domain, favicon });
    const { container } = render(
      <SourcesCard messages={[bot("a", [web(1, "ada.com", "/api/favicon?domain=ada.com"), web(2, "tidak.com", "/api/favicon?domain=tidak.com"), web(3, "luar.com", "https://www.google.com/s2/favicons?domain=luar.com")])]} />,
    );
    await waitFor(() => expect(container.querySelector("img")?.getAttribute("src")).toBe("blob:favicon-ada"));
    expect(container.querySelectorAll("img")).toHaveLength(1);
    expect(apiFetch).not.toHaveBeenCalledWith(expect.stringContaining("google"));
    expect(screen.getByText("t")).toBeTruthy();
    expect(screen.getByText("l")).toBeTruthy();
  });

  it("sorotan dua arah: chip menyorot baris kartu dan sebaliknya", () => {
    const s = source(2);
    render(
      <>
        <CitationChip source={s} num={2} />
        <SourcesCard messages={[bot("b", [s])]} />
      </>,
    );
    const chip = document.querySelector("[data-cite]") as HTMLElement;
    const row = document.querySelector("[data-source]") as HTMLElement;
    fireEvent.mouseEnter(chip);
    expect(row.hasAttribute("data-active")).toBe(true);
    fireEvent.mouseLeave(chip);
    expect(row.hasAttribute("data-active")).toBe(false);
    fireEvent.focus(row);
    expect(chip.hasAttribute("data-active")).toBe(true);
  });

  it("klik sitasi: kartu tertutup terbuka, jawaban pemilik sumber dipilih, sorotan hilang setelah 1,5 detik", () => {
    vi.useFakeTimers();
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    const a = source(1);
    const b = source(2);
    render(
      <>
        <CitationChip source={a} num={1} />
        <SourcesCard messages={[bot("a", [a]), bot("b", [b])]} />
      </>,
    );
    fireEvent.click(screen.getByText("Sources"));
    expect(screen.getByRole("region", { name: "Sources" }).getAttribute("data-state")).toBe("closed");
    fireEvent.click(document.querySelector("[data-cite]") as HTMLElement);
    expect(screen.getByRole("region", { name: "Sources" }).getAttribute("data-state")).toBe("open");
    expect(screen.getByText("Answer 1 of 2")).toBeTruthy();
    expect((document.querySelector("[data-source]") as HTMLElement).hasAttribute("data-active")).toBe(true);
    act(() => vi.advanceTimersByTime(100));
    expect(scroll).toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1400));
    expect((document.querySelector("[data-source]") as HTMLElement).hasAttribute("data-active")).toBe(false);
    vi.useRealTimers();
  });

  it("accordion sumber di bawah jawaban dihapus", () => {
    const item = readFileSync(new NodeURL("../chat-message-item.tsx", import.meta.url), "utf8");
    expect(item.includes("ChatWebSourcePanel")).toBe(false);
  });
});

describe("sourceAge (11.1i SR2)", () => {
  const now = Date.parse("2026-11-13T00:00:00Z");
  it("tanggal ISO menjadi waktu relatif", () => {
    expect(sourceAge("2026-11-09", now)).toBe("4 days ago");
    expect(sourceAge("2026-11-06", now)).toBe("1 week ago");
    expect(sourceAge("2026-09-13", now)).toBe("2 months ago");
    expect(sourceAge("kemarin", now)).toBe("kemarin");
  });
});
