import type { ApprovalRule } from "@/lib/settings-api";

export type RuleMatch = "starts" | "contains" | "exact";
export const MATCH_LABEL: Record<RuleMatch, string> = { starts: "starts with", contains: "contains", exact: "is exactly" };

/** Ekor aturan Allow shell: setelah awalan hanya argumen biasa, tanpa penyambung atau pengalihan (; & | < > backtick $ ( ) { } dan baris baru). */
const SHELL_TAIL = "(?:[ \\t][^;&|<>`$(){}\\n\\r]*)?$";
const FILE_GUARD = "(?!.*\\.\\.)"; // tolak `..` agar awalan folder tidak bisa keluar dari folder itu
const FILE_TAIL = "(?:[\\\\/].*)?$";

export const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const unescapeRegex = (text: string) => text.replace(/\\([.*+?^${}()|[\]\\])/g, "$1");

/** Pilihan pencocokan yang aman per aksi dan alat: Allow tidak boleh "contains" untuk shell dan berkas (mudah disusupi). */
export function matchesAllowed(action: ApprovalRule["action"], tool: ApprovalRule["tool"]): RuleMatch[] {
  return action === "allow" && tool !== "mcp_call" ? ["starts", "exact"] : ["starts", "contains", "exact"];
}

/**
 * Teks pembuat aturan menjadi regex backend (`re.search`, tanpa beda huruf). Deny dibuat selebar mungkin; Allow dibuat sesempit mungkin:
 * shell `starts` tidak menerima penyambung perintah, berkas `starts` berhenti di batas folder dan menolak `..`.
 */
export function buildPattern(action: ApprovalRule["action"], tool: ApprovalRule["tool"], match: RuleMatch, text: string): string {
  const body = escapeRegex(text.trim());
  if (match === "exact") return `^${body}$`;
  if (match === "contains") return body;
  if (action === "deny" || tool === "mcp_call") return `^${body}`;
  return tool === "run_shell" ? `^${body}${SHELL_TAIL}` : `^${FILE_GUARD}${body}${FILE_TAIL}`;
}

/** Kebalikan `buildPattern`: aturan buatan pembuat menjadi kalimat; regex tulisan tangan menghasilkan null. */
export function describePattern(action: ApprovalRule["action"], tool: ApprovalRule["tool"], pattern: string): { match: RuleMatch; text: string } | null {
  for (const match of ["starts", "exact", "contains"] as const) {
    const [prefix, suffix] = buildPattern(action, tool, match, "\u0000").split("\u0000");
    if (!pattern.startsWith(prefix) || !pattern.endsWith(suffix) || pattern.length <= prefix.length + suffix.length) continue;
    const text = unescapeRegex(pattern.slice(prefix.length, pattern.length - suffix.length));
    if (buildPattern(action, tool, match, text) === pattern) return { match, text };
  }
  return null;
}

export const SUBJECT: Record<ApprovalRule["tool"], string> = { run_shell: "Command", file: "Path", mcp_call: "Server:tool" };
