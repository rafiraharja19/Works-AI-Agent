import { apiJson } from "@/lib/api";

/** `/learn <folder|URL>` yang diketik di composer. Tanpa sumber tetap perintah (menampilkan petunjuk); bukan perintah bila nama berbeda (`/learning`). */
export function parseLearnCommand(text: string): { source?: string } | null {
  const match = /^\/learn(?:\s+([\s\S]*))?$/i.exec(text.trim());
  if (!match) return null;
  const source = match[1]?.trim().replace(/^(["'])(.*)\1$/, "$2");
  return source ? { source: source.slice(0, 2000) } : {};
}

export type LearnResult = { proposal: { id: number; payload: { name: string } } };

export const learnFromSource = (source: string) => apiJson<LearnResult>("/api/learning/learn", { method: "POST", json: { source } });
