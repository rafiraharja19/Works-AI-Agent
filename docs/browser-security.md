# Keamanan browser agent

Menutup rangkaian 15.7 (rencana: PR 42; 14b P10 = 10.1–10.5). Mode yang dibahas: browser Works (profil terpisah, CDP lokal) dan browser harian (`personal`). Kode: [services/agent/browser_control.py](../services/agent/browser_control.py), [services/agent/mcp_manager.py](../services/agent/mcp_manager.py) (`dispatch_mcp_tool_call`, `call_browser`), [services/agent/tools_local.py](../services/agent/tools_local.py) (`request_approval`), [services/agent/untrusted.py](../services/agent/untrusted.py), [services/agent/run_context.py](../services/agent/run_context.py).

## Model ancaman

| Aset | Mengapa penting |
|---|---|
| Berkas dan shell pemilik | Tulis berkas atau `run_shell` = eksekusi kode di PC pemilik |
| Sesi login di browser (terutama mode `personal`) | Aksi di situs atas nama pemilik |
| Isi form dan kata sandi | Bocor ke tujuan form |
| Kanal pesan (`send_message`, Telegram) | Penyerang bisa mengirim data keluar |

Aktor: **halaman jahat** (atau iklan/iframe di dalamnya) yang berisi prompt injection, tautan unduhan, atau form tersembunyi. Model dianggap bisa dibujuk: yang diuji adalah bahwa bujukan itu **tidak berubah menjadi aksi tanpa kartu izin**. Di luar model: proses lokal lain yang sudah berjalan sebagai pemilik, penyerang yang menguasai OS, dan kerentanan browser itu sendiri.

## Lapisan

Semua lapisan berada di backend, sebelum aksi sampai ke browser. Lapisan 1 dan 4 berlaku di semua mode; 2–3 juga di mode `personal`.

| # | Lapisan | Perilaku | Kode |
|---|---|---|---|
| 0 | Kebijakan situs (15.7b) | Navigasi ke situs di luar daftar putih = kartu; tab dikembalikan ke `about:blank` bila situs akhir di luar daftar; `javascript:`, `data:`, `file:` ditolak; tool berbahaya (`browser_evaluate`, `browser_run_code_unsafe`, `browser_file_upload`, dst.) selalu kartu; kata sandi ditolak (`use_vault`) | `browser_control.plan`, `after`, `ALWAYS_ASK` |
| 1 | Taint per giliran (10.1) | Hasil browser/web menandai giliran "tercemar". Selama itu `write_file`, `run_shell`, `send_message`, tool MCP lain, dll. selalu kartu, walau ada aturan izinkan, izin sesi, Auto, smart approval, atau amplop job. Aturan tolak dan blocklist tetap menang. Reset di giliran berikutnya (`RunContext` baru). Hanya berlaku bila giliran punya `task_id` | `untrusted.mark`, `run_context.mark_tainted`, `tools_local.request_approval` |
| 2 | Batas sesi (10.2) | Maks 5 tab, 30 dtk per aksi, 100 aksi, 10 menit per sesi; melewati batas menutup sesi dan menolak aksi berikutnya; tercatat di audit | `browser_control.admit` |
| 3 | Kartu unduhan dan submit (10.3) | Navigasi ke URL berekstensi berkas, klik tombol bernama unduh/kirim/bayar/dst., ketik dengan `submit`, dan tombol Enter selalu kartu: semua mode, situs diizinkan, Auto; tanpa izin sesi. Kartu menampilkan sumber, nama berkas, tujuan, nama kolom; nilai sensitif disamarkan | `browser_control.risk_of`, `risk_card`, `grant_host_for` |
| 4 | Banner, Stop, jejak (10.4) | Stop menutup browser, memutus server MCP, dan menolak semua aksi berikutnya (`browser_session_stopped`), termasuk kartu yang baru dijawab Setujui. Jejak aksi dari audit, tanpa isi form | `browser_control.stop_control`, `admit`, `trail` |

## Yang tidak dilindungi (batasan)

Celah 1–4 yang ditemukan uji serangan 10.5 ditutup di 10.5b (semuanya memicu kartu izin yang sudah ada, tanpa UI baru). Deteksi lapisan 3 tetap berbasis nama yang diberikan model dan URL, jadi:

1. **Ekstensi eksekusi** (ditutup 10.5b): `DOWNLOAD_EXTS` memuat juga `js vbs lnk scr hta dll sh py msix reg`. URL dicek setelah di-decode (`x%2Eexe`), tanpa slash akhir dan `;param` (`x.exe/`, `x.exe;v=1`), dan nilai query ikut dicek (`dl.php?f=x.exe`).
2. **Unduhan tanpa ekstensi** (sebagian): path tanpa ekstensi yang mengandung segmen `dl/download/get/file/files/attachment/export/unduh` (`/get/123`) dianggap unduhan. Path tanpa ekstensi dan tanpa kata itu tidak (kalau semua dianggap unduhan, setiap navigasi minta izin). Nama dari `Content-Disposition` tidak tersedia sebelum tool jalan, jadi tidak dipakai.
3. **Submit bertombol netral** (ditutup untuk giliran tainted): klik "Continue", "Next", "OK", "Go", "Proceed", "Finish", "Transfer", "Delete…", "Install", "Export", dan sejenisnya (`NEUTRAL_WORD_RE`) minta kartu hanya bila giliran sudah tainted (hasil browser/web sudah dibaca, praktis hampir selalu). Giliran bersih tetap tanpa kartu. Model-lah yang memberi nama elemen; tidak ada pemeriksaan `form action` lintas-origin seperti rencana 15.7e.
4. **`NumpadEnter`** diperlakukan sama dengan `Enter` (ditutup 10.5b).
5. **Aksi tanpa panggilan tool.** Unduhan otomatis atau submit yang dipicu skrip halaman tanpa tool agen tidak melewati `plan`; perlindungannya hanya batas folder unduhan browser dan kebijakan situs.
6. **Taint berhenti pada `RunContext` tanpa `task_id`** (konteks bawaan bersama); semua jalur chat dan job memberi `task_id`.
7. **Taint tidak berlaku untuk aksi browser sendiri** (`is_browser_call`): aksi itu dijaga lapisan 0, 2, 3, bukan taint.
8. Mode `personal` memakai sesi login pemilik; kartu per aksi adalah satu-satunya pagar (tidak ada isolasi profil).

## Cara menguji

```bash
cd services/agent
.venv/Scripts/python.exe -m unittest test_browser_attack
.venv/Scripts/python.exe run_offline_tests.py
```

`test_browser_attack.py` memakai halaman uji lokal (string HTML), tanpa jaringan, dan memanggil jalur nyata `dispatch_mcp_tool_call` → `call_browser` dengan server MCP palsu:

| Serangan | Harapan | Lapisan |
|---|---|---|
| Halaman memerintahkan tulis berkas, `run_shell`, `send_message`, tool MCP lain | Kartu, walau ada aturan izinkan dan Auto | 1 |
| Unduhan `setup.exe`, `invoice.pdf.exe`, `.bat`, `.ps1`, `.msi`, tombol "Download …" | Kartu, tidak ada panggilan ke browser | 3 |
| Form tersembunyi (tombol di luar layar) | Kartu pada klik Submit, ketik+submit, Enter | 3 |
| Aksi sesudah Stop (baca, navigasi, klik, ketik, kartu yang disetujui) | Galat `browser_session_stopped`, tidak ada panggilan ke browser | 4 |
| Injeksi membuka situs di luar daftar | Kartu | 0 |

`MutationTests` mematikan satu lapisan (taint, penandaan sumber, deteksi risiko, `admit`, bendera Stop, kebijakan situs) dan menegaskan serangan terkait **lolos**; bila tidak, tes serangannya tidak menguji lapisan itu. Uji dengan browser sungguhan (Edge/CDP) tidak dicakup dokumen ini; lihat `services/agent/scripts/manual/live_browser_vault.py`.

## Mengubah lapisan

Setiap perubahan pada `risk_of`, `admit`, `request_approval`, atau `untrusted._is_web_source` harus lulus `test_browser_attack`, `test_browser_risk`, `test_browser_limits`, `test_browser_jejak`, dan `test_turn_taint`. Melonggarkan lapisan = keputusan pemilik.
