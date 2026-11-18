// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ErrorNotice, QueryState } from "@/components/kit";
import { describeError } from "@/lib/describe-error";
import { ConfirmHost, confirmAction } from "@/lib/confirm";
import { ApiError } from "@/lib/api";

afterEach(cleanup);

describe("describeError", () => {
  it("separates a rejected token (401) from an unavailable backend (503)", () => {
    expect(describeError(new ApiError("unauthorized", "x", 401)).hint).toMatch(/Settings > Diagnostics/);
    expect(describeError(new ApiError("unavailable", "Your data was created by a newer version.", 503)).title).toBe("Your data was created by a newer version.");
    expect(describeError(new ApiError("offline", "x")).title).toMatch(/Cannot reach/);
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
    expect(screen.getByRole("alert").textContent).toMatch(/Cannot reach Works/);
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
  it("shows the given title and button label, focuses Cancel, and resolves true or false", async () => {
    render(<ConfirmHost />);
    const first = confirmAction("The agent will forget it completely.", { title: "Delete memory?", confirmLabel: "Delete", destructive: true });
    expect(await screen.findByRole("heading", { name: "Delete memory?" })).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancel" })));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await expect(first).resolves.toBe(true);

    const second = confirmAction("It can use these instructions.", { title: "Approve skill?", confirmLabel: "Approve" });
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    await expect(second).resolves.toBe(false);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  it("requires a specific title and button label (enforced by the type)", () => {
    // @ts-expect-error title and confirmLabel are mandatory: no generic "Are you sure?" / "Confirm"
    void (() => confirmAction("Sure?"));
    // @ts-expect-error confirmLabel is mandatory
    void (() => confirmAction("Sure?", { title: "Remove API key?" }));
    expect(true).toBe(true);
  });

  it("falls back to window.confirm when no host is mounted", async () => {
    vi.stubGlobal("confirm", vi.fn(() => true));
    await expect(confirmAction("Sure?", { title: "Remove API key?", confirmLabel: "Remove" })).resolves.toBe(true);
    vi.unstubAllGlobals();
  });
});
