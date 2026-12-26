# Status 31e.12: peran serta format tugas dan laporan
- Status: menunggu pemilik
- Diperbarui: 2026-12-26 13:55 WIB (sesi 549e0dd9, claude-sonnet-5-6)
- Branch / worktree: fase-31e-12-format-tugas di D:\Works-AI-Agent\kartu-berkas-rahasia
- Langkah terakhir selesai: implementasi, tes terfokus lokal (402 lulus), PR dibuka
- Langkah berikutnya: kawal ci-ok, lalu merge atas izin pemilik
- Menunggu: izin merge pemilik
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
