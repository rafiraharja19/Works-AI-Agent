# ADR 31e: Konteks agen terstruktur, ingatan, dan perapian backend

Status: **keputusan AC-1 sampai AC-12 disetujui pemilik 2026-12-26** bersama rencananya; dokumen ADR dan kontrak aktif menunggu persetujuan pemilik (31e.0 ⏸). Dokumen ini tidak memuat kode fitur.
Rencana (audit, uji, rancangan, irisan): [rencana-agent-context.md](rencana-agent-context.md). Kontrak worker: [agent-context.md](../contracts/agent-context.md).

## 1. Konteks

Prompt sistem 4.600–6.200 token ditambah sekitar 10.200 token definisi tool dikirim ulang di setiap langkah, prompt Bot bisa mencapai sekitar 47.000 token, aturan tersebar di kode Python, dan ingatan bisa membuang atau melupakan fakta. Rincian: rencana §2. Restrukturisasi menyeluruh tidak diperlukan (§2.2).

## 2. Keputusan

### Susunan aturan

| # | Keputusan | Alasan | Ditolak | Akibat |
|---|---|---|---|---|
| AC-1 | Kalimat aturan di `.md`; logika, izin, dan skema tool di `.py` | Satu sumber untuk semua jenis agen; teks bisa diubah tanpa menambal kode | Teks prompt di Python (ganti-teks di `prompt_builder.py`) | Perlu pemuat yang memeriksa berkas; berkas inti rusak menghentikan Works |
| AC-2 | Paket `services/agent/agent_context/`; pintu masuk bernama `entry.md` | Agen coding membaca `AGENTS.md` sebagai aturan untuk dirinya | Nama `AGENTS.md` | Aturan produk terpisah dari aturan pembangun Works |
| AC-3 | Aturan inti selalu dikirim; hanya panduan, tool tambahan, skill, dan MCP yang boleh dicari | Aturan keselamatan tidak boleh bergantung pada pencarian atau pengenal topik (§2.3d) | Aturan inti atau topik berisiko dipilih oleh detektor | `core/` dibatasi token; menaikkannya perlu pemilik |
| AC-10 | Prompt tugas internal (ringkasan, penilai tujuan, pembelajar) tidak dipindah | Bukan aturan untuk agen yang menjawab pengguna | Menulis ulang semuanya | Teks itu tetap di Python |

### Fitur, tool, dan izin

| # | Keputusan | Alasan | Ditolak | Akibat |
|---|---|---|---|---|
| AC-4 | Daftar fitur berketerangan selalu dikirim dan model membukanya sendiri; kata kunci menyiapkan yang jelas disebut | Terbaik pada uji 200 pesan (§2.3c), tanpa jeda untuk pesan biasa | Kata kunci saja; model pemilih; daftar nama tanpa keterangan | Model kecil masih bisa melewatkan fitur; dipantau lewat pencatatan |
| AC-5 | Tool **inti** selalu dikirim, sisanya **sesuai kebutuhan**; tool baru bawaannya sesuai kebutuhan | Fitur baru tidak memperpanjang prompt | Semua tool dikirim setiap langkah | Menjadikan tool inti perlu alasan dan harus muat dalam batas |
| AC-6 | Izin ditegakkan di kode memakai nama tool sebenarnya, termasuk di dalam `use_tool` | Teks aturan bukan penjaga | Izin lewat teks aturan; memeriksa nama `use_tool` saja | Nama dalam diurai sebelum semua pemeriksaan (§5) |
| AC-9 | Susunan lama tetap ada sampai 31e.14 lulus dan pemilik setuju | Penggantian harus dibuktikan | Langsung mengganti | Dua susunan dirawat sampai 31e.15 |

### Isi dan ingatan

| # | Keputusan | Alasan | Ditolak | Akibat |
|---|---|---|---|---|
| AC-7 | SOUL tidak pernah dipotong diam-diam; MEMORY dan catatan Team dipilih menurut relevansi, fakta tersemat selalu ikut | SOUL adalah identitas Bot; sisanya terlalu besar untuk dikirim utuh | Mengirim semua utuh; memotong SOUL | Fakta yang tidak terpilih dicari lewat `memory_search` |
| AC-8 | SOUL, MEMORY, catatan Team, dan skill tetap di penyimpanan sekarang; folder hanya cara membacanya | Tidak perlu memindahkan data | Memindahkan data ke berkas | Tidak ada perubahan penyimpanan untuk tampilan ini |
| AC-11 | Fakta baru menggantikan yang lama dengan riwayat yang bisa dibatalkan; kesimpulan yang tidak pernah dikatakan tidak disimpan | Fakta lama dan baru kini dikirim bersamaan (§2.4) | Supermemory; kesimpulan otomatis (*derives*); menghapus yang lama | Perlu migrasi dan Undo (31e.9b) |
| AC-12 | Ingatan yang ditulis atau disematkan pemilik tidak diganti otomatis; hanya diusulkan | Model bisa salah mengganti (§2.4) | Penggantian otomatis untuk semua ingatan | Perubahan itu menunggu pemilik |

## 3. Urutan dan akibat lintas fase

Irisan, syarat selesai, dan tes: rencana §6. Syarat susunan ringkas menjadi bawaan: §7. Dampak ke Fase 35–39: §8. Yang tidak dikerjakan dan risiko: §9 dan §10.
