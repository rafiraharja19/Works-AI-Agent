// @vitest-environment jsdom
import * as React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PathPicker } from "@/components/ui/path-picker";

afterEach(() => {
  cleanup();
  delete (window as { works?: unknown }).works;
});

function Host({ mode, filter }: { mode?: "folder" | "file"; filter?: "all" | "documents" | "images" }) {
  const [value, setValue] = React.useState("C:/work");
  return <PathPicker aria-label="Folder" value={value} onChange={setValue} mode={mode} filter={filter} />;
}

describe("PathPicker", () => {
  it("web/remote: plain text input only, no Browse button", () => {
    render(<Host />);
    expect(screen.queryByRole("button", { name: "Browse…" })).toBeNull();
    const input = screen.getByLabelText("Folder") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "D:/x" } });
    expect(input.value).toBe("D:/x");
  });

  it("desktop folder: Browse calls pickFolder with the current value and fills the input", async () => {
    const pickFolder = vi.fn().mockResolvedValue("E:/picked");
    (window as { works?: unknown }).works = { desktop: { pickFolder, pickFile: vi.fn() } };
    render(<Host />);
    fireEvent.click(screen.getByRole("button", { name: "Browse…" }));
    await waitFor(() => expect((screen.getByLabelText("Folder") as HTMLInputElement).value).toBe("E:/picked"));
    expect(pickFolder).toHaveBeenCalledWith("C:/work");
  });

  it("desktop: cancelled dialog keeps the value; file mode uses pickFile with the fixed filter", async () => {
    const pickFile = vi.fn().mockResolvedValue(null);
    (window as { works?: unknown }).works = { desktop: { pickFolder: vi.fn(), pickFile } };
    render(<Host mode="file" filter="documents" />);
    fireEvent.click(screen.getByRole("button", { name: "Browse…" }));
    await waitFor(() => expect(pickFile).toHaveBeenCalledWith("documents", "C:/work"));
    expect((screen.getByLabelText("Folder") as HTMLInputElement).value).toBe("C:/work");
  });
});
