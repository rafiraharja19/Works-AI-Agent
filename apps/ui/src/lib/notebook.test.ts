import { describe, expect, it } from "vitest";
import { MAX_CELLS, MAX_NOTEBOOK_BYTES, parseNotebook } from "@/lib/notebook";

const nb = (cells: unknown[], extra: object = {}) => JSON.stringify({ nbformat: 4, metadata: { language_info: { name: "python" } }, cells, ...extra });
const PNG = "iVBORw0KGgo=";

describe("parseNotebook", () => {
  it("renders markdown and code cells with stream, error and image outputs", () => {
    const r = parseNotebook(nb([
      { cell_type: "markdown", source: ["# Hi\n", "there"] },
      { cell_type: "code", execution_count: 2, source: "print(1)", outputs: [
        { output_type: "stream", name: "stdout", text: ["1\n"] },
        { output_type: "error", ename: "ZeroDivisionError", evalue: "x", traceback: ["\u001b[31mboom\u001b[0m"] },
        { output_type: "display_data", data: { "image/png": PNG + "\n", "text/plain": "<Figure>" } },
      ] },
    ]));
    if (!r.ok) throw new Error("expected ok");
    const [md, code] = r.notebook.cells;
    expect(md.source).toBe("# Hi\nthere");
    expect(code.count).toBe(2);
    expect(code.outputs[0]).toMatchObject({ kind: "text", text: "1\n" });
    expect(JSON.stringify(code.outputs[1])).toContain("boom");
    expect(JSON.stringify(code.outputs[1])).not.toContain("\u001b");
    expect(code.outputs.some((o) => o.kind === "image" && o.mime === "image/png" && o.data === PNG)).toBe(true);
  });
  it("never exposes html, javascript, svg or widget payloads", () => {
    const evil = '<script>alert(1)</script><img src=x onerror=alert(1)>';
    const r = parseNotebook(nb([{ cell_type: "code", source: "x", outputs: [
      { output_type: "execute_result", data: { "text/html": evil, "text/plain": "plain" } },
      { output_type: "display_data", data: { "application/javascript": evil } },
      { output_type: "display_data", data: { "image/svg+xml": "<svg onload=alert(1)/>" } },
      { output_type: "display_data", data: { "application/vnd.jupyter.widget-view+json": { model_id: "x" } } },
    ] }]));
    if (!r.ok) throw new Error("expected ok");
    const dump = JSON.stringify(r.notebook);
    expect(dump).not.toContain("alert(1)");
    expect(dump).not.toContain("<script");
    expect(r.notebook.cells[0].outputs.filter((o) => o.kind === "hidden").length).toBe(4);
    expect(dump).toContain("plain");
  });
  it("rejects non-base64 image data", () => {
    const r = parseNotebook(nb([{ cell_type: "code", source: "", outputs: [{ output_type: "display_data", data: { "image/png": '"><script>x</script>' } }] }]));
    if (!r.ok) throw new Error("expected ok");
    expect(r.notebook.cells[0].outputs.some((o) => o.kind === "image")).toBe(false);
  });
  it("caps cells, size and rejects invalid json / old formats", () => {
    const many = Array.from({ length: MAX_CELLS + 5 }, () => ({ cell_type: "markdown", source: "a" }));
    const r = parseNotebook(nb(many));
    if (!r.ok) throw new Error("expected ok");
    expect(r.notebook.cells).toHaveLength(MAX_CELLS);
    expect(r.notebook.totalCells).toBe(MAX_CELLS + 5);
    expect(parseNotebook("x".repeat(MAX_NOTEBOOK_BYTES + 1))).toEqual({ ok: false, error: "too_large" });
    expect(parseNotebook("{nope")).toEqual({ ok: false, error: "invalid" });
    expect(parseNotebook(JSON.stringify({ nbformat: 3, worksheets: [] }))).toEqual({ ok: false, error: "unsupported" });
  });
});
