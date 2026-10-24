// @vitest-environment jsdom
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { Inbox } from "lucide-react";
import { afterEach, describe, expect, it } from "vitest";
import { EmptyState } from "@/components/ui/empty-state";
import { Spinner } from "@/components/ui/spinner";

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

  it("renders the single action when given", () => {
    render(
      <EmptyState icon={Inbox} action={<button type="button">Create task</button>}>
        No scheduled tasks yet.
      </EmptyState>,
    );
    expect(screen.getByRole("button", { name: "Create task" })).toBeTruthy();
  });

  it("has no dashed box", () => {
    const { container } = render(<EmptyState icon={Inbox}>Empty.</EmptyState>);
    expect(container.innerHTML).not.toMatch(/border-dashed/);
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
