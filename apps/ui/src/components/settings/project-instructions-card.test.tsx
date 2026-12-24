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
});
