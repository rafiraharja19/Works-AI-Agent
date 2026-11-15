// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatSection } from "@/components/settings/chat-section";
import { renderWithApp, stubBackend } from "@/test/render";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

afterEach(cleanup);

function setup(initial: "collapsed" | "expanded") {
  let view = initial;
  const calls = stubBackend({
    "GET /api/ui-settings": () => ({ tool_activity_view: view }),
    "PUT /api/ui-settings": (init?: RequestInit) => ((view = JSON.parse(String(init?.body)).tool_activity_view), { tool_activity_view: view }),
  });
  renderWithApp(<ChatSection />);
  return calls;
}

describe("ChatSection (L3.4)", () => {
  it("menampilkan nilai tersimpan dan pratinjau tertutup", async () => {
    setup("collapsed");
    const collapsed = await screen.findByRole("radio", { name: "Collapsed" });
    expect(collapsed.getAttribute("aria-checked")).toBe("true");
    expect(screen.queryByText("git status")).toBeNull();
    expect(screen.getByText(/only the summary line shows/)).toBeTruthy();
  });

  it("mengubah ke Expanded menyimpan otomatis dan membuka pratinjau", async () => {
    const calls = setup("collapsed");
    fireEvent.click(await screen.findByRole("radio", { name: "Expanded" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/ui-settings")?.body).toEqual({ tool_activity_view: "expanded" }));
    await screen.findByText("git status");
    expect(screen.getByRole("radio", { name: "Expanded" }).getAttribute("aria-checked")).toBe("true");
  });
});
