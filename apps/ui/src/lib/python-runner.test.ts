import { describe, expect, it } from "vitest";
import { PYODIDE_PACKAGE_CDN, pyodideIndexUrl } from "./python-runner";

describe("pyodideIndexUrl", () => {
  it("aplikasi desktop memakai inti lokal relatif terhadap halaman, mengabaikan hash", () => {
    expect(pyodideIndexUrl("app://works/index.html#/chat", true)).toBe("app://works/pyodide/");
    expect(pyodideIndexUrl("http://127.0.0.1:5173/#/chat", true)).toBe("http://127.0.0.1:5173/pyodide/");
  });

  it("browser biasa memakai CDN resmi", () => {
    expect(pyodideIndexUrl("http://127.0.0.1:5173/", false)).toBe(PYODIDE_PACKAGE_CDN);
    expect(PYODIDE_PACKAGE_CDN).toMatch(/^https:\/\/cdn\.jsdelivr\.net\/pyodide\/v\d+\.\d+\.\d+\/full\/$/);
  });
});
