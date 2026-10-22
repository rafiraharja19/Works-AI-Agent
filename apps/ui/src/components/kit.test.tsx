// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ErrorNotice, QueryState, describeError } from "@/components/kit";
import { ConfirmHost, confirmAction } from "@/lib/confirm";
import { ApiError } from "@/lib/api";

afterEach(cleanup);

describe("describeError", () => {
  it("separates a rejected token (401) from an unavailable backend (503)", () => {
    expect(describeError(new ApiError("unauthorized", "x", 401))).toMatch(/Settings > Diagnostics/);
    expect(describeError(new ApiError("unavailable", "Your data was created by a newer version.", 503))).toBe("Your data was created by a newer version.");
    expect(describeError(new ApiError("offline", "x"))).toMatch(/Cannot reach/);
  });
});

describe("QueryState / ErrorNotice", () => {
  it("shows a Retry button on errors that calls refetch", () => {
    const refetch = vi.fn();
    render(
      <QueryState query={{ isPending: false, isError: true, error: new ApiError("offline", "x"), refetch }}>
        <p>content</p>
      </QueryState>,
    );
    expect(screen.getByRole("alert").textContent).toMatch(/Cannot reach the Works backend/);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(refetch).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("content")).toBeNull();
  });

  it("renders children when loaded and a loading text while pending", () => {
    const { rerender } = render(<QueryState query={{ isPending: true, isError: false, error: null }}><p>content</p></QueryState>);
    expect(screen.getByText("Loading…")).toBeTruthy();
    rerender(<QueryState query={{ isPending: false, isError: false, error: null }}><p>content</p></QueryState>);
    expect(screen.getByText("content")).toBeTruthy();
  });

  it("omits Retry when no handler is given", () => {
    render(<ErrorNotice error={new Error("boom")} />);
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
    expect(screen.getByRole("alert").textContent).toBe("boom");
  });
});

describe("confirmAction", () => {
  it("resolves true on Confirm and false on Cancel, using the app dialog", async () => {
    render(<ConfirmHost />);
    const first = confirmAction("Delete this thing?");
    fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
    await expect(first).resolves.toBe(true);

    const second = confirmAction("Approve the plugin?");
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    await expect(second).resolves.toBe(false);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  it("falls back to window.confirm when no host is mounted", async () => {
    vi.stubGlobal("confirm", vi.fn(() => true));
    await expect(confirmAction("Sure?")).resolves.toBe(true);
    vi.unstubAllGlobals();
  });
});
