// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const apiJson = vi.hoisted(() => vi.fn());
const apiFetch = vi.hoisted(() => vi.fn());

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, apiJson, apiFetch, isRemoteBrowser: () => false };
});

import { ApiError } from "@/lib/api";
import { notify } from "@/lib/notify";
import { availableSources } from "../sources";
import { driveSink } from "../sinks/drive";
import { availableSinks, saveFile } from "../save-file";
import { FileSourceError } from "../types";
import { toFileError, uploadFile } from "./drive-api";
import { openPicker, PICKER_POLL_MS } from "./picker";
import { driveSource } from "../sources/drive";
import { resetGoogleStatusForTests, setGoogleStatus } from "./status";
import type { GoogleSettingsStatus } from "@/components/settings/google-section";

const status = (drive: Partial<GoogleSettingsStatus["drive"]>): GoogleSettingsStatus =>
  ({ drive: { configured: true, connected: false, save_folder: null, ...drive } }) as unknown as GoogleSettingsStatus;

beforeEach(() => {
  vi.useFakeTimers();
  apiJson.mockReset();
  apiFetch.mockReset();
  vi.spyOn(window, "open").mockReturnValue(null);
  localStorage.clear();
  resetGoogleStatusForTests();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("registrasi (25d.5)", () => {
  it("Drive hanya terdaftar bila Google/Drive dikonfigurasi", () => {
    expect(availableSources().map((s) => s.id)).not.toContain("drive");
    expect(availableSinks().map((s) => s.id)).toEqual(["local"]);
    setGoogleStatus(status({ configured: true }));
    expect(availableSources().map((s) => s.id)).toContain("drive");
    expect(availableSinks().map((s) => s.id)).toContain("drive");
    setGoogleStatus(status({ configured: false }));
    expect(availableSources().map((s) => s.id)).not.toContain("drive");
  });
});

describe("openPicker", () => {
  it("membuka URL loopback di luar jendela, polling, lalu mengembalikan metadata tanpa token", async () => {
    const notice = vi.spyOn(notify, "action");
    apiJson
      .mockResolvedValueOnce({ session_id: "s1", url: "http://127.0.0.1:50000/picker?n=abc", expires_in: 300 })
      .mockResolvedValueOnce({ status: "opened", files: [], error: null })
      .mockResolvedValueOnce({ status: "picked", files: [{ id: "f1", name: "a.pdf", mime_type: "application/pdf", size: 5 }], error: null })
      .mockResolvedValue({ ok: true });
    const promise = openPicker({ mode: "files", accept: "application/pdf", multiple: false });
    await vi.advanceTimersByTimeAsync(PICKER_POLL_MS * 3);
    await expect(promise).resolves.toEqual([{ id: "f1", name: "a.pdf", mimeType: "application/pdf", sizeBytes: 5 }]);
    expect(window.open).toHaveBeenCalledWith("http://127.0.0.1:50000/picker?n=abc", "_blank", "noopener,noreferrer");
    expect(notice).toHaveBeenCalledWith("Google Drive Picker opened in your browser. Select files there, then return to Works.");
    expect(apiJson.mock.calls[0][1].json).toEqual({ mode: "files", accept: "application/pdf", multiple: false, max_files: null });
    expect(JSON.stringify(apiJson.mock.calls)).not.toMatch(/token/i);
  });

  it("dibatalkan atau kedaluwarsa menghasilkan daftar kosong, bukan galat", async () => {
    const notice = vi.spyOn(notify, "action");
    apiJson
      .mockResolvedValueOnce({ session_id: "s2", url: "http://127.0.0.1:50000/picker?n=x", expires_in: 300 })
      .mockResolvedValueOnce({ status: "cancelled", files: [], error: null })
      .mockResolvedValue({ ok: true });
    const promise = openPicker({ mode: "folder" });
    await vi.advanceTimersByTimeAsync(PICKER_POLL_MS);
    await expect(promise).resolves.toEqual([]);
    expect(notice).toHaveBeenCalledWith("Google Drive Picker opened in your browser. Choose a folder there, then return to Works.");
  });

  it("status error menjadi FileSourceError", async () => {
    apiJson
      .mockResolvedValueOnce({ session_id: "s3", url: "http://127.0.0.1:50000/picker?n=x", expires_in: 300 })
      .mockResolvedValueOnce({ status: "error", files: [], error: { code: "picker_error", message: "boom" } })
      .mockResolvedValue({ ok: true });
    const promise = openPicker({ mode: "files" });
    const assertion = expect(promise).rejects.toMatchObject({ code: "unavailable" });
    await vi.advanceTimersByTimeAsync(PICKER_POLL_MS);
    await assertion;
  });

  it("Drive belum tersambung (409) dipetakan ke auth", async () => {
    apiJson.mockRejectedValueOnce(new ApiError("http", "x", 409, "not_connected"));
    await expect(openPicker({ mode: "files" })).rejects.toMatchObject({ code: "auth" });
  });
});


/** apiJson berdasarkan path: urutan panggilan (DELETE sesi berjalan di `finally`) tidak boleh menentukan hasil. */
function routeApi(picked: object[], meta: Record<string, object>) {
  apiJson.mockImplementation(async (path: string, init?: { method?: string }) => {
    if (path === "/api/google/drive/picker") return { session_id: "s", url: "http://127.0.0.1:1/picker?n=x", expires_in: 300 };
    if (path === "/api/google/drive/picker/s") return init?.method === "DELETE" ? { ok: true } : { status: "picked", files: picked, error: null };
    const id = decodeURIComponent(path.split("/").pop() ?? "");
    return meta[id];
  });
}

describe("sumber Drive", () => {
  it("mengunduh lewat proxy; berkas native diekspor dan diberi ekstensi", async () => {
    routeApi([{ id: "doc1", name: "Notes", mimeType: "application/vnd.google-apps.document" }], { doc1: { id: "doc1", name: "Notes", mime_type: "application/vnd.google-apps.document", size: null, native: true, export: { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ext: "docx" } } });
    apiFetch.mockResolvedValueOnce({ blob: async () => new Blob(["x"]) });
    const promise = driveSource.pick({});
    await vi.advanceTimersByTimeAsync(PICKER_POLL_MS);
    const files = await promise;
    expect(files.map((f) => f.name)).toEqual(["Notes.docx"]);
    expect(apiFetch).toHaveBeenCalledWith("/api/google/drive/files/doc1/content");
  });

  it("melewati berkas terlalu besar tanpa mengunduh", async () => {
    routeApi([{ id: "big", name: "big.bin", mimeType: "application/octet-stream" }], { big: { id: "big", name: "big.bin", mime_type: "application/octet-stream", size: 900 * 1024 * 1024, native: false, export: null } });
    const onSkipped = vi.fn();
    const promise = driveSource.pick({ onSkipped });
    await vi.advanceTimersByTimeAsync(PICKER_POLL_MS);
    await expect(promise).resolves.toEqual([]);
    expect(onSkipped).toHaveBeenCalledWith("big.bin", expect.any(FileSourceError));
    expect(apiFetch).not.toHaveBeenCalled();
  });
});

describe("sink Drive", () => {
  it("mengunggah ke folder tujuan dari Settings dan tidak memakai localStorage", async () => {
    setGoogleStatus(status({ save_folder: { id: "fold1", name: "Works" } }));
    apiJson.mockResolvedValueOnce({ id: "n1", name: "r.txt", web_view_link: "https://drive.google.com/x" });
    const result = await saveFile(new Blob(["hi"], { type: "text/plain" }), "r:t.txt", "drive");
    expect(result).toEqual({ ok: true, url: "https://drive.google.com/x", folderName: "Works" });
    const [path, init] = apiJson.mock.calls[0];
    expect(path).toBe("/api/google/drive/files?name=r_t.txt&folder_id=fold1");
    expect(init.method).toBe("POST");
    expect(localStorage.length).toBe(0);
  });

  it("tanpa folder tujuan mengunggah ke My Drive; galat dipetakan ke kode berkas", async () => {
    setGoogleStatus(status({}));
    apiJson.mockRejectedValueOnce(new ApiError("http", "x", 403, "drive_denied"));
    const result = await driveSink.save(new Blob(["a"]), "a.txt");
    expect(result).toEqual({ ok: false, code: "denied" });
    expect(String(apiJson.mock.calls[0][0])).toBe("/api/google/drive/files?name=a.txt");
  });
});

describe("toFileError / uploadFile", () => {
  it("memetakan kode proxy", () => {
    const err = (code: string, status = 400) => toFileError(new ApiError("http", "x", status, code)).code;
    expect(err("drive_not_connected", 409)).toBe("auth");
    expect(err("drive_too_large", 413)).toBe("too_large");
    expect(err("drive_network", 502)).toBe("network");
    expect(err("other")).toBe("unavailable");
  });

  it("uploadFile mengirim body mentah dengan Content-Type berkas", async () => {
    apiJson.mockResolvedValueOnce({ id: "i", name: "n", web_view_link: null });
    await uploadFile(new Blob(["a"], { type: "image/png" }), "n.png");
    expect(apiJson.mock.calls[0][1].headers).toEqual({ "Content-Type": "image/png" });
  });
});
