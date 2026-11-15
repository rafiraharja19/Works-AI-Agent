# Laporan 14b-L L3.12 Pembuat aturan izin

- Branch: `fase-14b-l3-12-pembuat-aturan` (base `fase-14b-3c-integrasi`). Berkas: `lib/approval-rule.ts` (baru) + tes tabel, `components/settings/approvals-section.tsx` + tes. Backend tidak diubah (aturan tetap `re.search`, tanpa beda huruf, Deny menang atas Allow).
- Form "New rule": pilihan **Match** (Command/Path/Server:tool starts with / contains / is exactly) + satu kolom teks; teks di-escape lalu menjadi regex (`buildPattern`). Regex mentah ("Regular expression" + kolom Pattern) hanya di Developer mode, yang juga menampilkan regex hasil di bawah kolom dan di baris aturan.
- Keamanan (Allow dibuat sempit, Deny selebar mungkin):
  - Allow shell **starts with**: `^<teks>` lalu hanya argumen biasa; `; & | < > ` $` dan baris baru ditolak (`git status; rm -rf x` tidak lolos). Kata penuh: `git statusx` tidak cocok.
  - Allow berkas **starts with**: berhenti di batas folder dan menolak `..`.
  - **Contains tidak ditawarkan** untuk Allow shell/berkas (tetap ada untuk Deny dan MCP).
  - Regex hasil > 300 karakter ditolak di form.
  - Aturan Deny tetap menang karena evaluasi backend tidak diubah.
- Daftar aturan: aturan buatan pembuat tampil sebagai kalimat ("Command starts with `git push`"); regex tulisan tangan tampil apa adanya.
- Di luar cakupan: pola shell job (`tasks/job-permissions.tsx`) dibiarkan; semantiknya beda ("setiap bagian perintah harus cocok") dan butuh pembuat tersendiri (dicatat di keputusan). Opsi **Ask** dan pratinjau "last 50 commands" di mockup butuh perubahan backend; tidak dikerjakan.
- Tes: `approval-rule.test.ts` (14 kasus tabel, termasuk percobaan penyambungan perintah, `..`, metakarakter literal, round-trip), `approvals-section.test.tsx` (membangun Deny contains, Allow tanpa contains, regex mentah hanya Developer mode, deskripsi baris); `src/components/settings` 263 + `src/routes` 45 + `src/components/tasks` 26 lulus; tsc bersih; `design-tokens` + `motion` 123 lulus; lint 0 galat.
- Electron nyata (`apps/desktop/test/l3-12-pembuat-aturan-interaksi.mjs`, backend nyata dengan data sementara; aturan uji dihapus di akhir): 14/14 lulus terang + gelap 1280. Tangkapan: `light|dark-form.png`, `light|dark-daftar.png`.
