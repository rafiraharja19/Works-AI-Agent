// Unduhan kini dipusatkan di `@/lib/files/save-file`; modul ini tetap mengekspor ulang agar
// pemanggil lama (chat-artifact-*) tidak berubah, dan menyimpan pembantu CSV.
export { downloadBlob, downloadTextFile } from "@/lib/files/save-file";

function escapeCsvCell(cell: string): string {
  if (/[,"\n]/.test(cell)) return `"${cell.replace(/"/g, '""')}"`;
  return cell;
}

export function toCsv(columns: string[], rows: string[][]): string {
  return [columns, ...rows].map((row) => row.map(escapeCsvCell).join(",")).join("\r\n");
}
