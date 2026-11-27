// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Sparkles } from "lucide-react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AttachMenu } from "@/components/files/attach-menu";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => undefined;
});

afterEach(cleanup);

describe("AttachMenu (25d.1)", () => {
  it("uses compact 200px dropdown card style without legacy size/padding overrides", async () => {
    const onToggle = vi.fn();
    render(
      <AttachMenu
        onFiles={() => undefined}
        label="Attach files"
        modeSectionLabel="Tools"
        modes={[
          {
            id: "research",
            label: "Deep research",
            icon: Sparkles,
            checked: true,
            onToggle,
          },
        ]}
      >
        +
      </AttachMenu>,
    );

    const trigger = screen.getByRole("button", { name: "Attach files" });
    fireEvent.keyDown(trigger, { key: "Enter" });

    const menu = await screen.findByRole("menu");
    expect(menu.className).toContain("min-w-[200px]");
    expect(menu.className).toContain("bg-pop");
    expect(menu.className).toContain("p-[3px]");
    expect(menu.className).not.toContain("min-w-64");
    expect(menu.className).not.toContain("rounded-xl");
    expect(menu.className).not.toContain("p-1.5");

    const uploadItem = screen.getByRole("menuitem", { name: /Upload/i });
    expect(uploadItem.className).toContain("text-footnote");
    expect(uploadItem.className).not.toContain("text-body");
    expect(uploadItem.className).not.toContain("py-3");

    const modeItem = screen.getByRole("menuitemcheckbox", { name: "Deep research" });
    expect(modeItem.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(modeItem);
    expect(onToggle).toHaveBeenCalledWith(false);
  });
});
