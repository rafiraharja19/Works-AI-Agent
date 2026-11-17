/**
 * Deskripsi tool untuk ToolList (L2.2). Teks Inggris, satu kalimat, sentence case.
 * Sumber nama + teks: `services/agent/tool_registry.BUILTIN_DESCRIPTIONS` (tool bawaan yang bisa dipilih subagen).
 * Tool bawaan lain (terkunci/tak ditawarkan) sengaja belum diberi teks: lihat laporan L2.2.
 */
export const TOOL_DESCRIPTIONS: Readonly<Record<string, string>> = {
  web_search: "Search the web and images.",
  calculate: "Exact arithmetic.",
  read_file: "Read a text file in an allowed folder.",
  list_dir: "List an allowed folder.",
  search_files: "Search files by name or content in allowed folders.",
  memory_search: "Search long-term memory.",
  session_search: "Search past conversations.",
  memory_save: "Save a memory (audited, at most 5 per task).",
  use_skill: "Load an approved skill's instructions.",
  write_file: "Write a file (always asks you first).",
  edit: "Replace text in a file (always asks you first).",
  apply_patch: "Apply several text replacements across files (always asks you first).",
  run_shell: "Run a shell command (always asks you first).",
};

/** Tool bawaan yang mengubah sesuatu (subgrup "Write tools"); selebihnya "Read-only tools". Sama dengan `tier != read` di `subagents.STATIC_TOOLS`. */
export const WRITE_TOOLS: ReadonlySet<string> = new Set(["memory_save", "write_file", "edit", "apply_patch", "run_shell"]);

/** Deskripsi tool: teks bawaan, "MCP tool from {server}" (atau "MCP tool") untuk tool MCP, kosong bila tak dikenal. */
export function describeTool(name: string, source?: { kind: "builtin" | "mcp"; server?: string }): string {
  const known = TOOL_DESCRIPTIONS[name];
  if (known) return known;
  if (source?.kind !== "mcp") return "";
  const server = source.server?.trim();
  return server && server !== "?" ? `MCP tool from ${server}` : "MCP tool";
}

/** Nama ramah tool untuk pane Usage dan tooltip `.usage` (14c-3). Tool tak dikenal: nama dengan garis bawah jadi spasi, sentence case. */
const TOOL_LABELS: Readonly<Record<string, string>> = {
  web_search: "Search the web",
  calculate: "Calculate",
  read_file: "Read a file",
  list_dir: "List a folder",
  search_files: "Search files",
  memory_search: "Search memory",
  session_search: "Search past chats",
  memory_save: "Save a memory",
  use_skill: "Use a skill",
  write_file: "Write a file",
  edit: "Edit a file",
  apply_patch: "Apply a patch",
  run_shell: "Run a command",
};

/** Satu nama tool, atau beberapa dipisah koma (satu panggilan meminta beberapa tool). */
export function toolLabel(name: string | null | undefined, empty: string): string {
  if (!name) return empty;
  return name
    .split(",")
    .map((part) => {
      const key = part.trim();
      if (TOOL_LABELS[key]) return TOOL_LABELS[key];
      const spaced = key.replace(/_+/g, " ").trim();
      return spaced.charAt(0).toUpperCase() + spaced.slice(1);
    })
    .join(", ");
}
