// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Trail } from "@/components/trail";

afterEach(cleanup);

describe("Trail (N-2, N-8)", () => {
  it("makes every parent clickable, marks the current page, and hides far parents when narrow", () => {
    const top = vi.fn();
    render(<Trail crumbs={[{ label: "Top", onClick: top }, { label: "Parent", onClick: () => undefined }, { label: "Here" }]} />);
    fireEvent.click(screen.getByRole("button", { name: "Top" }));
    expect(top).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Here").getAttribute("aria-current")).toBe("page");
    expect(screen.queryByRole("button", { name: "Here" })).toBeNull();
    expect(screen.getByRole("button", { name: "Top" }).className).toContain("max-md:hidden");
    expect(screen.getByRole("button", { name: "Parent" }).className).not.toContain("max-md:hidden");
  });
});
