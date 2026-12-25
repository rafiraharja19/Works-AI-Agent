// @vitest-environment jsdom
import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppSidebar } from "@/components/app-sidebar";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

const base = { pending: 3, showSettings: true, overlayOpen: false, onOverlayClose: () => undefined };

/** 36.11a: tanpa pengaturan, DOM sidebar harus sama persis dengan sebelum daftar item. Snapshot direkam dari kode lama. */
describe("AppSidebar default DOM (36.11a)", () => {
  it.each([
    ["expanded", {}],
    ["rail", { mode: "rail" as const }],
    ["overlay", { overlayOpen: true }],
    ["remote", { showSettings: false }],
  ])("is unchanged (%s)", async (name, props) => {
    stubBackend({ "GET /api/skill-proposals": { proposals: [{ name: "s" }] } });
    renderWithApp(<AppSidebar {...base} {...props} />, "/chat");
    const node = name === "overlay" ? await screen.findByRole("dialog", { name: "Main navigation" }) : (await screen.findByRole("navigation", { name: "Main" })).closest("aside")!;
    await within(node).findByLabelText("1 waiting");
    // id buatan Radix bergantung pada urutan render, bukan bagian dari tampilan.
    const html = node.outerHTML.replace(/(id|aria-controls|aria-labelledby|aria-describedby)="(radix-[^"]*|:r[^"]*)"/g, '$1="radix"').replace(/></g, ">\n<");
    await expect(html).toMatchFileSnapshot(`./__snapshots__/app-sidebar-${name}.html`);
  });
});
