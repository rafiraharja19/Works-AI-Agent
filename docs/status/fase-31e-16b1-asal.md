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
