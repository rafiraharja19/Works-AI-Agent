import { describe, expect, it } from "vitest";
import { ApiError } from "./api";
import { describeError } from "../components/settings/kit";
import { parseEnvRefs } from "./settings-api";

describe("parseEnvRefs", () => {
  it("menerima referensi secret: dan env:, mengabaikan baris kosong", () => {
    expect(parseEnvRefs("TOKEN=secret:demo_token\n\nHOME_KEY = env:GEMINI_API_KEY\n")).toEqual({
      value: { TOKEN: "secret:demo_token", HOME_KEY: "env:GEMINI_API_KEY" },
      error: null,
    });
  });

  it("menolak nilai mentah supaya rahasia tidak ikut tersimpan di konfigurasi", () => {
    expect(parseEnvRefs("TOKEN=sk-live-123").error).toMatch(/NAME=secret/);
    expect(parseEnvRefs("tanpa-sama-dengan").error).not.toBeNull();
    expect(parseEnvRefs("=secret:x").error).not.toBeNull();
  });
});

describe("describeError", () => {
  it("memetakan galat API ke pesan yang aman dan jelas", () => {
    expect(describeError(new ApiError("offline", "x"))).toMatch(/Cannot reach/);
    expect(describeError(new ApiError("unauthorized", "x", 401))).toMatch(/token was rejected/);
    expect(describeError(new ApiError("http", "Folder tidak valid", 400))).toBe("Folder tidak valid");
    expect(describeError(new Error("boom"))).toBe("boom");
    expect(describeError("aneh")).toBe("Something went wrong.");
  });
});
