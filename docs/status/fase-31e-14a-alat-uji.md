# 31e.14a alat uji classic vs lean
- Status: merge, PR #1218 (alat dan tes; model belum dijalankan)
- Diperbarui: 2026-12-30 00:10 WIB (sesi 952d29d3, claude-sonnet-5-6 high)
- Branch / worktree: alat-uji-lean di D:\Works-AI-Agent\alat-uji-lean
- Langkah terakhir selesai: alat dan tes (model tiruan) selesai; belum pernah dijalankan dengan model sungguhan
- Langkah berikutnya: pemilik menyetujui biaya 31e.14b
- Menunggu: keputusan pemilik (biaya 14b)
- Rencana disetujui: docs/design/rencana-agent-context.md §7, baris 31e.14
- Bahan: services/agent/evaluation/context_compare.py, context_compare_cases.jsonl, test_context_compare.py
- Aturan khusus alur: jangan menjalankan `--run` sebelum pemilik menyetujui biaya

## Cara pakai
Dari `services/agent`: `python evaluation/context_compare.py` (perkiraan saja). Berbayar: tambah `--run --max-calls N --max-usd X`,
dengan `GEMINI_API_KEY`, `ANTHROPIC_API_KEY` (dan `OPENAI_API_KEY` bila dipilih) serta `TAVILY_API_KEY` di lingkungan.
Catatan dan laporan: `evaluation/results/context-compare/` (tidak masuk git). Menjalankan ulang melanjutkan; batas berlaku kumulatif.

## Perkiraan biaya 14b (harga snapshot katalog repo; kasar, Tavily belum termasuk)
Per model: ~423 panggilan, ~8,5 juta token masuk, ~220 ribu token keluar (66 soal x 2 profil, juri dua urutan, 60 soal ingatan).

| Tingkat | Gemini | Anthropic | OpenAI (opsional) |
|---|---|---|---|
| kecil | gemini-3.1-flash-lite US$3,15 | claude-haiku-5-5 US$1,74 | gpt-6-luna US$1,74 |
| menengah | gemini-3.6-flash US$7,64 | claude-sonnet-5-5 US$18,99 | gpt-6.1-terra US$9,91 |
| besar | gemini-3.1-pro-preview US$19,38 | claude-opus-5-5 US$37,15 | gpt-6.2-sol US$18,99 |

Gemini + Anthropic (bawaan): ~US$88. Dengan OpenAI: ~US$119. Juri: gemini-3.5-flash (biayanya sudah termasuk).

## Yang belum bisa diukur
- Soal pemilihan panduan 31e.7c (200 pesan) belum ada. Taruh di `evaluation/guide_cases.jsonl` (skema sama, group `guide`).
  Selama belum ada, **tidak ada model yang bisa berstatus LULUS**.
- Model lokal: tidak diuji (laporan menulis "tidak terukur").
- 60 soal ingatan memakai penilai #1205 yang menyusun konteksnya sendiri, bukan prompt `lean` penuh.
- Pemeriksaan otomatis berbasis kata dan tool; soal tanpa pemeriksaan hanya dinilai juri.

## Catatan
- Temuan di luar irisan: `evaluation/style_bench.isolated_client()` gagal di main sekarang (`AttributeError`, menambal
  `main.dispatch_tool_call` yang sudah pindah ke `chat_pipeline`). Tidak diperbaiki di sini; alat ini memasang klien sendiri.
- Selama uji, tool berefek di komputer (shell, berkas, browser, MCP) dimatikan; hanya memori dan pengingat di database `:memory:`
  serta `web_search` yang jalan.
