// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PaneCard } from "@/components/kit";
import { PaneNav, isNewIn, revealInScroller } from "@/components/settings/pane-nav";

afterEach(cleanup);

function Host({ titles }: { titles: string[] }) {
  const ref = createRef<HTMLDivElement>();
  return (
    <div ref={ref}>
      <PaneNav body={ref} paneId="x" />
      {titles.map((title) => (
        <PaneCard key={title} title={title}>
          <p>{title} body</p>
        </PaneCard>
      ))}
    </div>
  );
}

describe("PaneNav", () => {
  it("is hidden with fewer than 3 cards", async () => {
    render(<Host titles={["A", "B"]} />);
    await Promise.resolve();
    expect(screen.queryByRole("navigation", { name: "On this pane" })).toBeNull();
  });

  it("lists the cards and scrolls to the chosen one", async () => {
    const scroll = vi.fn();
    HTMLElement.prototype.scrollTo = scroll as never;
    render(<Host titles={["Alpha", "Beta", "Gamma"]} />);
    const nav = await screen.findByRole("navigation", { name: "On this pane" });
    expect(nav.querySelectorAll("button")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Beta" }));
    await waitFor(() => expect(scroll).toHaveBeenCalledTimes(1));
    expect(scroll.mock.calls[0][0]).toHaveProperty("top");
  });
});

describe("isNewIn", () => {
  it("is true only for the release it names", () => {
    expect(isNewIn("1.10", "1.10.3")).toBe(true);
    expect(isNewIn("1.10", "1.11.0")).toBe(false);
    expect(isNewIn("1.10", undefined)).toBe(false);
    expect(isNewIn(undefined, "1.10.0")).toBe(false);
  });
});

describe("revealInScroller", () => {
  const rect = (left: number, right: number, top = 0, bottom = 30) => ({ left, right, top, bottom, width: right - left, height: bottom - top, x: left, y: top, toJSON: () => ({}) }) as DOMRect;
  it("scrolls the row sideways when the active pane is cut off at 720 px", () => {
    const box = document.createElement("nav");
    const el = document.createElement("a");
    box.getBoundingClientRect = () => rect(0, 720);
    el.getBoundingClientRect = () => rect(700, 800);
    revealInScroller(box, el);
    expect(box.scrollLeft).toBe(88);
  });
  it("does nothing when the pane is already visible", () => {
    const box = document.createElement("nav");
    const el = document.createElement("a");
    box.getBoundingClientRect = () => rect(0, 720, 0, 100);
    el.getBoundingClientRect = () => rect(100, 200, 20, 40);
    revealInScroller(box, el);
    expect(box.scrollLeft + box.scrollTop).toBe(0);
  });
});
