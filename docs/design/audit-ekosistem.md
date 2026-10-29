# Audit ekosistem (sub-fase 20.1)

Status: **ditinjau pemilik 2026-10-30**. Keputusan: tidak ada item dibuang; profil subagen (20.3) **ditunda** sampai pemilik memasang beberapa item dari katalog, lalu audit dijalankan ulang; 20.2 mengerjakan temuan 1, 4, dan 6 di bagian 3. Tanggal data: 2026-10-30, Works 1.7.0. Rencana: [PLAN.md](../PLAN.md) §7.6. Data mentah: [audit-ekosistem-data.md](audit-ekosistem-data.md).

## 1. Cakupan dan cara kerja
`services/agent/scripts/manual/audit_ekosistem.py` membuat inventaris **hanya-baca** (database dibuka `mode=ro`, tanpa jaringan, server MCP tidak dijalankan). Hasilnya deterministik untuk data dan `--now` yang sama (diuji, termasuk bahwa berkas database tidak berubah sedikit pun). Ulangi kapan saja:

```
cd services/agent
.venv/Scripts/python.exe scripts/manual/audit_ekosistem.py --now 2026-10-30 --out ../../docs/design/audit-ekosistem-data.md
```

Yang dinilai per item: tingkat izin dan kartu, pemakaian 90 hari terakhir (`audit_log`), kualitas deskripsi sebagai pemicu skill, tumpang tindih deskripsi (kemiripan kata ≥ 50%), biaya token deskripsi, prasyarat Windows, status tampered/nonaktif, dan status katalog.

## 2. Temuan utama
**Ekosistem yang terpasang di komputer ini masih kosong di sisi pihak ketiga:** 0 skill, 0 server MCP, 0 plugin, 0 baris katalog. Karena itu audit skill, MCP, dan plugin belum punya bahan yang dinilai; yang bisa dinilai hari ini adalah 58 tool bawaan dan 3 item manifes kurasi. Konsekuensi untuk rencana: **profil subagen (20.3) sebaiknya menunggu sampai pemilik benar-benar memasang beberapa skill dan server dari katalog**, bukan dibuat dari daftar kosong. Rumus "profil dari hasil audit, bukan dari dugaan" hanya berlaku bila ada hasil.

### 2.1 Tool bawaan (58)
| Peran subagen | Jumlah |
|---|---|
| dapat dipilih | 13 |
| terkunci (dengan alasan) | 21 |
| sengaja tidak ditawarkan | 22 |
| dicadangkan (bukan deklarasi) | 2 |

* Deskripsi 13 tool yang dapat dipilih subagen hanya sekitar 153 token; biaya prompt tool bawaan tidak mengkhawatirkan.
* **Tidak ada pemakaian tercatat dalam 90 hari** untuk tool berefek samping: `apply_patch`, `browser_manage` (baru ada sejak 1.7.0), `coding_agent`, `execute_code`, `schedule_manage`, `send_message`, `vault_fill`. Tool baca memang tidak masuk `audit_log`, jadi tidak dinilai. Usulan: **pertahankan semuanya**; ketiadaan pemakaian di sini mencerminkan bagaimana tool dipakai sejauh ini, bukan cacat, dan semuanya sudah lewat kartu.
* **`memory_save`** bertingkat `write` tetapi tidak ada di `APPROVAL_TOOLS`. Ini disengaja (catatan memori agent ditinjau di Knowledge > Memory dan diblokir di mode Plan), tetapi pemeriksa otomatis menandainya. Usulan: **pertahankan**, tambahkan pengecualian bernama di tes inventaris agar temuan ini tidak berulang (20.2).

### 2.2 Katalog terkurasi (3 item)
| Item | Jenis | Lisensi | Prasyarat | Catatan |
|---|---|---|---|---|
| `openclaw-weather` | skill | MIT | `curl` (bawaan Windows 10+) | memanggil wttr.in; profil disarankan: peneliti |
| `openclaw-skill-creator` | skill | MIT | tidak ada | tanpa skrip eksternal |
| `google-workspace` | MCP | MIT | `uvx`, klien OAuth Google milik pemilik | tool tulis selalu kartu (19.7); folder token bawaan `~/.google_workspace_mcp/credentials` teks polos (risiko diterima ADR-19.6a) |

Ketiganya dipin ke commit dan hash isi, belum dipasang. Daftar ini sengaja kecil (lihat [katalog-kurasi.md](katalog-kurasi.md)); menambah item mengikuti prosedur `curate_item.py`.

## 3. Risiko dan utang yang ditemukan selama Fase 19 (bahan perbaikan 20.2)
| # | Temuan | Mengapa penting | Usulan |
|---|---|---|---|
| 1 | Server MCP selain browser dan Google mengandalkan anotasi `readOnlyHint` dari server untuk jalan tanpa kartu | Server pihak ketiga bisa salah menandai tool tulis sebagai baca-saja; Google sudah dikecualikan dengan daftar baca eksplisit | **Perbaiki:** untuk server MCP yang dipasang dari katalog, simpan daftar tool baca yang ditinjau di manifes dan jangan percaya anotasi |
| 2 | `GOOGLE_READ_TOOLS` cocok dengan `workspace-mcp` 2.2.1; versi baru bisa menambah tool | Tool baru yang tidak dikenal diperlakukan sebagai tulis (aman), tetapi daftar baca bisa usang | **Pertahankan** perilaku aman; tambahkan tes yang membandingkan daftar dengan wheel yang dipin saat versi dinaikkan |
| 3 | `suggested_profiles` hanya terisi pada 1 dari 3 item | Petunjuk profil tidak berguna sampai profil ada | **Tunda** sampai 20.3 |
| 4 | Inventaris tidak bisa menghitung tool per server MCP tanpa menjalankan server | Biaya token skema tool MCP tidak terukur | **Perbaiki:** tambahkan mode `--live` (jelas bertanda, memulai server terpilih) bila ada server terpasang |
| 5 | `curl` dianggap tersedia di Windows 10+, tetapi tidak dicek di manifes | Skill `weather` gagal diam-diam di mesin tanpa `curl.exe` | **Pertahankan:** gating 19.3 sudah menyembunyikan skill bila `curl` tidak ada |
| 6 | Kunci WhatsApp dan Email baru belum ada di inventaris rahasia | Pemeriksa tidak melihat rahasia kanal | **Perbaiki:** laporkan hanya nama rahasia terpasang/tidak (tanpa nilai) di audit |

## 3.1 Status perbaikan (20.2)
| # | Status |
|---|---|
| 1 | Selesai: `read_tools` di manifes, `reviewed_read_tools`, anotasi server katalog diabaikan; tes `test_audit_fixes_20_2.py` |
| 4 | Selesai: `--api-url http://127.0.0.1:<port>` membaca jumlah dan ukuran skema tool MCP dari aplikasi yang berjalan (satu GET, tidak memulai server) |
| 6 | Selesai: bagian "Rahasia" di data audit (hanya nama dan terisi/kosong; tes memastikan tidak ada nilai bocor) |
| 2.1 | Selesai: `memory_save` dicatat sebagai pengecualian bernama dengan alasan |
| 2, 3, 5 | Tidak ada perubahan kode (sesuai usulan) |

## 4. Keputusan yang diminta dari pemilik
1. **Item yang dibuang:** tidak ada yang diusulkan dibuang saat ini (seluruh tool bawaan terpakai atau fitur baru; ekosistem pihak ketiga kosong). Bila Anda ingin mencabut sesuatu, sebutkan namanya.
2. **Urutan 20.3:** setuju menunda profil subagen sampai ada skill/MCP terpasang? Usulan: pasang dulu 3 item manifes (weather, skill-creator, Google) dan pakai beberapa minggu, lalu audit ulang (20.1 dijalankan lagi) sebelum membuat profil.
3. **Perbaikan 20.2:** setujui temuan 1, 4, dan 6 sebagai bahan perbaikan; sisanya hanya dicatat.

Kolom "Keputusan (pemilik)" di tabel temuan pada [data mentah](audit-ekosistem-data.md) dibiarkan kosong untuk diisi.
