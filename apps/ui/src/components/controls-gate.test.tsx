// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

/**
 * 14b.17g: toggle nyala/mati memakai SwitchRow. `Checkbox` hanya untuk pilihan di dalam formulir/daftar (bukan sakelar yang langsung berlaku)
 * dan hanya di berkas yang terdaftar di bawah. Menambah berkas ke daftar harus disertai alasan dan persetujuan tinjauan.
 */
const CHECKBOX_ALLOWED: Record<string, string> = {
  "browser/bookmarks-section.tsx": "pilihan folder di kartu pratinjau impor bookmark (34.10; aksi lewat tombol Import, bukan sakelar)",
  "browser/cookies-section.tsx": "pilihan domain di kartu pratinjau impor cookie (34.14; aksi lewat tombol Import, bukan sakelar)",
  "browser/clear-data-dialog.tsx": "pilihan data yang dihapus di formulir Clear browsing data (aksi lewat tombol Clear, bukan sakelar)",
  "settings/storage-dialogs.tsx": "pernyataan kehilangan permanen yang harus dicentang sebelum Clean (36.12d; bukan sakelar)",
  "settings/storage-tree.tsx": "pilih banyak butir di pohon Storage untuk dibersihkan (36.12d, mockup-storage.html; bukan sakelar)",
  "settings/team-form.tsx": "daftar izin Tools, Skills, dan Connectors (35.7; pilih banyak, bukan sakelar)",
  "chat-artifact-options-card.tsx": "daftar poin yang dicentang di kartu opsi (rencana-fase-25-34 25b.3, mockup komponen chat #options; bukan sakelar)",
  "settings/subagents-section.tsx":"pilihan alat/model di dalam formulir profil",
  "settings/learning-card.tsx": "'No daily limit': pilihan di dalam isian batas",
  "settings/whatsapp-card.tsx": "pernyataan risiko yang harus dicentang sebelum aktif",
  "settings/provider-quick-add.tsx": "pilihan ganda model dari daftar di langkah 3 sheet Add provider (bukan toggle)",
  "tasks/job-permissions.tsx": "daftar izin yang dicentang bersama",
  "tasks/jobs-tab.tsx": "pilihan di dalam formulir tugas terjadwal",
  "tasks/tasks-list.tsx": "centang selesai di baris pengingat (daftar centang, bukan sakelar pengaturan)",
  "chat-artifact-carousel.tsx": "checklist langkah di slide: daftar yang dicentang pengguna, bukan sakelar pengaturan",
  "chat-export-dialog.tsx": "opsi dialog sebelum aksi Download (mockup #export: kotak centang \"Use chapters as headings\")",
  "workspace/new-tab-menu.tsx": "daftar kotak centang tampil/sembunyi item baris Create tab di panel Customize (Fase 33.4, mockup #plusMenu)",
};

const sources = import.meta.glob(["../**/*.tsx", "!../**/*.test.tsx", "!../components/ui/**"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const entries = Object.entries(sources).map(([path, text]) => [path.replace(/^\.\//, ""), text] as const);

describe("Checkbox gate (rencana-14b-17 §2C)", () => {
  it("scans the whole tree", () => {
    expect(entries.length).toBeGreaterThan(100);
  });

  it("toggle nyala/mati memakai SwitchRow (rencana-14b-17 §2C): <Checkbox hanya di berkas pengecualian", () => {
    const offenders = entries.filter(([file, text]) => /<Checkbox[\s>]/.test(text) && !(file in CHECKBOX_ALLOWED)).map(([file]) => file);
    expect(offenders, "toggle nyala/mati memakai SwitchRow (rencana-14b-17 §2C)").toEqual([]);
  });

  it("every exception still uses <Checkbox (stale entries must be removed)", () => {
    const stale = Object.keys(CHECKBOX_ALLOWED).filter((file) => !entries.some(([f, text]) => f === file && /<Checkbox[\s>]/.test(text)));
    expect(stale).toEqual([]);
  });
});
