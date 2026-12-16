/**
 * Run code block (34.11): peta bahasa pagar kode -> id bahasa tetap yang dikenal proses utama.
 * Renderer hanya mengirim id tetap ini; interpreter, nama berkas, argv, dan cwd dipetakan di proses utama.
 */
import type { RunLanguage } from "@/lib/api";

const ALIASES: Record<string, RunLanguage> = {
  python: "python",
  py: "python",
  python3: "python",
  javascript: "javascript",
  js: "javascript",
  node: "javascript",
  mjs: "javascript",
  powershell: "powershell",
  pwsh: "powershell",
  ps1: "powershell",
  bash: "bash",
  sh: "bash",
  shell: "bash",
  zsh: "bash",
  cmd: "cmd",
  bat: "cmd",
  batch: "cmd",
};

export const RUN_LANGUAGE_LABELS: Record<RunLanguage, string> = {
  python: "Python",
  javascript: "JavaScript",
  powershell: "PowerShell",
  bash: "Bash",
  cmd: "Command prompt",
};

export function runLanguageFor(fence: string | undefined | null): RunLanguage | null {
  return ALIASES[(fence ?? "").trim().toLowerCase()] ?? null;
}

/** Tombol Run hanya muncul di aplikasi desktop (jembatan `terminal.runPrepare` ada) untuk bahasa yang didukung. */
export function canRunCode(fence: string | undefined | null): boolean {
  if (typeof window === "undefined") return false;
  return runLanguageFor(fence) !== null && typeof window.works?.desktop?.terminal?.runPrepare === "function";
}
