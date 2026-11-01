# Audit ulang hasil 21.7 dan 21.8 (Opus, 2026-11-01)

Permintaan pemilik: audit pekerjaan 21.7 dan 21.8, catat kesalahan, dan jadikan catatan ini fase perbaikan berikutnya (21.9). Belum ada kode yang diubah oleh audit ini.

## Cakupan dan cara

- PR yang diperiksa (semua sudah di-merge ke `main`, `a21932f`): #177, #178, #179, #180, #181, #182, #183, #184, #185, #186, #187, #188, #189 (21.7-1 sampai 21.7-10) dan #191 (21.8). #190 hanya dokumen.
- Diff kode tanpa tes dan dokumen dibaca baris per baris (±3.100 baris). Setiap dugaan ditelusuri ke pemanggil dan jalur data di `main`; status di tabel menyebut apa yang sudah dibuktikan dari kode dan apa yang masih perlu probe.
- Tidak termasuk: evaluasi kualitas jawaban langsung (FINAL_EVALUATION, tetap di verifikasi rilis), UI di luar teks yang diubah 21.7/21.8, perilaku live WhatsApp (butuh nomor kedua).

## Temuan

Tingkat: **Sedang** = perilaku salah yang terlihat pengguna atau jaminan keamanan yang tertulis tetapi tidak ditegakkan; **Rendah** = kasus tepi, pesan menyesatkan, atau celah kecil.

| ID | Tingkat | Asal | Temuan | Bukti | Status |
|---|---|---|---|---|---|
| R-01 | Sedang (keamanan) | 21.8 | Shell dari WhatsApp tidak selalu lewat kartu. `permissions.decide` kini `ASK` untuk WhatsApp, lalu `tools_local.request_approval` menerapkan aturan **izinkan** milik pemilik (`approval_policy.evaluate`) dan **persetujuan pintar** (`smart_approval.SMART_TOOLS` memuat `run_shell`). Perintah yang cocok dengan aturan izinkan, atau yang dinilai berisiko rendah saat persetujuan pintar menyala, berjalan dari WhatsApp tanpa kartu. Ini bertentangan dengan keputusan pemilik ("lewat kartu persetujuan per aksi") dan dengan teks yang ditulis 21.8 di `tools_capabilities.RULES`, kartu Settings WhatsApp, `remote.md`, dan dokumen rencana. | `tools_local.py` `request_approval` (urutan: decide, evaluate, allow/session, smart); `approval_policy.evaluate` tidak melihat kanal | Terbukti dari kode |
| R-02 | Sedang | 21.7-10 | Rujukan `local://` sampai ke Gemini. Bila unggahan ke Gemini Files gagal (gangguan sesaat, kuota) untuk gambar/PDF/teks, `_upload_or_local_ref` mengembalikan `local://…`. Rujukan itu ikut `file_refs`; `providers/messages.py` membuat `file_part(ref.uri)` dan `providers/gemini.py` memanggil `types.Part.from_uri(file_uri="local://…")`. Saat model giliran itu Gemini (bawaan), API menolak dan pengguna mendapat galat provider umum, padahal sebelumnya mendapat 502 yang jelas ("Could not upload the file"). Isi berkas sebenarnya masih ada di memori (`_local_files`). | `chat_pipeline/files.py` `_upload_or_local_ref`; `providers/messages.py:110`; `providers/gemini.py:52` | Terbukti dari kode; perlu satu tes adapter Gemini |
| R-03 | Sedang | 21.7-4 (E-17) | Tombol "Read aloud" gagal untuk jawaban panjang. `TtsRequest.text` dibatasi `max_length=5000`, sedangkan UI mengirim seluruh teks pesan (`chat-actions.tsx` `speak` -> `fetchTtsAudio(plainCalcText(text))`, tanpa pemotongan). Jawaban di atas 5.000 karakter, yang umum untuk penjelasan mendalam, kini mendapat 422 dan toast "TTS failed". | `schemas.py` `TtsRequest`; `apps/ui/src/components/chat-actions.tsx` | Terbukti dari kode |
| R-04 | Rendah | 21.7-1 (A-L2-05) | `/compact` bisa diam-diam tidak bekerja. Penjaga `_refreshing` membuat `refresh_summary` mengembalikan `None` bila ringkasan latar sedang dibuat untuk percakapan yang sama; `compaction.run` menerjemahkan `None` menjadi `reason: "nothing_to_compact"`. Permintaan eksplisit pengguna dijawab "tidak ada yang perlu dipadatkan", padahal sebenarnya sedang sibuk. | `conversation_summary.refresh_summary`; `compaction.py` | Terbukti dari kode |
| R-05 | Rendah | 21.7-9 (AB-11-05) | Pemulihan backup ZIP bisa meninggalkan database dan `files/` tidak serasi. Urutannya: ekstrak ke folder tahap, `restore_database` (database sudah diganti), baru `_swap_files_dir`. Di Windows `os.replace` folder gagal bila ada berkas di dalamnya yang sedang terbuka (mis. pratinjau lampiran); database sudah baru tetapi berkas masih lama. Catatan 21.7-9 "ekstraksi gagal = data lama utuh" hanya benar untuk ekstraksi, bukan untuk penukaran folder. | `store/bundle.py` `restore_bundle`, `_swap_files_dir` | Terbukti dari kode; kegagalan `os.replace` perlu probe Windows |
| R-06 | Rendah | 21.7-9 (G-08) | Edit/ulang pesan sesaat setelah Stop bisa ditolak 409. `DELETE …/messages` menolak bila `ai_status == "generating"`, tetapi status `idle` dipasang lewat executor setelah pembatalan (`_schedule_stream_idle`), dan status `generating` sisa proses mati baru dibersihkan `reset_stale_ai_status` setelah 15 menit. UI (`chat-store.ts` edit/retry) menampilkan "edit delete failed". Pemeriksaan yang lebih tepat: apakah ada run hidup untuk percakapan itu di `layer.runs`. | `routers/conversations.py` `delete_messages_from`; `chat_pipeline/stream_response.py` `_schedule_stream_idle` | Perlu probe UI (urutan Stop lalu Edit) |
| R-07 | Rendah | 21.8 | Keluarga shell kini terbuka dari WhatsApp tanpa kartu: `process_manage` (bertingkat `read`, termasuk `stop`) dan `read_shell_output` tidak lagi ditolak `_shell_family_denied`. `process_manage` dibatasi ke proses percakapan itu (`visible_to`), jadi wajar; `read_shell_output` tidak dibatasi per percakapan (hanya butuh id output yang valid). Sama dengan Telegram ber-`WORKS_TELEGRAM_EXEC`, tetapi tidak disebut di keputusan 21.8. | `tools_local.py` `_shell_family_denied`, `_read_shell_output`, `_process_manage` | Terbukti dari kode; dampak kecil karena id harus diketahui |

### Diterima, tidak diperbaiki (dicatat supaya tidak diaudit ulang)

- 21.7-3b: kuota harian diperiksa sebelum panggilan dan dihitung sesudah berhasil, jadi giliran paralel bisa melewati batas paling banyak sejumlah giliran yang berjalan bersamaan. Disebut terang di docstring `_check_quota`; harga yang wajar untuk tidak menghabiskan kuota pada percobaan gagal.
- 21.7-2: `_write_blob` memeriksa `exists()` lalu `os.replace`, sehingga jaminan "tidak menimpa" tidak atomik lagi. Jalur blob memakai uuid baru, jadi tabrakan praktis mustahil.
- 21.7-4b: pemeriksaan `page_changed` di `vault_fill` masih punya jendela kecil antara pemeriksaan dan pengetikan. Mengecilkan risiko B-F13, tidak menghilangkannya; menutup penuh butuh dukungan di server browser.
- 21.7-10: `_local_files` menyimpan sampai 12 berkas x 8 MB (±96 MB) di memori proses, termasuk dari percakapan incognito. Hanya di memori dan hilang saat restart; batasnya bisa diturunkan bila perlu.
- 21.7-7: `task_id` diwarisi lintas kartu, jadi penghitung per tugas (memory_save, TTS, skill, subagen) berlanjut sepanjang rangkaian kartu dan audit sesudah kartu tercatat dengan id tugas asal. Itu memang tujuan AB-07-14.

### Yang diperiksa dan tidak bermasalah

21.7-1 (auto-approve status, retensi, usage stream, env_refs, G-18), 21.7-2/2b (audit `record_quietly`, URI `mode=ro`, kunci kuota, kunci checkpoint, kunci pemulihan, `outside_access` tertutup saat rusak, lease kedaluwarsa pada hapus kartu), 21.7-3/3b (contextvars executor, kunci `key_pool`, klien httpx bersama yang tidak pernah ditutup adapter), 21.7-5/5b (pola bahasa), 21.7-6 (komentar migrasi 0027 aman: runner migrasi tidak memakai checksum), 21.7-7 (cek percakapan `open_file` berlaku karena jalur desktop juga mengisi `run_context.conversation_id`; API belajar mengembalikan `mode`), 21.7-8, dan sisa 21.7-9/10 (heartbeat lease, `expire_due`, anchor side chat, start/stop terjaga). Alur kartu angka WhatsApp 21.8 (masa berlaku, satu kartu per nomor, `pending_id` server) sesuai keputusan.

## Fase perbaikan 21.9 (usulan)

Satu cabang `fase-21-9-perbaikan-audit-ulang` (boleh dipecah dua bila R-02 ternyata besar). Aturan sama dengan 21.x: tes dulu per ID, dokumen di commit yang sama, suite penuh 0 gagal, PR, CI hijau, merge.

| Butir | Perbaikan | Tes |
|---|---|---|
| R-01 | Di `request_approval`: untuk kanal `whatsapp` dan tool bertingkat `exec`, verdict `allow`/`session` dan persetujuan pintar diabaikan, selalu kartu (blocklist dan aturan tolak tetap menang). Teks kapabilitas, kartu Settings, `remote.md` dibiarkan karena kini benar. | aturan izinkan `run_shell` + kanal WhatsApp = kartu; persetujuan pintar menyala + WhatsApp = kartu; desktop tidak berubah |
| R-02 | Adapter Gemini mengganti part `file` ber-URI `local://` dengan `Part.from_bytes` dari `local_replacement` (gambar/PDF) atau teks; bila isinya sudah tidak diingat, catatan "tidak terbaca" seperti adapter lain. | `local://` gambar -> inline bytes; `local://` tak dikenal -> teks catatan, bukan `from_uri` |
| R-03 | Backend tidak menolak teks panjang: potong ke batas (mis. 5.000 karakter pada batas kalimat) dan beri tahu UI lewat header, atau UI memotong sebelum mengirim. Usulan: potong di backend supaya klien lain juga aman. | teks 8.000 karakter -> 200 audio dari bagian awal; teks kosong tetap 422/502 |
| R-04 | `refresh_summary` membedakan "sedang sibuk" dari "tidak ada yang dipadatkan" (mis. hasil khusus), dan `compaction.run` mengembalikan `reason: "busy"` sehingga `/compact` menjawab "sedang dibuat, coba lagi sebentar". | dua pembuat serentak: yang kedua `busy` |
| R-05 | Tukar `files/` dulu, baru database; bila `restore_database` gagal, kembalikan folder lama. Atau bila penukaran gagal sesudah database diganti, pulihkan database dari salinan pengaman `db-safety.db`. | `os.replace` dipaksa gagal -> database dan berkas tetap pasangan lama |
| R-06 | Ganti pemeriksaan `ai_status` dengan "ada run hidup untuk percakapan ini" (`layer.runs`), atau tunggu singkat run berhenti. Verifikasi dulu urutan Stop -> Edit di UI. | run berhenti tetapi status masih `generating` -> hapus diizinkan; run hidup -> 409 |
| R-07 | Keputusan pemilik: `read_shell_output` dibatasi ke output dari percakapan yang sama (berlaku semua kanal), atau dibiarkan. Usulan: batasi. | id output percakapan lain -> `output_not_found` |

Urutan usulan: R-01 lebih dulu (jaminan keamanan yang sudah diumumkan di UI), lalu R-02 dan R-03 (terlihat pengguna), lalu sisanya. Keputusan yang perlu dari pemilik sebelum mulai: R-07 (batasi atau biarkan). R-01 cukup mengikuti keputusan 21.8 yang sudah ada.
