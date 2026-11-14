// @vitest-environment jsdom
import * as React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ListToolbar } from "@/components/ui/list-toolbar";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => {};
});
afterEach(cleanup);

const kinds = [
  { value: "all", label: "All kinds" },
  { value: "skill", label: "Skills" },
];

function setup(over: Partial<React.ComponentProps<typeof ListToolbar>> = {}) {
  const onQueryChange = vi.fn();
  const onKind = vi.fn();
  const onSort = vi.fn();
  render(
    <ListToolbar
      query=""
      onQueryChange={onQueryChange}
      searchLabel="Search skills"
      filter={{ label: "Kind", groups: [{ label: "Kind", value: "all", all: "all", options: kinds, onChange: onKind }] }}
      sort={{ value: "name", options: [{ value: "name", label: "Name" }, { value: "recent", label: "Recent" }], onChange: onSort }}
      count="14 of 14"
      {...over}
    />,
  );
  return { onQueryChange, onKind, onSort };
}

describe("ListToolbar", () => {
  it("cari: input berlabel memanggil onQueryChange; hitungan jadi status", () => {
    const { onQueryChange } = setup();
    fireEvent.change(screen.getByRole("searchbox", { name: "Search skills" }), { target: { value: "git" } });
    expect(onQueryChange).toHaveBeenCalledWith("git");
    expect(screen.getByRole("status").textContent).toBe("14 of 14");
  });

  it("Kind dan Sort adalah dua tombol terpisah dengan menu radio", async () => {
    const { onKind, onSort } = setup();
    const kind = screen.getByRole("button", { name: "Kind" });
    fireEvent.keyDown(kind, { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitemradio", { name: "Skills" }));
    expect(onKind).toHaveBeenCalledWith("skill");
    fireEvent.keyDown(screen.getByRole("button", { name: "Sort" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitemradio", { name: "Recent" }));
    expect(onSort).toHaveBeenCalledWith("recent");
  });

  it("penanda aktif hanya saat filter berbeda dari nilai 'all'", () => {
    cleanup();
    setup({ filter: { groups: [{ label: "Kind", value: "skill", all: "all", options: kinds, onChange: () => {} }] } });
    expect(screen.getByRole("button", { name: "Kind (filter active)" }).getAttribute("data-active")).toBe("true");
  });

  it("filter, sort, dan hitungan opsional", () => {
    setup({ filter: undefined, sort: undefined, count: undefined });
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });
});
