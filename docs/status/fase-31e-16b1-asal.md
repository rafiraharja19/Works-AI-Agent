# 31e.16b1: tool dan skrip skill dari asal bukan pemilik, dan kabar yang didengar

**Keadaan (2026-12-30): dua perbaikan selesai; satu keputusan pemilik (`run_tool`, `run_skill_script`) menunggu jawaban. Bertanda 🔒: jangan merge tanpa persetujuan pemilik.**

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

## Keputusan yang menunggu

`run_tool` dan `run_skill_script` dari `webhook`/`email`. Diteruskan koordinator ke pemilik dengan saran A: tolak hanya yang punya jaringan atau
bisa menulis; jadwal tidak berubah. **Penolakan belum dipasang.** `test_origin_tools_31e16b1.py` berisi tes pilihan A yang masih merah (18 subtest,
semuanya `webhook`/`email`). Jangan buka PR sebelum jawaban datang: B mengubah tes, C membalikkannya ke perilaku sekarang.

## Verifikasi lokal

Putar ulang jawaban tersimpan tanpa model (soal belajar, embedding dimatikan): gerbang ini dan `origin/main` sama, penilaian 73/84, penyetelan
42/42, fakta hilang 0. Soal a23-a25 (penyetelan, tidak ikut 60 soal) belum punya jawaban model.

## Temuan `securitymaxxing:diff`

Tidak ada temuan baru dari perubahan ini. Satu temuan lama, ditelusuri di kode dan belum diuji, tidak diperbaiki di slice ini: giliran `email` atau
`webhook` yang berhenti di kartu lalu dijawab dari desktop dilanjutkan dengan kanal desktop (`channels.start_resume`), sehingga penolakan
`owner_only` dan `no_inbound` tidak berlaku lagi untuk sisa giliran itu.
