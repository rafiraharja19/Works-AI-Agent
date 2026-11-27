// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ToolsCard } from "@/components/knowledge/tools-card";
import { renderWithApp, stubBackend } from "@/test/render";
import { pickOption } from "@/test/pick-option";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const catalogItems = [
  { name: "read_file", source: "builtin", tier: "read", approval: false, status: "available", description: "Read a text file in an allowed folder.", detail: "" },
  { name: "run_shell", source: "builtin", tier: "exec", approval: true, status: "available", description: "Run a shell command (always asks you first).", detail: "" },
  { name: "gh__issue_search", source: "mcp", tier: "read", approval: false, status: "available", description: "", detail: "MCP server gh" },
  { name: "adder", source: "authored", tier: "exec", approval: true, status: "active", description: "", detail: "Version 2" },
];

describe("Tools card", () => {
  const base = {};

  it("groups tools by source in a read-only ToolList, with tier subgroups and no checkboxes", async () => {
    stubBackend({ ...base, "GET /api/tools-catalog": { items: catalogItems, counts: { builtin: 2, mcp: 1, authored: 1 } } });
    renderWithApp(<ToolsCard />);
    expect(await screen.findByRole("region", { name: "Built-in" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "gh" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Created" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Built-in, 2 tools/ }).getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: /^Built-in, 2 tools/ }));
    expect(await screen.findByText("Run a command")).toBeTruthy(); // friendly name; the id is in the detail
    expect(screen.getByText("Write tools")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^gh, 1 tools/ }));
    expect(await screen.findByText("Issue search")).toBeTruthy();
    expect(screen.getByText("issue_search · MCP tool from gh · MCP server gh")).toBeTruthy();
  });

  it("searches the tool list", async () => {
    stubBackend({ ...base, "GET /api/tools-catalog": { items: catalogItems, counts: {} } });
    renderWithApp(<ToolsCard />);
    fireEvent.change(await screen.findByRole("searchbox", { name: "Search tools" }), { target: { value: "adder" } });
    expect(await screen.findByText("Adder")).toBeTruthy();
    expect(screen.queryByText("Run a command")).toBeNull();
  });

  it("submits a new tool through the form and nothing else", async () => {
    const calls = stubBackend({ ...base, "GET /api/tools-catalog": { items: [], counts: {} }, "POST /api/tools-catalog/authored": { ok: true, request_id: "r1" } });
    renderWithApp(<ToolsCard />);
    fireEvent.click(await screen.findByRole("button", { name: "Create tool" }));
    const fill = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
    fill(/^Name/, "adder");
    fill(/^Functions/, "add, sub");
    fill(/^What it does/, "Adds two integers.");
    fill(/^Code/, "def add(a, b):\n    return a + b\n");
    fill(/^Tests/, "import unittest\n");
    fill(/^Allowed websites/, "api.example.com, other.example.com");
    fireEvent.click(screen.getByRole("button", { name: "Submit for review" }));
    await waitFor(() => expect(calls.find((call) => call.key === "POST /api/tools-catalog/authored")?.body).toEqual({
      name: "adder",
      description: "Adds two integers.",
      functions: ["add", "sub"],
      code: "def add(a, b):\n    return a + b\n",
      tests: "import unittest\n",
      network: ["api.example.com", "other.example.com"],
    }));
  });

  it("has no MCP server form: servers are registered only in Access (L4.5)", async () => {
    stubBackend({ ...base, "GET /api/tools-catalog": { items: [], counts: {} } });
    renderWithApp(<ToolsCard />);
    await screen.findByRole("button", { name: "Create tool" });
    expect(screen.queryByRole("button", { name: "Add MCP server" })).toBeNull();
  });
});

describe("MCP form single place (L4.5)", () => {
  it("only access-section renders McpForm", async () => {
    const files = import.meta.glob(["../**/*.tsx", "!../**/*.test.tsx"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;
    const users = Object.entries(files).filter(([path, src]) => /<McpForm\b/.test(src)).map(([path]) => path);
    expect(users).toEqual(["../settings/access-section.tsx"]);
  });
});
