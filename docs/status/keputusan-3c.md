# Keputusan 3c untuk ditinjau pemilik

Alur: [rencana-3c-jalur.md](../design/rencana-3c-jalur.md). Sesi menambah baris di sini setiap memilih opsi rekomendasi tanpa bertanya. Pemilik meninjau saat revisi akhir.

| Sub-fase | PR | Keputusan yang diambil | Opsi lain | Tangkapan layar | Tinjauan pemilik |
|---|---|---|---|---|---|
| L5.5 | 601 | "Send to main chat" di jendela OS mengembalikan tab ke panel dan memfokuskan jendela utama (tanpa mengisi composer main chat); serah-terima isi tab lewat localStorage, IPC L1.6 tidak diubah | Teruskan teks ke composer main chat (butuh `routes/chat.tsx`, jalur C) | `docs/status/uji-14b-l/l5-5/l5-5-light-jendela-terkirim.png` | |
| L6.2 | 602 | Banner offline (kartu merah mockup) tampil di atas sapaan landing, karena landing tanpa dock; di percakapan tetap strip dock. Percakapan kosong tetap memakai landing, tanpa teks EmptyState baru. | Tanpa banner di landing; banner global di root route | docs/status/uji-14b-l/l6-2/l6-2-light-4-banner-offline.png, l6-2-dark-4-banner-offline.png | |
| L3.7b | 599 | Filter tidak dibuat di Webhooks/Tool hooks: butuh teks kategori baru; hanya kolom cari. | Filter "Event" (Tool hooks), "Last result" (Webhooks) | `docs/status/uji-14b-l/l3-7b/` | |
| L3.14 | — | Navigasi antarkartu = tombol judul kartu yang ada, tanpa kartu terlipat; `aria-label` baru "On this pane"; Developer ditunda ke L4.5 (berkasnya jalur B); lencana Read only netral. | Kartu terlipat; daftar isi di kolom samping; ikut Developer sekarang | `docs/status/uji-14b-l/l3-14/` | |
| L4.4a | 603 | Antrean persetujuan (skill/tool/plugin) + form Install tetap di tab Installed sampai L4.4b memindahkannya ke Waiting | Tab Waiting diisi sekarang (di luar cakupan 4a) | `uji-14b-l/l4-4a/l4-4a-{light,dark}-installed.png` | |
| L4.4a | 603 | Cara masuk halaman = segmen "Skills & tools" di toolbar Knowledge (sesuai mockup); sidebar tidak diubah | Entri sidebar sendiri | `uji-14b-l/l4-4a/l4-4a-{light,dark}-tautan-knowledge-skills.png` | |
| L4.4a | 603 | `ListToolbar` (cari) dipakai; `ToolList` tidak (berbasis pilihan, tak cocok untuk daftar terpasang) | Memaksa ToolList dengan mode baca-saja | — | |
