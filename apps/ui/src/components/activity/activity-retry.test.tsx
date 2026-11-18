// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ActivityGroup } from "@/components/activity/activity-group";
import type { ToolActivityItem } from "@/lib/activity/model";
import { renderWithApp, stubBackend } from "@/test/render";

const retryToolStep = vi.hoisted(() => vi.fn());
vi.mock("@/lib/chat-store", async (original) => ({ ...(await original<typeof import("@/lib/chat-store")>()), retryToolStep }));

const failed = (over: Partial<ToolActivityItem> = {}): ToolActivityItem => ({
  id: "s1", name: "run_shell", kind: "shell", summary: "Run command npm test", target: "npm test", status: "error", error_code: "exit_nonzero", exit_code: 1, result_preview: "1 failing", retryable: true, ...over,
});

beforeEach(() => {
  stubBackend({});
  retryToolStep.mockReset();
});
afterEach(cleanup);

describe("Retry di kartu galat (14c-5, AS-41)", () => {
  it("kartu galat dengan checkpoint menampilkan tombol Retry yang memanggil langkah itu; saat berjalan Retrying… nonaktif", async () => {
    let finish: (value: string | null) => void = () => {};
    retryToolStep.mockReturnValue(new Promise<string | null>((resolve) => (finish = resolve)));
    renderWithApp(<ActivityGroup items={[failed()]} streaming={false} />);
    fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
    expect(retryToolStep).toHaveBeenCalledWith("s1");
    const busy = await screen.findByRole("button", { name: "Retrying…" });
    expect((busy as HTMLButtonElement).disabled).toBe(true);
    finish(null);
    await waitFor(() => expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy());
  });

  it("galat dari server (mis. izin perlu lagi) tampil di bawah tombol", async () => {
    retryToolStep.mockResolvedValue("This step needs your approval again. Allow it for this chat or add an approval rule, then retry.");
    renderWithApp(<ActivityGroup items={[failed()]} streaming={false} />);
    fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
    expect((await screen.findByRole("alert")).textContent).toContain("needs your approval again");
  });

  it("tanpa checkpoint (retryable tidak ada) atau langkah sukses: tidak ada tombol", async () => {
    const { container } = renderWithApp(<ActivityGroup items={[failed({ retryable: undefined }), failed({ id: "s2", status: "ok", error_code: undefined, exit_code: 0 })]} streaming={false} />);
    await screen.findAllByText(/npm test/);
    for (const row of container.querySelectorAll("button[aria-expanded]")) fireEvent.click(row);
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });

  it("langkah yang sudah dijalankan ulang menjelaskan bahwa jawaban ditulis sebelumnya", async () => {
    const { container } = renderWithApp(<ActivityGroup items={[failed({ status: "ok", error_code: undefined, exit_code: 0, retried: 1 })]} streaming={false} />);
    for (let depth = 0; depth < 3; depth += 1) {
      await waitFor(() => expect(container.querySelector("button[aria-expanded]")).toBeTruthy());
      for (const row of container.querySelectorAll("button[aria-expanded=false]")) fireEvent.click(row);
    }
    expect(await screen.findByText(/Re-ran this step\. The answer above was written before it\./)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });
});
