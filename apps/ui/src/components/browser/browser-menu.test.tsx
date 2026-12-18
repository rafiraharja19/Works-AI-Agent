// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { BrowserMenu, type BrowserMenuActions } from "./browser-menu";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Element.prototype.scrollIntoView ??= () => undefined;
  Element.prototype.hasPointerCapture ??= () => false;
});
afterEach(cleanup);

const actions = (): BrowserMenuActions => ({ find: vi.fn(), zoom: vi.fn(), viewport: vi.fn(), appearance: vi.fn(), hardReload: vi.fn(), devtools: vi.fn(), openExternal: vi.fn(), history: vi.fn(), clearData: vi.fn(), settings: vi.fn(), grab: vi.fn(), draw: vi.fn(), importData: vi.fn() });

async function openMenu(hasView = true, a = actions(), zoom = 1) {
  render(<BrowserMenu zoom={zoom} viewport="responsive" appearance="system" hasView={hasView} actions={a} />);
  fireEvent.keyDown(screen.getByRole("button", { name: "Page tools" }), { key: "Enter" });
  await waitFor(() => screen.getByRole("menu"));
  return a;
}
const items = () => screen.getAllByRole("menuitem").map((el) => el.textContent ?? "");

describe("BrowserMenu (34.7d)", () => {
  it("Grab dan Draw (34.9) memanggil handler; nonaktif tanpa side chat", async () => {
    const a = await openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: /Grab page element/ }));
    expect(a.grab).toHaveBeenCalledTimes(1);
    cleanup();
    const b = actions();
    render(<BrowserMenu zoom={1} viewport="responsive" appearance="system" hasView canAttach={false} actions={b} />);
    fireEvent.keyDown(screen.getByRole("button", { name: "Page tools" }), { key: "Enter" });
    expect(((await screen.findByRole("menuitem", { name: /Draw on screenshot/ })) as HTMLElement).getAttribute("aria-disabled")).toBe("true");
  });

  it("urutan item mengikuti Orca, dengan pemisah di antara kelompok", async () => {
    await openMenu();
    const text = items().join("|");
    const order = ["Import browser data…", "Profile", "Grab page element", "Draw on screenshot", "Find on page", "Zoom", "Fit to width", "Viewport size", "Appearance", "Hard reload", "Open browser devtools", "Open in default browser", "Extensions", "History", "Clear browsing data…", "Browser settings…"];
    const positions = order.map((label) => text.indexOf(label));
    expect(positions.every((p) => p >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    expect(screen.getAllByRole("separator")).toHaveLength(5);
  });

  it("item belum ada fiturnya nonaktif, berlabel fase, dan tidak menjalankan apa pun", async () => {
    const a = await openMenu();
    const soon = Array.from(document.querySelectorAll("[data-browser-soon]"));
    expect(soon.map((el) => el.getAttribute("data-browser-soon"))).toEqual(["Profile", "Fit to width", "Extensions"]);
    for (const el of soon) {
      expect(el.getAttribute("aria-disabled")).toBe("true");
      expect(el.querySelector("[data-browser-soon-label]")?.textContent).toBeTruthy();
      fireEvent.click(el);
    }
    for (const fn of Object.values(a)) expect(fn).not.toHaveBeenCalled();
  });

  it("Import browser data… aktif dan memanggil importData (34.14)", async () => {
    const a = await openMenu(false);
    const item = screen.getByRole("menuitem", { name: /Import browser data/ });
    expect(item.getAttribute("aria-disabled")).not.toBe("true");
    fireEvent.click(item);
    expect(a.importData).toHaveBeenCalledTimes(1);
  });

  it("item aktif memanggil handler yang benar dan pintasan tampil", async () => {
    const a = await openMenu();
    for (const shortcut of ["Ctrl+F", "Ctrl+Shift+R", "F12", "Ctrl+H"]) expect(screen.getByText(shortcut)).toBeTruthy();
    fireEvent.click(screen.getByRole("menuitem", { name: /Find on page/ }));
    expect(a.find).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["Hard reload", "hardReload"],
    ["Open browser devtools", "devtools"],
    ["Open in default browser", "openExternal"],
    ["History", "history"],
    ["Browser settings…", "settings"],
  ] as const)("%s memanggil %s", async (name, key) => {
    const a = await openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: new RegExp(name.replace("…", "…")) }));
    expect(a[key]).toHaveBeenCalledTimes(1);
  });

  it("zoom: kurang, tambah, reset (reset nonaktif pada 100%)", async () => {
    const a = await openMenu(true, actions(), 1.25);
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
    fireEvent.click(screen.getByRole("button", { name: "Reset zoom to 100%" }));
    expect(a.zoom).toHaveBeenCalledTimes(3);
    expect(a.zoom).toHaveBeenLastCalledWith(1);
    expect(screen.getByText("125%")).toBeTruthy();
    cleanup();
    await openMenu(true, actions(), 1);
    expect((screen.getByRole("button", { name: "Reset zoom to 100%" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("tanpa halaman: item butuh view nonaktif, History dan Browser settings tetap aktif", async () => {
    const a = await openMenu(false);
    for (const name of [/Find on page/, /Hard reload/, /Open browser devtools/, /Open in default browser/]) {
      const el = screen.getByRole("menuitem", { name });
      expect(el.getAttribute("aria-disabled")).toBe("true");
      fireEvent.click(el);
    }
    fireEvent.click(screen.getByRole("menuitem", { name: /History/ }));
    expect(a.history).toHaveBeenCalledTimes(1);
    expect(a.find).not.toHaveBeenCalled();
    expect(a.hardReload).not.toHaveBeenCalled();
  });
});
