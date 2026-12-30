# 31e.16b1: tool dan skrip skill dari asal bukan pemilik, dan kabar yang didengar

**Keadaan (2026-12-30): selesai di cabang ini, termasuk keputusan pemilik (pilihan A). Bertanda 🔒: jangan merge tanpa persetujuan pemilik.**

Cabang `fase-31e-16b1-asal`. Dispatch `task_a44a1e4fb64c`.

## Asal bukan pemilik: hasil pemeriksaan (sebelum perbaikan)

Diperiksa untuk `desktop`, `scheduler`, `webhook`, `email` di Manual, Auto, dan Full access (`test_origin_tools_31e16b1.py`).

| Tool | Kartu | Pembatas |
|---|---|---|
| `create_tool`, `update_tool` | tidak ada | hanya menulis permintaan yang menunggu persetujuan pemilik; `propose_skill` dan kawannya sudah ditolak, yang ini tidak |
| `run_tool` | tidak ada di semua asal dan mode | versi aktif yang disetujui, Docker, daftar host yang disetujui, folder data tool |
| `run_skill_script` | tidak ada di semua asal dan mode | Docker, skill hanya-baca; jaringan dan secret hanya untuk item katalog yang disetujui |
| `report_skill_outcome` | tidak ada | hanya menaikkan penghitung sukses/gagal; tidak memengaruhi perilaku |

`email` ditolak menjalankan shell oleh `permissions.decide`, tetapi `run_tool` dan `run_skill_script` tidak lewat gerbang itu. `webhook` dan `email`
tidak pernah mendapat Full access, jadi `tools_local.tainted_code_refusal` tidak pernah menyala untuk mereka: isi yang disusupkan bisa memilih
argumen untuk tool yang punya jaringan atau folder tulis, sedangkan giliran Full access pemilik sendiri yang tercemar ditolak.

## Perubahan

1. `create_tool` dan `update_tool`: tanda `no_inbound`, ditolak (`untrusted_origin`) untuk `webhook` dan `email`. Jadwal tidak berubah.
   Matriks izin 31e.3 tidak berubah (penolakan ada di dalam dispatcher).
2. `report_skill_outcome`: dibiarkan.
3. Kabar yang didengar: `agent_memory._HEARSAY`. Kalimat yang memuat penanda kabar ("dengar", "lihat", "kayaknya", "heard", ...) tidak
   mengganti ingatan secara otomatis; hasilnya kartu. Kata yang memang ada di ingatan lama dikecualikan. Batas: kabar tanpa penanda masih lolos
   ("aku dapat info Budi ..."); kalimat tentang pemilik yang memuat penanda ("I saw ...") menjadi kartu.
   Aturan struktur (kata sesudah "aku" harus dari ingatan) dicoba dan dibuang: merusak kalimat sah soal c05 dan n01.

## Keputusan pemilik 2026-12-30: pilihan A

Dari email dan webhook, alat buatan agen dan skrip skill yang memakai internet atau bisa menulis ditolak; yang hanya menghitung atau membaca tetap
jalan. Jadwal tidak berubah. Bila kemampuan tidak bisa dipastikan, tolak.

- Penolakan di lapisan sandbox (`tools_local.code_refusal`, dipanggil `tool_runtime.run` dan `skill_sandbox.run_script`), jadi berlaku untuk
  `run_tool` langsung, lewat `use_tool`, dan dari subagen. `dispatch_action` hanya meneruskan tool MCP, tidak bisa mencapai keduanya.
- Yang dinilai adalah setelan sandbox: `network` atau mount yang bukan persis `ro` pada manifest yang disetujui; host yang benar-benar dibuka
  untuk skrip skill. Manifest yang bentuknya tidak sah sudah ditolak `tool_runtime.unsupported`. Deskripsi tool tidak dipakai.
- Asal dinilai `work_mode.opened_by_others`: kanal giliran atau `origin_channel` percakapan, jadi lanjutan dari desktop tetap ditolak. Pemilik
  menjalankannya dari chat baru. `create_tool` dan `update_tool` memakai penilaian yang sama.
- Ditolak dengan `untrusted_origin` yang menjelaskan alasannya, dan dicatat di audit (`blocked`, `source: inbound_origin`).
- Risiko yang tersisa (diterima oleh pilihan A): tool hanya-baca yang memegang secret atau membaca folder datanya tetap bisa dijalankan dari
  email, dan keluarannya bisa masuk ke balasan.

## Verifikasi lokal

Putar ulang jawaban tersimpan tanpa model (soal belajar, embedding dimatikan): gerbang ini dan `origin/main` sama, penilaian 73/84, penyetelan
42/42, fakta hilang 0. Soal a23-a25 (penyetelan, tidak ikut 60 soal) belum punya jawaban model.

## Temuan `securitymaxxing:diff`

Tidak ada temuan baru dari perubahan ini. Satu temuan lama, ditelusuri di kode, **masih terbuka untuk `owner_only`** (di luar slice ini): giliran
`email` atau `webhook` yang berhenti di kartu lalu dijawab dari desktop dilanjutkan dengan kanal desktop (`channels.start_resume`), sehingga
penolakan `owner_only` (termasuk `delete_skill`, `delete_tool`) tidak berlaku lagi untuk sisa giliran itu. Penolakan slice ini tidak terkena
karena membaca asal percakapan.

## Serah terima (2026-12-30, batas 3 compact tercapai)

**Belum dikerjakan. Jangan merge PR #1236 sebelum bagian ini diputuskan.** Kode di `71ea1a610` tidak berubah (`ci-ok` hijau);
hanya catatan ini yang ditambahkan.

Perintah koordinator (msg_326ec14b6308), bagian dari keputusan pemilik, di PR yang sama:

- Tes merah dulu: giliran `email` dan `webhook` dijeda di kartu, dijawab dari desktop, lalu mencoba `delete_skill`, `delete_tool`,
  `memory_save`, dan tool atau skrip yang memakai internet atau menulis.
- Asal giliran disimpan di state kartu dan dipakai lagi saat dilanjutkan, seperti `context_profile` (`pending_tool_calls`, `resume_guard`).
- Jawaban kartu menyetujui satu tindakan itu saja; tindakan yang disetujui tetap jalan.
- Kartu lama tanpa catatan asal: pilih yang aman bila asal bisa diketahui dari percakapan atau kanalnya.
- **Pesan baru pemilik di percakapan yang sama dianggap dari pemilik.**
- Periksa juga lanjutan `ask_user_question`, Retry, dan pekerjaan yang dilanjutkan setelah aplikasi dibuka ulang.
- Bila melebar lebih dari sekitar 5 berkas produksi, berhenti dan tanya.

Bentrok dengan kode sekarang: `work_mode.opened_by_others` menolak berdasarkan asal percakapan, jadi pesan baru pemilik di percakapan
email ikut ditolak. Harus diganti dengan asal giliran.

Rancangan (belum diuji):

- `run_context.ORIGIN_KEY` di `outcome` dan state kartu, `turn_channel()` = asal yang dipulihkan atau kanal; `current_origin()` memakainya.
  `RunContext.channel` tidak diubah, supaya izin dan tindakan yang disetujui tetap jalan.
- Penolakan `code_refusal` dan `no_inbound` memakai `turn_channel()`; `opened_by_others` dibuang, `_from_others` kembali seperti semula.

Jalur yang terkena, sekitar 12 berkas produksi (lebih dari batas 5):

| Berkas | Alasan |
|---|---|
| `run_context.py` | kunci dan `turn_channel()` |
| `work_mode.py`, `tools_local.py`, `tools_skills.py` | penolakan per giliran |
| `pending_tool_calls.py`, `resume_guard.py` | simpan dan validasi di state kartu |
| `chat_pipeline/turn/resume_card.py` | pulihkan saat kartu dan pertanyaan dijawab; kartu lama memakai `origin_channel` |
| `chat_pipeline/turn/resume_loop.py`, `chat_pipeline/stream_response.py`, `scheduler.py` | lanjutan otomatis (selamat dari restart) berjalan sebagai kanal `scheduler` |
| `subagents.py` | teruskan kunci ke subagen |
| `chat_pipeline/finalize.py` | Retry langkah tool memakai kanal tercatat (`channel="desktop"` sesudah kartu) |

Belum diperiksa: apakah `code_refusal` memblokir tindakan yang baru disetujui di kartu; Regenerate (kirim ulang pesan asal email sebagai
giliran desktop baru); `conversations.py` yang memakai `current_origin_channel()`. Tes lanjutan di `test_origin_tools_31e16b1.py` masih
menirukan lanjutan dengan `dataclasses.replace`; ganti dengan jeda dan lanjutan sungguhan. Contoh: `test_resume_parity.py`,
`test_auto_continue.py`, `test_tool_retry.py`.
