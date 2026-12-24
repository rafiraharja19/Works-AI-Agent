# Status: 31c.4 Gaya jawaban (Ringkas, Seimbang, Lengkap)

- Status: kode selesai, PR menunggu CI dan tinjauan. JANGAN merge tanpa persetujuan.
- Diperbarui: 2026-12-24
- Branch / worktree: `fase-31c-4-gaya-jawaban` · `D:\Works-AI-Agent\fase-31c-4-gaya-jawaban`
- Langkah terakhir selesai: resolver, blok profil, teks Settings > Chat, pengukuran.
- Langkah berikutnya: tinjau PR.
- Menunggu: persetujuan pemilik.
- Rencana disetujui: `docs/design/adr-31c-konteks-prompt.md` §2.4.

## Yang dikerjakan

- Satu resolver: `services/agent/response_profile.py` (`resolve_answer_style`). Urutan: permintaan di pesan, gaya Bot, gaya Team (`balanced` = ikuti), "Answer length", lalu Seimbang.
- Pemetaan: `terse`/`brief` = Ringkas, `standard`/kosong = Seimbang, `detailed` = Lengkap.
- Blok "ANSWER STYLE" untuk Ringkas dan Seimbang ada di bagian stabil prompt, setelah preferensi akun. Lengkap tidak menambah apa pun, jadi prompt-nya sama persis dengan perilaku lama.
- Aturan "anggap pemula" hanya tersisa di Lengkap. Teksnya tidak dipindah ke lapisan 6; dibuang dari prompt Ringkas/Seimbang agar Lengkap tetap identik.
- Topik berisiko tinggi tidak memakai profil.
- UI: hanya teks penjelas "Answer length"; tetap 4 pilihan. Tidak ada screenshot atau uji Electron (perubahan teks saja).

## Panjang prompt sistem

Diukur offline, `estimate_tokens` (sekitar 3,5 karakter per token), tanpa panggilan model. Kolom Lengkap = perilaku lama.

| Jalur | Pesan | Lengkap | Seimbang | Ringkas |
|---|---|---|---|---|
| rich | Halo, apa kabar? | 5348 | 5438 | 5416 |
| rich | Jelaskan apa itu DNS | 7333 | 7303 | 5383 |
| legacy | Halo, apa kabar? | 15443 | 15157 | 15135 |
| legacy | Jelaskan apa itu DNS | 15841 | 15555 | 15533 |

## Batas yang diketahui

- Mutu jawaban belum diukur dengan model nyata.
- Permintaan "singkat" atau "rinci" di pesan mengubah bagian stabil, jadi giliran itu tidak kena cache prompt.
- `context_usage.py` memperkirakan prompt tanpa profil; selisihnya paling banyak sekitar 2000 token.

## Verifikasi lokal

- Backend terkait (44 modul): 641 tes, 638 lulus. Dua gagal karena runner saya mematikan logging (`assertLogs`); keduanya lulus saat diulang dengan logging aktif.
- Satu lagi, `test_stream_offload` (pembatalan stream), gagal tiga kali saat mesin sibuk. Sesudahnya lulus 3/3, sama dengan `HEAD` tanpa perubahan (3/3). Tergantung waktu; pantau di CI.
- Vitest `chat-section` dan `text-sweep`: 13/13. Typecheck: bersih. ESLint: 0 galat, 91 peringatan lama.
