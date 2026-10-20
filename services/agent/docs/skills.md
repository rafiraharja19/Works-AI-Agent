# Skill (Fase 7)

Format mengikuti [agentskills.io](https://agentskills.io/specification) (diperiksa 2026-10-21), sehingga skill dapat dibagikan dengan Hermes dan Claude Code.

## Penyimpanan
| Hal | Lokasi |
|---|---|
| Skill aktif (sumber kebenaran) | `<data>/skills/<name>/SKILL.md` + `scripts/`, `references/`, `assets/` |
| Antrean persetujuan | `<data>/skills/.staging/<name>/` + tabel `agent_skill_proposals` |
| Arsip versi lama | `<data>/skills/.versions/<name>/<revisi>/` + `agent_skill_versions` |
| Indeks | tabel `agent_skills` (revisi, hash isi, asal, penghitung, `enabled`, `tampered`) |

## Validasi (`skill_format.py`)
`name` 1-64 huruf kecil/angka/`-` (tidak diawali/diakhiri/berurutan `-`) dan sama dengan nama folder; `description` 1-1024; `compatibility` ≤ 500;
`metadata` peta string; `allowed-tools` string dipisah spasi. Tambahan Works: tanpa symlink/junction, ≤ 200 file, ≤ 512 KB per file, ≤ 2 MB total,
nama file aman, dan file teks yang memuat kredensial ditolak. Field tak dikenal tidak menolak skill (peringatan). `Bash`/`Read`/`Write`/... dipetakan ke
tool Works hanya untuk ditampilkan. **`allowed-tools` adalah permintaan, tidak pernah izin.**

## Alur persetujuan
1. **Masuk antrean:** `POST /api/skills/install` (folder, zip, atau git `https://`), atau agent lewat tool `propose_skill` (maks 3 per tugas). Tidak ada yang langsung aktif.
2. **Tinjau:** respons/antrean memuat laporan validasi, permintaan tool, peringatan, dan untuk pembaruan **diff** terhadap versi aktif.
3. **Setujui/Tolak:** hanya pengguna (`/api/skill-proposals/{name}/approve|reject`). Persetujuan memvalidasi ulang dan mencocokkan hash dengan yang diusulkan.
4. **Pembaruan** menyimpan versi lama; `rollback` mengembalikan isi revisi sebelumnya sebagai revisi baru. Tidak ada pembaruan diam-diam dan tidak ada tarikan otomatis
   dari marketplace (mis. ClawHub).
5. **Sumber:** zip diekstrak aman (zip-slip, symlink, jumlah/ukuran dibatasi); git hanya `https://`, `clone --depth 1`, tanpa hook, `.git` dibuang.

## Pemakaian oleh agent
* Prompt memuat daftar `nama: deskripsi` skill aktif (maks 40; bila lebih, yang paling cocok dengan pesan). Tingkat 1 progressive disclosure.
* `use_skill(name)` memuat isi `SKILL.md` + daftar file; `use_skill(name, file)` memuat satu file pendukung. Sebelum memuat, hash folder dibandingkan dengan hash saat
  disetujui: skill yang berubah di luar alur persetujuan ditandai `tampered` dan ditolak sampai disetujui ulang atau di-rollback.
* `scripts/` hanya berjalan lewat `run_shell` (kartu persetujuan biasa). Skill tidak menambah izin.
* Penghitung: `use_count` (saat dimuat agent), `success_count`/`fail_count` (`report_skill_outcome` atau `/feedback`).

## Batas yang diketahui
* Aktivasi otomatis setelah lolos validasi (tanpa persetujuan) baru dibuat di Fase 9.
* Pencarian semantik skill belum ada (daftar penuh sampai 40 skill, lalu peringkat kata); embedding skill menyusul bila jumlahnya besar.
* `skills-ref validate` resmi tidak dipakai; validator sendiri meniru aturan spesifikasi.
