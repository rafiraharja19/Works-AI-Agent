// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProjectInstructionsCard } from "@/components/settings/project-instructions-card";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const file = (name: string, status = "ok", line: number | null = null) => ({ name, status, chars: 10, truncated: false, line });
const OVERVIEW = {
  max_folders: 3,
  folders: [
    { path: "D:\\Work\\app", access: "read", enabled: false, files: [file("AGENTS.md")] },
    { path: "D:\\Work\\evil", access: "read", enabled: false, files: [file("CLAUDE.md", "injection", 4)] },
    { path: "D:\\Work\\plain", access: "read", enabled: false, files: [] },
  ],
};

describe("Project instructions card", () => {
  it("lists only folders that have an instruction file and explains refusals", async () => {
    stubBackend({ "GET /api/project-instructions": OVERVIEW });
    renderWithApp(<ProjectInstructionsCard />);
    expect(await screen.findByText("D:\\Work\\app")).toBeTruthy();
    expect(screen.queryByText("D:\\Work\\plain")).toBeNull();
    expect(screen.getByText(/CLAUDE.md refused: line 4/)).toBeTruthy();
  });

  it("turns a folder on and keeps a refused-only folder from being turned on", async () => {
    const calls = stubBackend({ "GET /api/project-instructions": OVERVIEW, "PUT /api/project-instructions": { folder: OVERVIEW.folders[0] } });
    renderWithApp(<ProjectInstructionsCard />);
    await screen.findByText("D:\\Work\\app");
    const boxes = screen.getAllByRole("switch") as HTMLButtonElement[];
    expect(boxes[1]!.disabled).toBe(true);
    fireEvent.click(boxes[0]!);
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/project-instructions")?.body).toEqual({ path: "D:\\Work\\app", enabled: true }));
  });

  it("says so when no folder has an instruction file", async () => {
    stubBackend({ "GET /api/project-instructions": { max_folders: 3, folders: [OVERVIEW.folders[2]] } });
    renderWithApp(<ProjectInstructionsCard />);
    expect(await screen.findByText(/None of your allowed folders has an AGENTS.md/)).toBeTruthy();
  });

  it("keeps folders over a lowered limit on, says so, and blocks turning more on", async () => {
    const on = (path: string) => ({ path, access: "read", enabled: true, files: [file("AGENTS.md")] });
    stubBackend({ "GET /api/project-instructions": { max_folders: 1, folders: [on("D:\\Work\\a"), on("D:\\Work\\b"), OVERVIEW.folders[0]] } });
    renderWithApp(<ProjectInstructionsCard />);
    expect(await screen.findByText(/2 folders are on, more than the limit of 1/)).toBeTruthy();
    const boxes = screen.getAllByRole("switch") as HTMLButtonElement[];
    expect(boxes.map((box) => [box.getAttribute("aria-checked"), box.disabled])).toEqual([["true", false], ["true", false], ["false", true]]);
  });

  it("saves the two limits on leaving the field, within the written bounds", async () => {
    const calls = stubBackend({ "GET /api/project-instructions": { ...OVERVIEW, max_chars: 4000 }, "PUT /api/ui-settings": {} });
    renderWithApp(<ProjectInstructionsCard />);
    const chars = (await screen.findByRole("spinbutton", { name: "Characters per file" })) as HTMLInputElement;
    const folders = screen.getByRole("spinbutton", { name: "Folders" }) as HTMLInputElement;
    expect([chars.value, folders.value]).toEqual(["4000", "3"]);
    expect(screen.getByText(/500 to 16,000/)).toBeTruthy();
    expect(screen.getByText(/1 to 8/)).toBeTruthy();
    fireEvent.change(chars, { target: { value: "99999" } });
    fireEvent.blur(chars);
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/ui-settings")?.body).toEqual({ instruction_chars: 16000 }));
    expect(chars.value).toBe("16000");
    fireEvent.change(folders, { target: { value: "" } });
    fireEvent.blur(folders);
    expect(folders.value).toBe("3");
    expect(calls.filter((call) => call.key === "PUT /api/ui-settings")).toHaveLength(1);
  });

  it("marks a file cut by its own limit and one cut by the total differently", async () => {
    const cut = (name: string, extra: object) => ({ ...file(name), truncated: true, chars: 20000, kept: 4000, total_cut: false, ...extra });
    const folder = { ...OVERVIEW.folders[0]!, enabled: true, files: [cut("AGENTS.md", {}), cut("CLAUDE.md", { kept: 7950, total_cut: true })] };
    stubBackend({ "GET /api/project-instructions": { max_folders: 3, max_chars: 4000, total_chars: 32000, folders: [folder] } });
    renderWithApp(<ProjectInstructionsCard />);
    expect(await screen.findByText("AGENTS.md: Cut at 4,000 characters")).toBeTruthy();
    expect(screen.getByText("CLAUDE.md: Cut to 7,950 characters to fit the 32,000 total")).toBeTruthy();
  });
});
