// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WifiOff } from "lucide-react";
import { WarningCard } from "./warning-card";

afterEach(cleanup);

describe("WarningCard", () => {
  it("answer: kartu dengan border nada, teks utama, dan aksi", () => {
    const onClick = vi.fn();
    render(<WarningCard tone="danger" title="Failed" detail="Why" action={{ label: "Retry", onClick }} />);
    const card = screen.getByRole("alert");
    expect(card.className).toContain("border-status-danger");
    expect(card.className).toContain("text-foreground");
    expect(screen.getByText("Why")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("banner tanpa aksi: tidak ada tombol, di kolom chat", () => {
    render(<WarningCard tone="danger" icon={WifiOff} title="Offline" placement="banner" role="status" />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByRole("status").getAttribute("data-placement")).toBe("banner");
  });

  it("toast: pil gelap tanpa border nada", () => {
    render(<WarningCard tone="warning" title="Hmm" placement="toast" />);
    const card = screen.getByRole("alert");
    expect(card.className).toContain("bg-foreground");
    expect(card.className).not.toContain("border-status-warning");
  });
});
