// @vitest-environment jsdom
import * as React from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { TOOL_NAME_LIMIT, ToolList, clipToolName, type ToolListGroup } from "@/components/ui/tool-list";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => {};
});
afterEach(cleanup);

const LONG = "fetch_url_and_extract_readable_article_text_with_metadata_and_links";
const groups: ToolListGroup[] = [
  {
    id: "builtin",
    label: "Built-in",
    items: [
      { name: "read_file", description: "Read a text file", tier: "read" },
      { name: "list_dir", description: "List a folder", tier: "read" },
      { name: LONG, description: "Download a page", tier: "read" },
      { name: "write_file", description: "Write a file", tier: "write" },
    ],
  },
  { id: "gh", label: "GitHub", badge: "MCP", items: [{ name: "search_repos", description: "Find repositories" }, { name: "get_issue" }] },
];

function setup(selected: string[] = []) {
  const onChange = vi.fn();
  const view = render(<ToolList groups={groups} selected={selected} onChange={onChange} />);
  return { onChange, ...view };
}

describe("ToolList", () => {
  it("semua grup mulai terlipat (KC-5); klik membuka grup dan subgrup Read-only/Write tampil", () => {
    setup();
    expect(screen.getByRole("button", { name: /^Built-in/ }).getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByRole("button", { name: /^GitHub/ }).getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("Read-only tools")).toBeNull();
    expect(screen.queryByText("search_repos")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Built-in/ }));
    expect(screen.getByRole("button", { name: /^Built-in/ }).getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Read-only tools")).toBeTruthy();
    expect(screen.getByText("Write tools")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^GitHub/ }));
    expect(screen.getByText("search_repos")).toBeTruthy();
  });

  it("hitungan 'N of M selected' dan Clear all", () => {
    const { onChange } = setup(["read_file", "get_issue"]);
    expect(screen.getByText("2 of 6 selected")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Clear all" }));
    expect(onChange).toHaveBeenCalledWith([]);
  });

  it("pilih satu tool dan Select all/Clear per grup dan subgrup", () => {
    const { onChange } = setup(["list_dir"]);
    fireEvent.click(screen.getByRole("button", { name: /^Built-in/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: "read_file" }));
    expect(onChange).toHaveBeenLastCalledWith(["list_dir", "read_file"]);
    fireEvent.click(screen.getByRole("button", { name: "Select all in Built-in" }));
    expect([...onChange.mock.calls.at(-1)![0]].sort()).toEqual(["list_dir", "read_file", LONG, "write_file"].sort());
    fireEvent.click(screen.getByRole("button", { name: "Clear Built-in" }));
    expect(onChange).toHaveBeenLastCalledWith([]);
    fireEvent.click(screen.getByRole("button", { name: "Select all write tools in Built-in" }));
    expect([...onChange.mock.calls.at(-1)![0]].sort()).toEqual(["list_dir", "write_file"]);
  });

  it("kotak grup campuran saat sebagian terpilih", () => {
    setup(["read_file"]);
    const box = screen.getByRole("checkbox", { name: "Select all in Built-in" }) as HTMLInputElement;
    expect(box.indeterminate).toBe(true);
    expect(box.checked).toBe(false);
  });

  it("cari: nama atau deskripsi, grup berisi hasil terbuka otomatis, hitungan 'x of y'", () => {
    setup();
    fireEvent.change(screen.getByRole("searchbox", { name: "Search tools" }), { target: { value: "repositories" } });
    expect(screen.getByText("search_repos")).toBeTruthy();
    expect(screen.queryByText("read_file")).toBeNull();
    expect(screen.getByText("1 of 6")).toBeTruthy();
    fireEvent.change(screen.getByRole("searchbox", { name: "Search tools" }), { target: { value: "zzz" } });
    expect(screen.getByText("No tools match.")).toBeTruthy();
  });

  it("filter Selected menyaring ke tool terpilih", async () => {
    setup(["write_file"]);
    fireEvent.keyDown(screen.getByRole("button", { name: "Show" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitemradio", { name: "Selected" }));
    expect(screen.getByText("write_file")).toBeTruthy();
    expect(screen.queryByText("read_file")).toBeNull();
    expect(screen.getByRole("button", { name: "Show (filter active)" })).toBeTruthy();
  });

  it("sort Name: tool urut abjad", async () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: /^Built-in/ }));
    fireEvent.keyDown(screen.getByRole("button", { name: "Sort" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitemradio", { name: "Name" }));
    const names = screen.getAllByRole("checkbox").map((c) => c.getAttribute("aria-label"));
    expect(names.indexOf("list_dir")).toBeLessThan(names.indexOf("read_file"));
  });

  it("nama dipotong di 120 karakter dengan ellipsis; daftar maks 60vh", () => {
    expect(TOOL_NAME_LIMIT).toBe(120); // S7.1: angka dari audit; tes dulu hanya membandingkan dengan konstanta sendiri
    expect(clipToolName("a".repeat(120))).toHaveLength(120);
    expect(clipToolName("a".repeat(121))).toHaveLength(120);
    const clipped = clipToolName("b".repeat(300));
    expect(clipped).toHaveLength(120);
    expect(clipped.endsWith("…")).toBe(true);
    const { container } = setup();
    fireEvent.click(screen.getByRole("button", { name: /^Built-in/ }));
    expect(container.querySelector(".max-h-\\[60vh\\]")).toBeTruthy();
    expect(screen.getByText(LONG).className).toContain("truncate");
  });

  it("aksesibilitas: grup berlabel, tombol lipat aria-expanded, tiap tool kotak centang bernama, hitungan status", () => {
    setup();
    expect(screen.getByRole("region", { name: "Built-in" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Built-in/ }));
    const read = screen.getByRole("group", { name: "Read-only tools in Built-in" });
    expect(within(read).getByRole("checkbox", { name: "read_file" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("0 of 6 selected");
  });
});

describe("ToolList readOnly", () => {
  it("shows groups collapsed initially and rows without checkboxes, Select all, filter or footer when expanded", () => {
    render(<ToolList readOnly groups={[{ id: "a", label: "Built-in", items: [{ name: "read_file", tier: "read" }, { name: "run_shell", tier: "write" }] }]} selected={[]} onChange={() => undefined} />);
    expect(screen.getByRole("button", { name: /^Built-in/ }).getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("read_file")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Built-in/ }));
    expect(screen.getByText("read_file")).toBeTruthy();
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(screen.queryByText("Select all")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByRole("button", { name: /Show/ })).toBeNull();
  });
});

describe("ToolList disabled items", () => {
  const groups: ToolListGroup[] = [
    { id: "a", label: "Built-in", items: [{ name: "read_file", tier: "read" }] },
    { id: "locked", label: "Not available to subagents", items: [{ name: "delegate", disabled: true, description: "Subagents cannot create more subagents." }, { name: "todo", disabled: true, description: "Only for the main model." }] },
  ];
  it("starts locked group collapsed (KC-5), then shows locked rows greyed out, unselectable, with reason and skips them in counts", () => {
    const onChange = vi.fn();
    render(<ToolList groups={groups} selected={[]} onChange={onChange} />);
    const lockedToggle = screen.getByRole("button", { name: /^Not available to subagents/ });
    expect(lockedToggle.getAttribute("aria-expanded")).toBe("false");
    // kepala grup sewarna baris kartu, bukan abu-abu
    expect(lockedToggle.parentElement?.className).not.toContain("bg-surface");
    expect(lockedToggle.closest("section")?.parentElement?.className).toContain("bg-grouped-card");
    expect(screen.queryByRole("checkbox", { name: "delegate" })).toBeNull();
    fireEvent.click(lockedToggle);
    const box = screen.getByRole("checkbox", { name: "delegate" }) as HTMLInputElement;
    expect(box.disabled).toBe(true);
    expect(document.getElementById(box.getAttribute("aria-describedby") ?? "")?.textContent).toBe("Subagents cannot create more subagents.");
    expect(screen.getByText("0 of 1 selected")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Select all in Not available to subagents" })).toBeNull();
    expect(screen.queryByText("Read-only tools in Not available to subagents")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Select all in Built-in" }));
    expect(onChange).toHaveBeenCalledWith(["read_file"]);
  });
});
