// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PaneCard } from "@/components/kit";
import { PaneNav } from "@/components/settings/pane-nav";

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
    Element.prototype.scrollIntoView = scroll;
    render(<Host titles={["Alpha", "Beta", "Gamma"]} />);
    const nav = await screen.findByRole("navigation", { name: "On this pane" });
    expect(nav.querySelectorAll("button")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Beta" }));
    await waitFor(() => expect(scroll).toHaveBeenCalledTimes(1));
    expect(scroll.mock.contexts[0]).toBe(screen.getByRole("heading", { name: "Beta" }).closest("section"));
  });
});
