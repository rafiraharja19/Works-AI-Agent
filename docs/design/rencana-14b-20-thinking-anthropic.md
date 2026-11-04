# 14b.20 Thinking Anthropic untuk kartu reasoning (menyelesaikan N14b-19)

Rencana implementasi. Asal: temuan **N14b-19** di `docs/status/komparasi/14b-B4.md` (baris 13). Pemilik 2026-11-04 memutuskan melewatinya dulu (`rencana-14b.md:371`); dokumen ini menyiapkan rencananya agar bisa dikerjakan kapan pun diputuskan. Belum ada kode yang diubah.

## 1. Status tiga temuan B4 (dicek pada `origin/main` setelah PR 229)
| Temuan | Status | Bukti |
|---|---|---|
| N14b-18 fase goal `judging`/`continue` setelah stream tutup | **Selesai (PR 229).** Backend memang tidak mengirim frame; UI memolling `GET …/goal` tiap 1,5 dtk saat `working`/`judging`, dan `syncGoalPhase` menyamakan pembatas Agentic Activity dengan hasil polling | `chat-store.ts:543`, `chat-goal-bar.test.tsx:66`, `chat-store-goal-sync.test.ts`, `test_goal.py:240` |
| N14b-20 tes `partial_text` | **Selesai (PR 229)** | `test_partial_text_pause.py` |
| N14b-4 frame `learning_update` | **Selesai (PR 229)** | `learning_turn.update_frame`, `status/fase-14b.md:7` |
| **N14b-19 thinking Anthropic** | **Terbuka, dilewati dulu** | dokumen ini |

## 2. Masalah dalam bahasa tampilan
Kartu "Thinking" di Agentic Activity hanya muncul bila penyedia mengirim ringkasan pikiran. Gemini 2.5 ke atas sudah diminta (`providers/gemini.py:129`). Anthropic belum: adapter hanya membaca `thinking_delta` (`providers/anthropic.py:189`), tetapi `_body` (baris 102-108) tidak pernah mengirim parameter `thinking`. Jadi bila pengguna memilih Claude, kartu itu tidak pernah tampil, tanpa galat apa pun.

## 3. Keadaan kode
- `TurnRequest.include_thoughts` sudah ada (`providers/base.py:28`); `gemini_client.reasoning_enabled()` membaca saklar `WORKS_REASONING` (bawaan hidup) dan mengisi `include_thoughts` (`gemini_client.py:805`).
- `Delta(thought=...)` sudah dipakai jalur Gemini sampai frame `reasoning` dan `messages.reasoning` (migrasi 0068).
- `to_anthropic_messages` (`providers/anthropic.py:39`) hanya menangani blok `text`, `inline`, `file`, `tool_call`, `tool_result`. **Tidak ada blok `thinking`.**
- `providers/messages.py` memiliki `provider_data` (representasi asli provider, mis. `thought_signature` Gemini) yang bisa dipakai untuk membawa blok thinking Anthropic bolak-balik.
- Pemaksaan keluaran terstruktur lewat `tool_choice` pada `respond_json` (`STRUCTURED_TOOL`).

## 4. Aturan API Anthropic yang harus dipatuhi (diverifikasi pelaksana ke dokumentasi saat mengerjakan)
Ditulis dari pengetahuan umum tentang API; **periksa ke dokumentasi terbaru dan model yang dipakai sebelum mengkode**, terutama bila model terbaru memakai mode thinking yang berbeda.
1. Permintaan aktif lewat `"thinking": {"type": "enabled", "budget_tokens": N}`; `budget_tokens` minimal 1024 dan harus lebih kecil dari `max_tokens`.
2. Saat thinking aktif, `temperature` dan `top_p` dibatasi; adapter jangan mengirimnya.
3. `tool_choice` yang memaksa satu tool tidak dapat digabung dengan thinking. Permintaan terstruktur (`respond_json`) harus **tanpa thinking**.
4. Pada giliran tool use, blok `thinking` (beserta `signature`) dari jawaban asisten harus dikirim ulang apa adanya di giliran berikutnya, bila tidak API menolak. Ada juga blok `redacted_thinking` yang harus ikut dikembalikan.
5. Aliran stream: `content_block_start` bertipe `thinking`, lalu `thinking_delta`, lalu `signature_delta`.
6. Tidak semua model mendukung; model yang tidak mendukung bisa menolak permintaan.

## 5. Irisan

### 20a Permintaan dan pembacaan
| Perubahan | Berkas | Tes |
|---|---|---|
| Pemeriksa dukungan model (`supports_thinking(model)`, daftar awalan model yang mendukung, dapat diubah lewat konfigurasi; tidak dikenal → tidak diminta) | `providers/anthropic.py` | Model dikenal/tidak dikenal |
| `_body`: bila `include_thoughts` dan model mendukung dan permintaan **bukan** terstruktur: kirim `thinking` dengan anggaran (bawaan 2048, naikkan `max_tokens` bila perlu agar anggaran < `max_tokens`), jangan kirim `temperature`/`top_p` | `providers/anthropic.py` | Badan permintaan: ada `thinking` hanya pada kasus yang benar; tidak ada pada permintaan terstruktur; `max_tokens` > anggaran |
| Stream: tangkap `thinking`/`redacted_thinking` dan `signature_delta` per blok; `thinking_delta` tetap menjadi `Delta(thought=…)` | `providers/anthropic.py` | Aliran palsu berisi thinking + signature + teks + tool use: urutan Delta benar |
| Saklar `WORKS_REASONING` yang sama dengan Gemini berlaku (mati → tidak ada `thinking` di permintaan) | `gemini_client.py` / jalur umum | Saklar mati |

### 20b Dikirim ulang di giliran tool use
| Perubahan | Berkas | Tes |
|---|---|---|
| Simpan blok thinking asli (isi, `signature`, atau data `redacted`) lewat `provider_data` pada bagian asisten | `providers/anthropic.py`, `providers/messages.py` | Round-trip: giliran tool use mengirim blok thinking yang sama di permintaan berikutnya, tepat sebelum `tool_use` |
| `to_anthropic_messages`: keluarkan blok `thinking`/`redacted_thinking` di depan blok lain dalam pesan asisten bila ada | `providers/anthropic.py` | Urutan blok; pesan tanpa thinking tidak berubah |
| Pesan yang dimuat dari riwayat (tanpa `provider_data`) tidak diberi blok thinking | — | Riwayat lama tetap valid |

### 20c Uji nyata dan dokumen
| Perubahan | Tes |
|---|---|
| Skrip manual `scripts/manual/uji_thinking_anthropic.py` memakai kunci Anthropic dari aplikasi (izin pemilik diperlukan, seperti uji B3): satu pertanyaan tanpa tool → frame `reasoning` muncul; satu giliran dengan tool use → tidak ditolak API; permintaan terstruktur → berjalan tanpa thinking | Laporan hasil di `docs/status/` |
| Kartu "Thinking" tampil di UI Electron nyata dengan model Claude, terang dan gelap | Tangkapan layar |
| Dokumen: `database.md`/`api-endpoints.md` bila kontrak berubah; `rencana-14b.md` (catatan N14b-19 ditutup, baris 14b.20); `status/fase-14b.md`; laporan `komparasi/14b-B4.md` baris 13 | — |

## 6. Pengerjaan
Satu cabang `fase-14b-20-thinking-anthropic` dari `origin/main`, satu PR. Backend saja (UI sudah menampilkan kartu dari frame `reasoning`). Tes: `cd services/agent && WORKS_DATA_DIR="$(mktemp -d)" D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe run_offline_tests.py` penuh, 0 gagal. Commit dengan `git -c user.name="RAFI RAHARJA" commit`. Dikerjakan di Sonnet. Berhenti di PR untuk tinjauan pemilik; merge hanya dengan izin dan CI hijau.

## 7. Risiko
- **Round-trip blok thinking** adalah bagian paling rawan; salah urutan atau `signature` hilang membuat API menolak giliran tool use. Karena itu 20b punya tes khusus dan uji nyata di 20c.
- **Biaya token:** thinking menambah token keluaran. Anggaran bawaan kecil (2048), saklar `WORKS_REASONING` mematikannya, dan telemetri pemakaian sudah mencatat token keluaran.
- **Parameter model berbeda** untuk model terbaru; daftar dukungan harus diperbarui bila Anthropic mengubah mode.
- Alternatif bila pemilik tidak memakai Claude sebagai penyedia utama: **tidak dikerjakan**, dan hapus janji "Anthropic" dari rencana B4c supaya dokumen sesuai kenyataan (pekerjaan dua baris di `rencana-14b.md`).

## 8. Selesai bila
- Dengan model Claude yang mendukung, frame `reasoning` dan kartu Thinking muncul; model yang tidak mendukung atau permintaan terstruktur tidak diberi `thinking` dan tidak ditolak.
- Giliran tool use dengan thinking lolos di API nyata.
- Semua tes backend lulus; N14b-19 ditutup di rencana, status, dan laporan B4.
