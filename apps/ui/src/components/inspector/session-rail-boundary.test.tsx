// @vitest-environment jsdom
import { Component, type ReactNode } from "react";
import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConnectorsCard } from "@/components/inspector/connectors-card";
import { InspectorCard, SessionRail } from "@/components/inspector/session-rail";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(cleanup);

/** Meniru `errorComponent` root: bila ada galat yang tidak tertangkap, seluruh halaman diganti satu layar galat. */
class RootBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <p>Root error page</p> : this.props.children;
  }
}

/** Server MCP yang membalas 200 dengan bentuk tak terduga: `servers` bukan daftar, jadi `.filter` di kartu Connectors melempar saat render. */
function page() {
  stubBackend({ "GET /api/mcp/servers": { servers: { not: "a list" } } });
  return renderWithApp(
    <RootBoundary>
      <p>thread stays</p>
      <SessionRail open resetKey="c1">
        <InspectorCard title="Sibling card">ok</InspectorCard>
        <ConnectorsCard />
      </SessionRail>
    </RootBoundary>,
    "/chat",
  );
}

describe("N14b-27: galat satu kartu Session rail", () => {
  it("hanya kartu yang gagal diganti catatan; thread dan kartu lain hidup", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    page();
    expect(await screen.findByText("thread stays")).toBeTruthy();
    expect(screen.getByText("Sibling card")).toBeTruthy();
    expect((await screen.findByRole("alert")).textContent).toBe("This part could not be shown.");
    expect(screen.queryByText("Root error page")).toBeNull();
    expect(spy.mock.calls.some((c) => c[0] === "FeatureBoundary" && c[1] === "rail-card")).toBe(true);
    spy.mockRestore();
  });
});
