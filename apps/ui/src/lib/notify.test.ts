import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: mocks.toast }));

import { ApiError } from "@/lib/api";
import { TOAST_DURATION, errorCode, notify } from "@/lib/notify";

beforeEach(() => {
  mocks.toast.mockClear();
  mocks.toast.error.mockClear();
});

describe("notify (14b.10e-2)", () => {
  it("tidak menyediakan toast sukses/info/loading umum; hanya action (hasil simpan ke Drive, 25d.6)", () => {
    expect(Object.keys(notify).sort()).toEqual(["action", "error", "undo"]);
  });

  it("galat API menampilkan kode: code backend, lalu status HTTP, lalu jenis", () => {
    expect(errorCode(new ApiError("http", "x", 409, "ARCHIVE_CONFLICT"))).toBe("ARCHIVE_CONFLICT");
    expect(errorCode(new ApiError("http", "x", 500))).toBe("HTTP 500");
    expect(errorCode(new ApiError("offline", "x"))).toBe("offline");
    expect(errorCode(new Error("biasa"))).toBeNull();
    notify.error("Gagal menyimpan", { cause: new ApiError("http", "x", 409, "E_QUOTA") });
    expect(mocks.toast.error).toHaveBeenCalledWith("Gagal menyimpan (E_QUOTA)", undefined);
  });

  it("galat tanpa kode tampil apa adanya, dan kode eksplisit dipakai", () => {
    notify.error("Salin gagal");
    expect(mocks.toast.error).toHaveBeenLastCalledWith("Salin gagal", undefined);
    notify.error("Gagal", { code: "E_X", id: "k" });
    expect(mocks.toast.error).toHaveBeenLastCalledWith("Gagal (E_X)", { id: "k" });
  });

  it("Undo tetap tampil sebagai toast dengan tombol aksi", () => {
    const onClick = vi.fn();
    notify.undo("Tab ditutup", { label: "Undo", onClick, duration: 5000 });
    expect(mocks.toast).toHaveBeenCalledWith("Tab ditutup", { duration: 5000, action: { label: "Undo", onClick } });
  });

  it("Undo tanpa durasi eksplisit memakai 5 dtk; galat memakai bawaan Toaster 4 dtk", () => {
    notify.undo("Dihapus", { label: "Undo", onClick: vi.fn() });
    expect(mocks.toast).toHaveBeenLastCalledWith("Dihapus", expect.objectContaining({ duration: TOAST_DURATION.undo }));
    expect(TOAST_DURATION).toEqual({ error: 4000, undo: 5000 });
  });

  it("galat dengan retry menampilkan tautan Retry yang memanggil ulang", () => {
    const retry = vi.fn();
    notify.error("Gagal memuat", { code: "E_X", retry });
    const [msg, opts] = mocks.toast.error.mock.calls.at(-1)!;
    expect(msg).toBe("Gagal memuat (E_X)");
    expect(opts.action.label).toBe("Retry");
    opts.action.onClick();
    expect(retry).toHaveBeenCalledOnce();
  });
});
