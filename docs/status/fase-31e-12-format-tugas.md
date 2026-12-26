# Status 31e.12: peran serta format tugas dan laporan
- Status: serah terima (batas 2 compact), perbaikan tinjauan belum dikerjakan. JANGAN merge PR #1185 dulu
- Diperbarui: 2026-12-26 13:55 WIB (sesi 549e0dd9, claude-sonnet-5-6)
- Branch / worktree: fase-31e-12-format-tugas di D:\Works-AI-Agent\kartu-berkas-rahasia
- Langkah terakhir selesai: implementasi, tes terfokus lokal (402 lulus), PR dibuka
- Langkah berikutnya: worker baru mengerjakan "Sisa: tampilan laporan untuk pemilik" di bawah
- Menunggu: main chat menugaskan worker baru
- Rencana disetujui: docs/design/rencana-agent-context.md (§4.1, §4.7, baris 31e.12 §6)

## Catatan
- Baru `delegate` yang memakai format. Peran bot, boss, worker, external-agent hanya disiapkan dan diuji muat (37.4b, 39.2b, 39.5b/c).
- `delivery.py` sengaja hanya `standing_rules(peran)`: belum ada mesin CLI yang memanggilnya.
- Rekaman 31e.4: hanya tiga kasus `subagen/*` diganti (teks subagen sengaja berubah); kasus lain identik.
- Isi skill profil kini dibuka lewat `use_skill`. Risiko: model kecil bisa tidak membukanya, dan membukanya memakai satu langkah `max_steps`. Belum diuji dengan model sungguhan.
- 9 dari 20 tes di `test_agent_context_handoff.py` gagal bila `subagents.py`, `background.py`, `run_status.py` dikembalikan ke origin/main. Tes ditulis sebelum implementasi, tetapi pembuktian gagal ini dijalankan sesudahnya.

## Ukuran (perkiraan token `estimate_tokens`)
| Bagian | Sebelum | Sesudah |
|---|---|---|
| Instruksi subagen Peneliti tanpa skill | 191 | 286 |
| Instruksi subagen Peneliti dengan satu skill (829 token) | 1019 | 301 (+ isi skill bila dibuka) |
| Deklarasi `delegate` di prompt induk (diukur dari `repr`) | 507 | 633 |

Berkas peran: bot 52, boss 85, worker 67, external-agent 53, subagent 130 (batas 150).

## Contoh (model palsu)
Tugas yang diterima subagen:
```
Goal: Ringkas keputusan rapat rilis.
Constraints:
- Jangan menulis berkas.
Materials (open them yourself):
- docs/notulen.md
Done when: Keputusan dan risiko tercantum.
Evidence required: Path notulen yang dibaca.
```
Laporan yang benar, diteruskan di `result`:
```
RESULT: Rapat memutuskan rilis hari Jumat.
DONE: Membaca notulen.
FOUND: Satu risiko: tes belum jalan.
REMAINING: none
EVIDENCE: docs/notulen.md
```
Laporan rusak ("Rilis hari Jumat, sepertinya.") tetap ada di `result`, ditambah
`report_problem: missing or empty sections: RESULT, DONE, FOUND, REMAINING, EVIDENCE. ...`
Tugas `{"goal": "x"}` ditolak: `incomplete task, fix: constraints, materials, done_when, evidence. ...`

## Sisa: tampilan laporan untuk pemilik (task_2fad95172522)
Belum ada kode atau tes yang diubah; hanya riset. Basis kode: `18d095325` (ci-ok hijau).

### Permintaan pemilik
- Teks yang dibaca pemilik: laporan benar menampilkan isi RESULT lebih dulu tanpa judul; lalu FOUND, REMAINING, EVIDENCE hanya bila bukan `none`, berjudul "Findings", "Not finished", "Sources". DONE tidak ditampilkan.
- Laporan rusak tampil apa adanya dengan catatannya. Agen induk tetap menerima teks utuh.
- Pratinjau hasil subagen di notifikasi dan panel tidak boleh mulai dengan `RESULT:`.
- Bila `max_result_chars` memotong laporan yang benar, sebut terpotong sebagai alasannya.
- Tes dulu, push, kawal ci-ok hijau, jangan merge.

### Temuan
- **Ya, bisa terpotong.** `subagents.run_subagent` memotong `"".join(texts).strip()[: profile["max_result_chars"]]` SEBELUM `handoff.check_report`. Batasnya 200-8000 (bawaan 2000, satu profil bawaan 1500), jadi laporan benar yang panjang ditandai "missing or empty sections".
- Permukaan pemilik ada dua:
  1. `background._format_results` (chat), termasuk cabang `needs_approval` dan `needs_connection` yang juga menampilkan `result`. Notifikasi memakai `text[:300]` dari teks yang sama, jadi ikut beres.
  2. `tool_activity.ActivityTracker.result()`: `result_preview` untuk `delegate` (kind `other`, `GenericToolCard`) adalah dump JSON berisi judul mentah. Tidak dikirim ke model.
- Tidak perlu diubah: `delegation-rows.tsx`, `subagents-card.tsx`, inbox, `run_status.from_subagent_run`, frame `subagent_activity` (tidak menampilkan teks hasil). Perbaikan cukup di backend.

### Rencana
1. `agent_context/handoff.py`: satu fungsi tampilan pemilik (pakai `_HEADING` yang sama); laporan rusak dikembalikan utuh.
2. `background._format_results` dan pratinjau `delegate` di `tool_activity.py` memakainya; pratinjau tetap lewat `_preview` (redaksi dan batas 2048).
3. `run_subagent`: periksa teks sebelum dipotong; bila utuhnya benar tetapi terpotong, `report_problem` menyebut "truncated at max_result_chars=N".
4. Tes gagal dulu (`test_agent_context_handoff.py`, `test_background.py`, `test_tool_activity.py`), lalu `run_offline_tests.py`, lalu perbarui `services/agent/docs/subagents.md` (bagian "Format tugas dan laporan").
