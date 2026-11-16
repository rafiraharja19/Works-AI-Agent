// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccessSection } from "@/components/settings/access-section";
import { mcpApprovalText, mcpCommandLine, mcpRiskText, type McpServer } from "@/lib/settings-api";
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

const openDialog = async () => {
  fireEvent.click(await screen.findByRole("button", { name: "Configure" })); // rincian server di tempat
  fireEvent.click(await screen.findByRole("button", { name: "Configure variables" }));
  return await screen.findByRole("dialog");
};

describe("MCP Configure dialog (L3.9)", () => {
  it("shows one labelled row per declared variable with Set/Missing, never the value", async () => {
    backend();
    renderWithApp(<AccessSection />);
    const dialog = within(await openDialog());
    expect(dialog.getByText("WEATHER_TOKEN")).toBeTruthy();
    expect(dialog.getByText("REGION")).toBeTruthy();
    expect(dialog.getByText("Set")).toBeTruthy();
    expect(dialog.getByText("Missing")).toBeTruthy();
    expect((dialog.getByLabelText("WEATHER_TOKEN") as HTMLInputElement).type).toBe("password");
    expect((dialog.getByLabelText("WEATHER_TOKEN") as HTMLInputElement).value).toBe("");
    expect(dialog.getByText(/Now read from env:SOME_HOST_VAR/)).toBeTruthy();
  });

  it("hides Configure variables when the server declares no env", async () => {
    stubBackend({
      "GET /api/permissions/folders": { folders: [] },
      "GET /api/mcp/servers": { servers: [{ ...SERVER, env_refs: {}, manifest: { ...SERVER.manifest!, env: [] } }] },
    });
    renderWithApp(<AccessSection />);
    fireEvent.click(await screen.findByRole("button", { name: "Configure" }));
    await screen.findByRole("region", { name: "Settings for weather" });
    expect(screen.queryByRole("button", { name: "Configure variables" })).toBeNull();
  });

  it("saves the value of a declared variable and clears the field", async () => {
    const calls = backend({ "PUT /api/mcp/servers/weather/env/REGION": { env: [], reconnected: false } });
    renderWithApp(<AccessSection />);
    const dialog = within(await openDialog());
    fireEvent.change(dialog.getByLabelText("REGION"), { target: { value: "eu-west" } });
    fireEvent.click(dialog.getAllByRole("button", { name: "Save value" })[0]);
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/mcp/servers/weather/env/REGION")?.body).toEqual({ value: "eu-west" }));
    await waitFor(() => expect((dialog.getByLabelText("REGION") as HTMLInputElement).value).toBe(""));
  });

  it("keeps Add variable… inside a collapsed Advanced and validates the name", async () => {
    const calls = backend({ "PUT /api/mcp/servers/weather/env/SERVICE_TOKEN": { env: [], reconnected: false } });
    renderWithApp(<AccessSection />);
    const dialog = within(await openDialog());
    expect(dialog.queryByLabelText("Add variable…")).toBeNull();
    fireEvent.click(dialog.getByRole("button", { name: "Advanced" }));
    const add = dialog.getByRole("button", { name: "Add variable" }) as HTMLButtonElement;
    fireEvent.change(dialog.getByLabelText("Add variable…"), { target: { value: "1 bad" } });
    fireEvent.change(dialog.getByLabelText(/^Value/), { target: { value: "x" } });
    expect(add.disabled).toBe(true);
    fireEvent.change(dialog.getByLabelText("Add variable…"), { target: { value: "SERVICE_TOKEN" } });
    expect(add.disabled).toBe(false);
    fireEvent.click(add);
    await waitFor(() => expect(calls.some((call) => call.key === "PUT /api/mcp/servers/weather/env/SERVICE_TOKEN")).toBe(true));
  });

  it("removes only a value stored for this server, after confirming", async () => {
    const calls = backend({ "DELETE /api/mcp/servers/weather/env/WEATHER_TOKEN": { removed: true } });
    renderWithApp(<AccessSection />);
    const dialog = within(await openDialog());
    const removeButtons = dialog.getAllByRole("button", { name: "Remove" });
    expect(removeButtons).toHaveLength(1); // REGION menunjuk env host dan belum diisi: tanpa Remove
    fireEvent.click(removeButtons[0]);
    await waitFor(() => expect(calls.some((call) => call.key === "DELETE /api/mcp/servers/weather/env/WEATHER_TOKEN")).toBe(true));
    expect(confirmAction).toHaveBeenCalledOnce();
  });
});

describe("approval card text", () => {
  it("lists the command, package, environment state, risk and warnings", () => {
    const text = mcpApprovalText(SERVER);
    expect(text).toContain('"weather" will run this on your computer:');
    expect(text).not.toContain("npx -y");
    expect(mcpCommandLine(SERVER)).toContain("npx -y weather-mcp@1.2.0");
    expect(text).toContain("Package: weather-mcp@1.2.0");
    expect(text).toContain("WEATHER_TOKEN: has a value");
    expect(text).toContain("REGION: no value yet");
    expect(text).toContain("Risk: high. Runs commands, talks to the network (api.example.com).");
    expect(text).toContain("REGION has no value yet.");
  });

  it("falls back to the command line for a server without a manifest", () => {
    const text = mcpApprovalText({ ...SERVER, manifest: undefined } as McpServer);
    expect(mcpCommandLine({ ...SERVER, manifest: undefined } as McpServer)).toContain("npx -y weather-mcp@1.2.0");
    expect(text).not.toContain("Risk:");
  });

  it("drops a stored command from the risk text", () => {
    expect(mcpRiskText({ risk: "medium", summary: "MCP server over stdio: runs `docker run -i ghcr.io/x@sha256:abc` on this computer; needs TOKEN." })).toBe(
      "Risk: medium. MCP server over stdio: runs a command on this computer; needs TOKEN.",
    );
  });
});
