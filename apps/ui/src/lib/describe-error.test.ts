import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ApiError } from "./api";
import { KNOWN_ERROR_CODES, describeCode, describeError, fieldErrors } from "./describe-error";

// Setiap kode di dokumen backend (bagian 1-2 dan 4 + tabel bagian 3) harus punya teks.
const doc = readFileSync(new URL("../../../../services/agent/docs/kode-galat.md", import.meta.url), "utf8");
const documented = new Set<string>();
for (const line of doc.split("\n")) {
  const first = /^\| `([a-z][a-z_0-9]*)`/.exec(line);
  if (first?.[1]) documented.add(first[1]);
}
// Bukan kode galat: nilai `status` task_status dan baris catatan `usage.error_code`.
for (const name of ["status", "failed", "error_code"]) documented.delete(name);

describe("describeError", () => {
  it("setiap kode di kode-galat.md punya judul dan saran", () => {
    expect([...documented].filter((c) => !KNOWN_ERROR_CODES.includes(c))).toEqual([]);
    expect(documented.size).toBeGreaterThan(100);
  });

  it("kode dikenal → judul + saran", () => {
    const d = describeError(new ApiError("http", "raw", 429, "rate_limited"));
    expect(d).toEqual({ code: "rate_limited", title: "Rate limit reached", hint: "Wait a moment, then try again.", known: true });
  });

  it("kode tak dikenal jatuh ke pesan asli, lalu kode mentah", () => {
    expect(describeError(new ApiError("http", "Boom", 500, "zzz_new"))).toMatchObject({ title: "Boom", hint: null, known: false, code: "zzz_new" });
    expect(describeCode("zzz_new").title).toBe("zzz_new");
    expect(describeError(new Error("x"))).toMatchObject({ title: "x", hint: null, known: false });
    expect(describeError("aneh").title).toBe("Something went wrong");
  });

  it("offline dipetakan dari jenis galat", () => {
    expect(describeError(new ApiError("offline", "Cannot reach the Works backend.")).title).toBe("Cannot reach Works");
  });

  it("fieldErrors membaca kolom 422", () => {
    expect(fieldErrors(new ApiError("http", "m", 422, "validation_error", { name: "Field required" }))).toEqual({ name: "Field required" });
    expect(fieldErrors(new Error("x"))).toEqual({});
  });
});
