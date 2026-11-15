// @vitest-environment jsdom
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Inbox } from "lucide-react";
import { afterEach, describe, expect, it } from "vitest";
import { EmptyState } from "@/components/ui/empty-state";
import { ArtifactLoadFailed, ImageLoadFailed } from "@/components/ui/load-failed";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { vi } from "vitest";

afterEach(cleanup);

const SRC = join(import.meta.dirname, "..", "..");

function sourceFiles(dir = SRC): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

describe("Spinner", () => {
  it("is a status region with a text label and a hidden icon", () => {
    const { container } = render(<Spinner />);
    expect(screen.getByRole("status").textContent).toBe("Loading…");
    expect(container.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("accepts a specific label", () => {
    render(<Spinner label="Loading conversations…" />);
    expect(screen.getByRole("status", { name: "" }).textContent).toBe("Loading conversations…");
  });
});

describe("EmptyState", () => {
  it("shows an icon, one sentence, and no action by default", () => {
    const { container } = render(<EmptyState icon={Inbox}>Nothing is waiting for you.</EmptyState>);
    expect(screen.getByText("Nothing is waiting for you.")).toBeTruthy();
    expect(container.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("renders an optional h3 title between the tile and the sentence; none by default", () => {
    const { container, rerender } = render(<EmptyState icon={Inbox}>Sentence.</EmptyState>);
    expect(screen.queryByRole("heading")).toBeNull();
    rerender(<EmptyState icon={Inbox} title="Pair this device">Sentence.</EmptyState>);
    const h = screen.getByRole("heading", { level: 3, name: "Pair this device" });
    expect(h.previousElementSibling?.hasAttribute("data-empty-tile")).toBe(true);
    expect(h.nextElementSibling?.textContent).toBe("Sentence.");
    expect(container.querySelectorAll("h3")).toHaveLength(1);
  });

  it("renders the single action when given", () => {
    render(
      <EmptyState icon={Inbox} action={<button type="button">Create task</button>}>
        No scheduled tasks yet.
      </EmptyState>,
    );
    expect(screen.getByRole("button", { name: "Create task" })).toBeTruthy();
  });

  it("puts the icon in a 30 px tile", () => {
    const { container } = render(<EmptyState icon={Inbox}>Empty.</EmptyState>);
    const tile = container.querySelector("[data-empty-tile]");
    expect(tile?.className).toMatch(/size-\[30px\]/);
    expect(tile?.querySelector("svg")).toBeTruthy();
  });

  it("has no dashed box", () => {
    const { container } = render(<EmptyState icon={Inbox}>Empty.</EmptyState>);
    expect(container.innerHTML).not.toMatch(/border-dashed/);
  });
});

describe("Skeleton", () => {
  it("is hidden from assistive tech and pulses only without reduced motion", () => {
    const { container } = render(<Skeleton className="w-24" />);
    const bar = container.querySelector("[data-skeleton]");
    expect(bar?.getAttribute("aria-hidden")).toBe("true");
    expect(bar?.className).toMatch(/motion-safe:animate-\[pulse_1\.2s/);
    expect(bar?.className).toMatch(/w-24/);
  });
});

describe("keadaan gagal", () => {
  it("image: replacement box with message and Retry", () => {
    const onRetry = vi.fn();
    render(<ImageLoadFailed message="Couldn't load this image." retryLabel="Retry" onRetry={onRetry} />);
    expect(screen.getByRole("img", { name: "Couldn't load this image." })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("artifact: titled card with an alert and Retry", () => {
    const onRetry = vi.fn();
    render(<ArtifactLoadFailed title="Revenue by quarter" message="This artifact couldn't be shown." retryLabel="Retry" onRetry={onRetry} />);
    expect(screen.getByText("Revenue by quarter")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain("This artifact couldn't be shown.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe("14.5-c: pemindai sumber", () => {
  it('teks "Loading…" polos hanya ada di Spinner', () => {
    const offenders = sourceFiles()
      .filter((file) => !file.endsWith(join("components", "ui", "spinner.tsx")))
      .filter((file) => /Loading…|Loading\.\.\./.test(readFileSync(file, "utf8")))
      .map((file) => file.slice(SRC.length + 1));
    expect(offenders).toEqual([]);
  });

  it("kotak teks putus-putus (Empty di kit) sudah diganti EmptyState", () => {
    const offenders = sourceFiles()
      .filter((file) => /<Empty>|export function Empty\b/.test(readFileSync(file, "utf8")))
      .map((file) => file.slice(SRC.length + 1));
    expect(offenders).toEqual([]);
  });
});
