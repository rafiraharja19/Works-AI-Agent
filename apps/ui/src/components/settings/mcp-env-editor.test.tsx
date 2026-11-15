// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccessSection } from "@/components/settings/access-section";
import { mcpApprovalText, type McpServer } from "@/lib/settings-api";
import { renderWithApp, stubBackend } from "@/test/render";

const confirmAction = vi.hoisted(() => vi.fn().mockResolvedValue(true));
vi.mock("@/lib/confirm", () => ({ confirmAction }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  confirmAction.mockClear();
});

const SERVER = {
  id: "weather",
  transport: "stdio",
  command: "npx",
  args: ["-y", "weather-mcp@1.2.0"],
  cwd: null,
  url: null,
  env_refs: { WEATHER_TOKEN: "secret:mcp_env_0123456789abcdef", REGION: "env:SOME_HOST_VAR" },
  trust: "ask",
  status: "pending",
  auth: "none",
  oauth: null,
  runtime: null,
  manifest: {
    transport: "stdio",
    command_line: "npx -y weather-mcp@1.2.0",
    package: "weather-mcp@1.2.0",
    pinned_version: "1.2.0",
    trust: "ask",
    env: [
      { name: "REGION", ref: "env:SOME_HOST_VAR", set: false, per_server: false },
      { name: "WEATHER_TOKEN", ref: "secret:mcp_env_0123456789abcdef", set: true, per_server: true },
    ],
    warnings: ["REGION has no value yet."],
    catalog: { risk: "high", summary: "Runs commands, talks to the network (api.example.com).", api_hosts: ["api.example.com"], env_names: ["WEATHER_TOKEN"], review_status: "new", license: "MIT" },
  },
} as unknown as McpServer;

function backend(extra: Record<string, unknown> = {}) {
  return stubBackend({
    "GET /api/permissions/folders": { folders: [] },
    "GET /api/mcp/servers": { servers: [SERVER] },
    ...extra,
  });
}

describe("MCP server environment values (15.9-c)", () => {
  it("shows which variables have a value without ever showing the value", async () => {
    backend();
    renderWithApp(<AccessSection />);
    fireEvent.click(await screen.findByRole("button", { name: "Configure" })); // env ada di dialog rincian
    expect(await screen.findByText("WEATHER_TOKEN")).toBeTruthy();
    expect(screen.getByText("Has a value")).toBeTruthy();
    expect(screen.getByText("No value yet")).toBeTruthy();
    expect(screen.getByText("Stored for this server only")).toBeTruthy();
    expect(screen.getByText(/Risk: high\. Runs commands/)).toBeTruthy();
    expect((screen.getByLabelText(/^Value/) as HTMLInputElement).type).toBe("password");
  });

  it("saves a value for one variable, then clears the fields", async () => {
    const calls = backend({ "PUT /api/mcp/servers/weather/env/SERVICE_TOKEN": { env: [], reconnected: false } });
    renderWithApp(<AccessSection />);
    fireEvent.click(await screen.findByRole("button", { name: "Configure" })); // env ada di dialog rincian
    await screen.findByText("WEATHER_TOKEN");
    const save = screen.getByRole("button", { name: "Save value" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true); // butuh nama variabel dan nilai
    fireEvent.change(screen.getByLabelText("Variable"), { target: { value: "SERVICE_TOKEN" } });
    fireEvent.change(screen.getByLabelText(/^Value/), { target: { value: "s3cret-value-123" } });
    fireEvent.click(save);
    await waitFor(() => expect(calls.some((call) => call.key === "PUT /api/mcp/servers/weather/env/SERVICE_TOKEN")).toBe(true));
    expect(calls.find((call) => call.key === "PUT /api/mcp/servers/weather/env/SERVICE_TOKEN")?.body).toEqual({ value: "s3cret-value-123" });
    await waitFor(() => expect((screen.getByLabelText(/^Value/) as HTMLInputElement).value).toBe(""));
    expect((screen.getByLabelText("Variable") as HTMLInputElement).value).toBe("");
  });

  it("rejects a variable name that is not valid before calling the API", async () => {
    backend();
    renderWithApp(<AccessSection />);
    fireEvent.click(await screen.findByRole("button", { name: "Configure" })); // env ada di dialog rincian
    await screen.findByText("WEATHER_TOKEN");
    fireEvent.change(screen.getByLabelText("Variable"), { target: { value: "1 bad" } });
    fireEvent.change(screen.getByLabelText(/^Value/), { target: { value: "x" } });
    expect((screen.getByRole("button", { name: "Save value" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("removes only a value stored for this server, after confirming", async () => {
    const calls = backend({ "DELETE /api/mcp/servers/weather/env/WEATHER_TOKEN": { removed: true } });
    renderWithApp(<AccessSection />);
    fireEvent.click(await screen.findByRole("button", { name: "Configure" })); // env ada di dialog rincian
    await screen.findByText("WEATHER_TOKEN");
    const removeButtons = screen.getAllByRole("button", { name: "Remove" });
    expect(removeButtons).toHaveLength(1); // REGION menunjuk env host: tidak ada tombol Remove
    fireEvent.click(removeButtons[0]);
    await waitFor(() => expect(calls.some((call) => call.key === "DELETE /api/mcp/servers/weather/env/WEATHER_TOKEN")).toBe(true));
    expect(confirmAction).toHaveBeenCalledOnce();
  });
});

describe("approval card text", () => {
  it("lists the command, package, environment state, risk and warnings", () => {
    const text = mcpApprovalText(SERVER);
    expect(text).toContain('"weather" will run this on your computer:');
    expect(text).toContain("npx -y weather-mcp@1.2.0");
    expect(text).toContain("Package: weather-mcp@1.2.0");
    expect(text).toContain("WEATHER_TOKEN: has a value");
    expect(text).toContain("REGION: no value yet");
    expect(text).toContain("Risk: high. Runs commands, talks to the network (api.example.com).");
    expect(text).toContain("REGION has no value yet.");
  });

  it("falls back to the command line for a server without a manifest", () => {
    const text = mcpApprovalText({ ...SERVER, manifest: undefined } as McpServer);
    expect(text).toContain("npx -y weather-mcp@1.2.0");
    expect(text).not.toContain("Risk:");
  });
});
