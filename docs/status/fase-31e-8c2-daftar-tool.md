# 31e.8c2: profil `lean` hanya mengirim tool inti dan yang disiapkan

**Keadaan (2026-12-30): kode, tes, dan dokumen selesai; PR ke `main`. Bertanda 🔒: jangan merge tanpa persetujuan pemilik.**

Cabang `fase-31e-8c2-daftar-tool`. Dispatch `task_5ee066565fc2`. Sumber: `docs/design/rencana-agent-context.md` §4.5, §4.6, §5, baris 31e.8.

## Selesai

- Dua daftar dipisah. **Boleh** (`run_context.current().offered`, sudah disaring Plan, Bot, kanal, incognito) dipakai `find` dan `use_tool`.
  **Dideklarasikan** (`tools_open.narrow`) = tool inti, fitur yang disiapkan pemilih kata kunci, fitur yang pernah di-`open` di percakapan itu,
  tool milik mode giliran, dan `propose_bot_config` saat wawancara chat pertama. Rincian: `services/agent/docs/tools-and-permissions.md`.
- Tool MCP (termasuk `tool_search`, `tool_describe`, `dispatch_action`) tidak dideklarasikan lagi; ditemukan dengan `find`, dijalankan dengan `use_tool`.
- Lanjutan sesudah kartu memakai daftar yang sama (`shown_tools` di state kartu), diiris izin saat itu. Kartu lama tanpa daftar menerima semuanya.
- `classic`, subagen, dan mesin CLI tidak berubah. Tanpa perubahan skema database, rute, atau layar.

## Keputusan: `open` membawa skema, deklarasi tidak bertambah di tengah giliran

Balasan `open` memuat skema dan deskripsi tool fitur; model menjalankannya dengan `use_tool`. Alasannya: daftar deklarasi tetap sama sepanjang
giliran, jadi cache prompt tidak batal, dan tidak perlu mengubah loop model. Mulai giliran berikutnya tool fitur itu dideklarasikan.

## Token deklarasi (lean, diukur 2026-12-30 lewat `/api/chat/stream`, `documents.estimate_tokens`)

| Keadaan | Sebelum (tool / token) | Sesudah (tool / token) |
|---|---|---|
| Chat biasa | 53 / 11.917 | 19 / 4.620 |
| Bot dengan izin `web_search`, `calculate` | 8 / 1.877 | 5 / 1.023 |
| 60 tool MCP, ambang malas 40 | 56 / 12.269 | 19 / 4.620 |
| 60 tool MCP, ambang 1000 | 113 / 17.726 | 19 / 4.620 |

Skema tiruan MCP kecil (2 kolom); server nyata lebih besar. Balasan `open` terbesar: `skill` 1.619 token, lalu `reminder` 696, `delegate` 695.

## Tinjauan keamanan (`securitymaxxing:diff` terhadap `origin/main`)

Putusan: **aman**, tanpa temuan yang memblokir. Diperiksa: daftar yang dipakai `unwrap` (sudah disaring, dan jatuh ke deklarasi bila kosong),
filter Plan dan Bot pada lanjutan kartu, isi `shown_tools` (hanya mempersempit), kueri riwayat (berparameter, hanya menambah yang boleh),
pesan tolak baru (menyebut `use_tool` hanya untuk tool yang boleh), balasan `open` (hanya tool bawaan yang ditawarkan). Tidak ada rute,
dependensi, atau rahasia baru.

## Batas yang diketahui

- `cleanup_temp_files` tidak disiapkan: berkas sementara dicatat per tugas, jadi di awal giliran selalu kosong. Tetap bisa dicari.
- Belum ada sematan tool MCP oleh pemilik di aplikasi (`mcp_pin` hanya menyematkan perintah server), jadi tidak ada tool MCP yang dideklarasikan.
- Incognito tidak mengingat fitur yang dibuka (pesannya tidak disimpan).
- Fitur yang pernah dibuka dibaca dari semua cabang percakapan; hanya memengaruhi yang tampil.

## Verifikasi lokal

- `test_agent_context_tool_list` (baru): 17 tes OK; ditulis lebih dulu dan gagal sebelum kode.
- `test_tool_permission_matrix`: OK.
- **Tidak bisa dijalankan di sini:** `test_gemini_client` (`No module named 'google.genai.errors'`, sama di `main`); CI yang menentukan.
- Suite penuh: diserahkan ke CI.
- Batch modul terkait (sebelum `aaf7b1a28`): `test_gemini_recovery` 7 gagal (`tools=None`, sudah diperbaiki), `test_cli_works_mcp`
  2 error (lihat serah terima); modul lain yang sempat selesai OK.
- Sesudah `aaf7b1a28`: `gemini_recovery`, `fallback_chain`, `model_switch`, `history_budget`, `provider_router`, `model_health`,
  `subagents`, `agentic_forced_final`, `legacy_fallback`, `agent_context_tool_list` semuanya 0 gagal, 0 error.

## Serah terima (batas 3 kali compact, 2026-12-30)

PR #1231. CI pada `22e0a8e66` gagal di empat shard backend: penyatuan `offered + tools` melempar `TypeError` saat `tools` bernilai
`None`. Diperbaiki di `aaf7b1a28`. Sisa pekerjaan:

1. Tunggu `ci-ok` hijau pada SHA terakhir (`rtk gh pr checks 1231`). JANGAN merge.
2. Diagnosis 2 error `test_cli_works_mcp` (`KeyError: 'status'`, baris 539 dan 547:
   `test_a_memory_cut_off_on_the_card_still_waits_in_the_queue`, `test_the_approval_does_not_carry_over_to_a_call_without_a_card`).
   Belum diketahui apakah sama di `main`; percobaan menjalankannya dari salinan `git archive` (hanya `services/agent`) gagal saat impor.
   Kedua nama itu tidak terlihat di daftar gagal CI.
3. Kirim `worker_done`.
