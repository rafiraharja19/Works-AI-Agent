# 31e.16b1: tool dan skrip skill dari asal bukan pemilik, dan kabar yang didengar

**Keadaan (2026-12-30): selesai di cabang ini, termasuk pilihan A dan larangan seluruh percakapan. Bertanda 🔒: jangan merge tanpa persetujuan pemilik.**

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

## Larangan berlaku untuk seluruh percakapan (keputusan koordinator 2026-12-30)

Perintah lama "pesan baru pemilik di percakapan yang sama dianggap dari pemilik" **dicabut**, dan rancangan 12 berkas tidak dipakai.
Percakapan yang dimulai webhook atau email berisi teks orang lain sejak awal, jadi semua gilirannya diperlakukan sama.

**Akibat untuk pemilik:** di percakapan yang dimulai dari email atau webhook, pesan pemilik sendiri dari desktop juga tidak bisa menyimpan
ingatan atau About me, mengusulkan, menghapus, atau menulis tool dan skill, atau menjalankan tool dan skrip yang memakai internet atau
menulis. Lakukan di chat baru. Yang tetap jalan hanya tindakan yang disetujui pemilik di kartu.

- `work_mode.origin_refusal` dipakai `tools_memory` dan `tools_skills`; `code_refusal` memakai penilaian asal yang sama.
- `tools_local._run_gated` membuka pengecualian hanya untuk tool dan argumen di kartu yang disetujui.
- `background._write_conversation`: hasil delegate latar mewarisi asal email atau webhook (sebelumnya percakapan barunya asal desktop).
- Retry langkah tool hanya memutar ulang tool berkas, shell, dan web (`tool_checkpoints.RETRYABLE`), tidak ada yang terbatas.
- Jadwal, Telegram, WhatsApp, dan chat biasa tidak berubah.
- Tes: `test_origin_continuation_31e16b1.py`, jeda dan lanjutan sungguhan (27 kegagalan sebelum perbaikan).

## `securitymaxxing:diff` atas perubahan ini

Aman di-merge dengan tindak lanjut; tidak ada temuan baru. Tidak ada route, secret, atau dependensi baru. Temuan lama (kartu dari email dijawab
dari desktop membuka `owner_only`) ditutup oleh perubahan di atas. Tindak lanjut tidak memblokir ada di bagian berikut.

## Ditutup 31e.16b2 (disetujui pemilik 2026-12-30, cabang `fase-31e-16b2-sisa`, 🔒)

1. Hasil `run_tool` disamarkan terhadap nilai secret yang diberikan ke alat itu (`secret_redaction.redact_values`, sama seperti skrip skill:
   mentah, URL-encoded, base64, JSON-escaped), di semua asal: hasil (termasuk kunci dict dan angka), `tool_error`, stderr `tool_failed`, dan audit.
   Penyamaran terjadi sebelum dipotong; potongan 300 karakter di dalam kontainer dipindah ke host.
2. Mesin CLI (`engine_turn.check_turn`) menolak percakapan yang dimulai email atau webhook di semua giliran (`engine_others_conversation`).

Batas yang tersisa:
- Penyamaran hanya mengenali bentuk di atas. Alat yang sengaja mengubah nilai (dipecah, dibalik, hex) masih bisa mengembalikannya.
- Berkas yang ditulis alat ke folder datanya (mount `rw`) tidak disamarkan. `run_tool` tidak mengembalikan berkas atau artefak.
- Jalur skrip skill (`skill_sandbox.run_script`) memotong di 20.000 karakter SEBELUM menyamarkan, jadi awalan secret bisa tersisa di batas itu.
  Tidak diubah di slice ini.

## Belum ditutup (keputusan pemilik)

1. Belajar otomatis (`chat_pipeline/turn/save.py`, `owner_turn`) hanya melihat giliran sekarang: giliran desktop di percakapan email
   masih bisa menghasilkan ingatan atau usulan dari pembelajaran sesudah giliran.

## Tool hanya-baca yang memegang secret

`code_refusal` tetap tidak menilai secret: tool tanpa jaringan dan mount `ro` masih bisa dijalankan dari email dan webhook, dan isi yang
dibaca dengan kuncinya bisa masuk ke balasan. Nilai kuncinya sendiri kini disamarkan (31e.16b2).
