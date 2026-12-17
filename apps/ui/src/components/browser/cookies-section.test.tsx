// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COOKIE_IMPORT_EVENT, CookiesSection } from "./cookies-section";

const cookies = { pick: vi.fn(), commit: vi.fn(), cancel: vi.fn(), status: vi.fn(), remove: vi.fn(), profiles: vi.fn(), pickProfile: vi.fn() };
const PREVIEW = {
  status: "preview",
  token: "tok",
  fileName: "cookies.txt",
  size: 38_000,
  total: 35,
  skipped: 4,
  truncated: false,
  domainsTruncated: false,
  domains: [{ domain: "github.com", count: 12 }, { domain: "docs.python.org", count: 3 }, { domain: "bank.example.org", count: 7 }],
};
/** "Import cookies" membuka kartu sumber (34.14e); lalu pilih sumber. */
const openSource = async () => fireEvent.click(await screen.findByRole("button", { name: /Import cookies/ }));
const chooseFile = async () => {
  await openSource();
  fireEvent.click(await screen.findByRole("button", { name: "Choose file" }));
};
const wrap = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><CookiesSection /></QueryClientProvider>);

beforeEach(() => {
  Object.values(cookies).forEach((fn) => fn.mockReset());
  cookies.status.mockResolvedValue({ count: 0 });
  (window as unknown as { works: unknown }).works = { desktop: { cookies } };
});
afterEach(() => {
  cleanup();
  delete (window as unknown as { works?: unknown }).works;
});

describe("CookiesSection (34.14)", () => {
  it("tanpa bridge desktop tidak tampil", () => {
    delete (window as unknown as { works?: unknown }).works;
    const { container } = wrap();
    expect(container.firstChild).toBeNull();
  });

  it("pratinjau: semua domain tidak dicentang, tidak ada 'pilih semua', tombol nonaktif; hanya domain terpilih dikirim", async () => {
    cookies.pick.mockResolvedValue(PREVIEW);
    cookies.commit.mockResolvedValue({ imported: 15, skipped: 24, failed: 0, domains: 2 });
    wrap();
    await chooseFile();
    await screen.findByText(/Cookies are login keys/);
    const boxes = screen.getAllByRole("checkbox") as HTMLInputElement[];
    expect(boxes).toHaveLength(3);
    expect(boxes.every((b) => !b.checked)).toBe(true);
    expect(screen.queryByText(/select all/i)).toBeNull();
    const commit = screen.getByRole("button", { name: "Select sites to import" }) as HTMLButtonElement;
    expect(commit.disabled).toBe(true);
    fireEvent.click(screen.getByRole("checkbox", { name: /github\.com/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /docs\.python\.org/ }));
    fireEvent.click(screen.getByRole("button", { name: "Import 15 cookies from 2 sites" }));
    await waitFor(() => expect(cookies.commit).toHaveBeenCalledWith({ token: "tok", domains: ["github.com", "docs.python.org"] }));
    expect(await screen.findByText(/Imported 15 cookies from 2 sites, skipped 24, failed 0/)).toBeTruthy();
    expect(screen.getByText(/plain text and holds login keys/)).toBeTruthy();
  });

  it("Cancel memanggil cancel dan tidak menulis", async () => {
    cookies.pick.mockResolvedValue(PREVIEW);
    wrap();
    await chooseFile();
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(cookies.cancel).toHaveBeenCalledTimes(1);
    expect(cookies.commit).not.toHaveBeenCalled();
    expect(screen.queryByText(/Cookies are login keys/)).toBeNull();
  });

  it("berkas ditolak menampilkan alasan; galat commit = pesan 'Nothing was imported'", async () => {
    cookies.pick.mockResolvedValueOnce({ status: "rejected", reason: "format" });
    wrap();
    await chooseFile();
    expect((await screen.findByRole("alert")).textContent).toMatch(/not a cookies\.txt or JSON/);
    cookies.pick.mockResolvedValueOnce(PREVIEW);
    cookies.commit.mockRejectedValue(new Error("x"));
    await chooseFile();
    fireEvent.click(await screen.findByRole("checkbox", { name: /github\.com/ }));
    fireEvent.click(screen.getByRole("button", { name: /Import 12 cookies/ }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Nothing was imported/);
  });

  it("Delete imported data tampil hanya bila ada impor, lalu memanggil remove", async () => {
    cookies.status.mockResolvedValue({ count: 3 });
    cookies.remove.mockResolvedValue({ removed: 3, failed: 0 });
    wrap();
    fireEvent.click(await screen.findByRole("button", { name: "Delete imported data" }));
    await waitFor(() => expect(cookies.remove).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("Imported cookies deleted.")).toBeTruthy();
  });

  it("event dari menu ⋯ membuka kartu sumber yang sama (tidak langsung dialog berkas)", async () => {
    wrap();
    await screen.findByRole("button", { name: /Import cookies/ });
    window.dispatchEvent(new Event(COOKIE_IMPORT_EVENT));
    expect(await screen.findByText("Where are the cookies?")).toBeTruthy();
    expect(cookies.pick).not.toHaveBeenCalled();
  });
});

describe("CookiesSection dari profil Firefox (34.14e)", () => {
  const FIREFOX = { id: "ff1", browser: "firefox", name: "default-release", categories: ["cookies"] };
  const PROFILE_PREVIEW = { ...PREVIEW, fileName: "", browser: "Firefox", profile: "default-release", size: 90_000 };
  const toProfiles = async () => {
    cookies.profiles.mockResolvedValue([FIREFOX]);
    await openSource();
    fireEvent.click(await screen.findByRole("button", { name: "Choose profile" }));
    await screen.findByText("Choose a Firefox profile");
  };

  it("kartu sumber menjelaskan Chrome/Edge tidak ditawarkan; hanya profil Firefox yang tampil", async () => {
    wrap();
    cookies.profiles.mockResolvedValue([FIREFOX]);
    await openSource();
    expect(screen.getByText(/Chrome and Edge are not offered/)).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: "Choose profile" }));
    await screen.findByText("Choose a Firefox profile");
    expect(screen.getAllByText("Firefox").length).toBeGreaterThan(0);
    expect(screen.queryByText("Chrome")).toBeNull();
    expect(cookies.pickProfile).not.toHaveBeenCalled(); // memilih sumber saja tidak membaca apa pun
  });

  it("profil -> pratinjau domain yang sama (kosong) -> hanya domain terpilih dikirim; tanpa peringatan berkas teks", async () => {
    wrap();
    cookies.pickProfile.mockResolvedValue(PROFILE_PREVIEW);
    cookies.commit.mockResolvedValue({ imported: 12, skipped: 26, failed: 0, domains: 1 });
    await toProfiles();
    fireEvent.click(screen.getByRole("button", { name: "Choose" }));
    await screen.findByText(/Cookies are login keys/);
    expect(cookies.pickProfile).toHaveBeenCalledWith({ id: "ff1" });
    expect(screen.getByText("Sites in this profile")).toBeTruthy();
    expect(screen.getByText(/temporary copy was already deleted/)).toBeTruthy();
    const boxes = screen.getAllByRole("checkbox") as HTMLInputElement[];
    expect(boxes.every((b) => !b.checked)).toBe(true);
    expect((screen.getByRole("button", { name: "Select sites to import" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("checkbox", { name: /github\.com/ }));
    fireEvent.click(screen.getByRole("button", { name: "Import 12 cookies from 1 site" }));
    await waitFor(() => expect(cookies.commit).toHaveBeenCalledWith({ token: "tok", domains: ["github.com"] }));
    expect(await screen.findByText(/Imported 12 cookies from 1 site/)).toBeTruthy();
    expect(screen.queryByText(/plain text and holds login keys/)).toBeNull();
  });

  it.each([
    ["locked", /Close Firefox completely/],
    ["os-denied", /Nothing was read from your browser/],
  ])("galat %s: pesan jelas, Try again, tanpa pratinjau", async (reason, text) => {
    wrap();
    cookies.pickProfile.mockResolvedValue({ status: "error", reason });
    await toProfiles();
    fireEvent.click(screen.getByRole("button", { name: "Choose" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(text);
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
    expect(screen.queryByText(/Cookies are login keys/)).toBeNull();
    expect(cookies.commit).not.toHaveBeenCalled();
  });

  it("Cancel saat menunggu Windows memanggil cancel", async () => {
    wrap();
    cookies.pickProfile.mockReturnValue(new Promise(() => undefined));
    await toProfiles();
    fireEvent.click(screen.getByRole("button", { name: "Choose" }));
    await screen.findByText(/Waiting for Windows/);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(cookies.cancel).toHaveBeenCalledTimes(1);
  });
});

