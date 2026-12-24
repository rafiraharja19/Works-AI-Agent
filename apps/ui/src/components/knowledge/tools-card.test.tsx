// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CreateToolForm } from "@/components/knowledge/tools-card";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Create tool form", () => {
  it("submits a new tool through the form and nothing else", async () => {
    const calls = stubBackend({ "POST /api/tools-catalog/authored": { ok: true, request_id: "r1" } });
    renderWithApp(<CreateToolForm onDone={() => undefined} />);
    await screen.findByRole("button", { name: "Submit for review" });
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
});

describe("MCP form single place (L4.5)", () => {
  it("only access-section renders McpForm", async () => {
    const files = import.meta.glob(["../**/*.tsx", "!../**/*.test.tsx"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;
    const users = Object.entries(files).filter(([path, src]) => /<McpForm\b/.test(src)).map(([path]) => path);
    expect(users).toEqual(["../settings/access-section.tsx"]);
  });
});
