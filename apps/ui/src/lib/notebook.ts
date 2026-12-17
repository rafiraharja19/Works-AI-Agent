/**
 * Parser notebook Jupyter (.ipynb, nbformat 4) untuk viewer baca-saja (34.10b). Tidak ada kernel. Keluaran ditampilkan sebagai TEKS atau
 * gambar `image/png`/`image/jpeg` base64 saja. `text/html`, `application/javascript`, SVG, dan widget TIDAK pernah dirender: diganti catatan.
 */
export const MAX_NOTEBOOK_BYTES = 5 * 1024 * 1024;
export const MAX_CELLS = 200;
const MAX_OUTPUT_CHARS = 20_000;
const MAX_IMAGE_CHARS = 2_000_000;
// eslint-disable-next-line no-control-regex -- ESC memang target pembersihan
const ANSI = /\u001b\[[0-9;?]*[A-Za-z]/g;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

export type NotebookOutput =
  | { kind: "text"; text: string; stderr?: boolean }
  | { kind: "error"; text: string }
  | { kind: "image"; mime: "image/png" | "image/jpeg"; data: string }
  | { kind: "hidden"; reason: string };

export type NotebookCell = {
  type: "markdown" | "code" | "raw";
  source: string;
  count: number | null;
  outputs: NotebookOutput[];
};

export type Notebook = { language: string; cells: NotebookCell[]; totalCells: number };
export type NotebookResult = { ok: true; notebook: Notebook } | { ok: false; error: "too_large" | "invalid" | "unsupported" };

const asText = (value: unknown): string => (Array.isArray(value) ? value.map(String).join("") : typeof value === "string" ? value : "");
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const clean = (text: string) => text.replace(ANSI, "").slice(0, MAX_OUTPUT_CHARS);

function bundleOutput(data: Record<string, unknown>): NotebookOutput[] {
  const result: NotebookOutput[] = [];
  const hiddenKinds = ["text/html", "application/javascript", "image/svg+xml", "application/vnd.jupyter.widget-view+json", "text/latex"].filter((key) => key in data);
  for (const mime of ["image/png", "image/jpeg"] as const) {
    if (!(mime in data)) continue;
    const base64 = asText(data[mime]).replace(/\s+/g, "");
    if (BASE64.test(base64) && base64.length <= MAX_IMAGE_CHARS) {
      result.push({ kind: "image", mime, data: base64 });
      return result;
    }
    result.push({ kind: "hidden", reason: "Image output not shown (invalid or too large)." });
    return result;
  }
  if (hiddenKinds.length > 0) {
    const widget = hiddenKinds.some((k) => k.includes("widget") || k === "application/javascript");
    result.push({ kind: "hidden", reason: widget ? "Widget / JavaScript output not shown." : "HTML output not shown for safety." });
  }
  if ("text/plain" in data) result.push({ kind: "text", text: clean(asText(data["text/plain"])) });
  else if (result.length === 0) result.push({ kind: "hidden", reason: "Output type not shown." });
  return result;
}

function parseOutput(raw: unknown): NotebookOutput[] {
  if (!isRecord(raw)) return [];
  switch (raw.output_type) {
    case "stream":
      return [{ kind: "text", text: clean(asText(raw.text)), stderr: raw.name === "stderr" }];
    case "error": {
      const trace = Array.isArray(raw.traceback) ? raw.traceback.map(String).join("\n") : "";
      return [{ kind: "error", text: clean(trace || `${String(raw.ename ?? "Error")}: ${String(raw.evalue ?? "")}`) }];
    }
    case "execute_result":
    case "display_data":
      return isRecord(raw.data) ? bundleOutput(raw.data) : [];
    default:
      return [{ kind: "hidden", reason: "Output type not shown." }];
  }
}

export function parseNotebook(text: string): NotebookResult {
  if (text.length > MAX_NOTEBOOK_BYTES) return { ok: false, error: "too_large" };
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, error: "invalid" };
  }
  if (!isRecord(json) || !Array.isArray(json.cells)) return { ok: false, error: isRecord(json) && "worksheets" in json ? "unsupported" : "invalid" };
  const meta = isRecord(json.metadata) ? json.metadata : {};
  const info = isRecord(meta.language_info) ? meta.language_info : {};
  const spec = isRecord(meta.kernelspec) ? meta.kernelspec : {};
  const language = String(info.name ?? spec.language ?? "python");
  const cells: NotebookCell[] = [];
  for (const raw of json.cells.slice(0, MAX_CELLS)) {
    if (!isRecord(raw)) continue;
    const type = raw.cell_type === "markdown" || raw.cell_type === "code" ? raw.cell_type : "raw";
    cells.push({
      type,
      source: asText(raw.source),
      count: typeof raw.execution_count === "number" ? raw.execution_count : null,
      outputs: type === "code" && Array.isArray(raw.outputs) ? raw.outputs.flatMap(parseOutput) : [],
    });
  }
  return { ok: true, notebook: { language, cells, totalCells: json.cells.length } };
}
