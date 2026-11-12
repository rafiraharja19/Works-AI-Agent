# Spesifikasi: Kartu Keputusan (Decision Card)

> **Catatan sumber.** Dokumen ini disusun dari screenshot sesi agen dan definisi alat pertanyaan pengguna (AskUserQuestion). Bagian bertanda **(perkiraan)** adalah dugaan tentang implementasi claude.ai yang tidak bisa diverifikasi. Nilai visual berupa angka adalah **spesifikasi rekomendasi** untuk tiruan, bukan nilai resmi produk asli.

---

## 1. Nama

| Jenis | Nama |
|---|---|
| Nama utama yang digunakan dalam dokumen ini | **Kartu Keputusan (Decision Card)** |
| Nama alternatif | Kartu pertanyaan, kartu konfirmasi, kartu tindakan cepat (quick action card) |
| Nama teknis di sisi alat | AskUserQuestion (pertanyaan pilihan), approval gate (gerbang persetujuan) |
| Nama pola desain | Human-in-the-loop prompt, titik henti keputusan (decision gate) |

Catatan: nama resmi yang dipakai produk claude.ai tidak diketahui. Nama di atas adalah istilah deskriptif.

---

## 2. Fungsi

Kartu keputusan membuat agen **berhenti dan menunggu keputusan manusia** sebelum melanjutkan pekerjaan.

Fungsi utamanya:

1. **Meminta persetujuan** untuk aksi yang sulit dibatalkan, misalnya merge ke branch utama, deploy, atau menghapus data.
2. **Meminta klarifikasi** ketika ada beberapa pendekatan yang masuk akal dan agen tidak boleh menebak.
3. **Menjaga kendali pengguna** atas keputusan yang berdampak besar, sambil membiarkan agen mengerjakan sisanya sendiri.

Yang bukan fungsinya:

- Kartu ini bukan log aktivitas. Log aktivitas dijelaskan di `agentic-activity-stream.md`.
- Kartu ini bukan formulir panjang. Satu kartu idealnya berisi satu keputusan.

---

## 3. Arsitektur

### 3.1 Diagram alur

```
 Agen (model)
    │  memanggil alat: ask_decision { question, options, … }
    ▼
 Runtime agen ── menahan giliran (turn) ──▶ Event log: decision_request
    │                                            │
    │                                            ▼ SSE / WebSocket
    │                                     Client store (reducer)
    │                                            │
    │                                            ▼
    │                                     Renderer: DecisionCard
    │                                            │
    │                                 klik / Ctrl+⏎ / ketik jawaban
    │                                            │
    │                                            ▼ POST /decisions
    │◀──── hasil alat (tool_result) ◀── Runtime: validasi jawaban
    ▼
 Agen melanjutkan atau berhenti
```

### 3.2 Komponen

| Komponen | Tanggung jawab |
|---|---|
| **Pemicu (trigger)** | Model memutuskan memanggil alat keputusan, atau aturan dari pengguna memaksanya. |
| **Runtime** | Menahan giliran sampai ada jawaban atau batas waktu. Memvalidasi jawaban. |
| **Event log** | Menyimpan event `decision_request` dan `decision_answer` dengan nomor urut (`seq`). |
| **Transport** | SSE untuk server ke klien. POST untuk jawaban dari klien. |
| **Client store** | Menyimpan status kartu: aktif, terjawab, kedaluwarsa, dibatalkan. |
| **Renderer** | Menampilkan kartu dan menangani interaksi. |
| **Pengirim jawaban** | Mengirim POST dengan `id` kartu dan jawaban. Menangani kegagalan jaringan. |

### 3.3 Skema event (usulan)

```ts
type DecisionRequest = {
  seq: number;
  type: "decision_request";
  id: string;                 // ID kartu, dipakai untuk mencocokkan jawaban
  kind: "confirm" | "choice" | "clarify";
  header?: string;            // label pendek di atas pertanyaan
  question: string;           // teks pertanyaan utama
  context?: string;           // ringkasan status sebelum pertanyaan
  options: {
    id: string;
    label: string;            // teks tombol
    description?: string;     // penjelasan konsekuensi
    tone?: "primary" | "danger" | "neutral";
  }[];
  allowCustom: boolean;       // tampilkan kolom "Lainnya"
  multiSelect: boolean;       // izinkan pilihan ganda
  timeoutMs?: number;         // batas waktu menunggu
  shortcut?: { optionId: string; keys: "Ctrl+Enter" }; // pintasan opsi utama
};

type DecisionAnswer = {
  seq: number;
  type: "decision_answer";
  id: string;                 // sama dengan id kartu
  optionIds: string[];        // opsi yang dipilih
  customText?: string;        // isi kolom "Lainnya"
  decidedBy: "user" | "timeout" | "cancelled";
};
```

Aturan skema:

- `options` berisi 1 sampai 4 pilihan. Untuk `kind: "confirm"`, cukup 2 pilihan (misalnya Ya dan Tidak).
- `allowCustom` menentukan apakah kolom teks bebas tampil. Jika `true`, sistem menambahkan opsi "Lainnya" secara otomatis dan pilihan dari agen tidak boleh berisi opsi "Lainnya".
- `shortcut` menandai opsi utama yang bisa dipicu dari keyboard.

### 3.4 Keadaan (state)

```
 aktif ──klik opsi──────────▶ terjawab
   │
   ├──batas waktu────────────▶ kedaluwarsa
   │
   └──pengguna menghentikan──▶ dibatalkan
```

| Keadaan | Arti | Kartu | Agen |
|---|---|---|---|
| `aktif` | Menunggu jawaban | Tombol bisa diklik | Berhenti, indikator "Menunggu Anda" |
| `terjawab` | Jawaban diterima | Tombol nonaktif, opsi terpilih ditandai | Lanjut |
| `kedaluwarsa` | Batas waktu terlewati | Tombol nonaktif, label "Tidak dijawab" | Mengambil jalur aman dan melaporkan |
| `dibatalkan` | Giliran dihentikan | Tombol nonaktif, label "Dibatalkan" | Berhenti |

---

## 4. Visual

### 4.1 Struktur (dari atas ke bawah)

```
┌──────────────────────────────────────────────────────────────┐
│ Ringkasan status (teks abu-abu, bisa beberapa paragraf)       │
│                                                              │
│ ┌──────────────────────────────────────────────────────────┐ │
│ │ [Header kecil]                                            │ │
│ │ Merge PR 176 sekarang?                       (tebal)      │ │
│ │ Penjelasan konsekuensi (opsional, abu-abu)                │ │
│ │                                                          │ │
│ │ ┌───────────────────────┐  ┌──────────┐                  │ │
│ │ │ Merge     Ctrl  ⏎     │  │ Tunda    │                  │ │
│ │ └───────────────────────┘  └──────────┘                  │ │
│ │ [ Lainnya: ketik jawaban…                          ]     │ │
│ └──────────────────────────────────────────────────────────┘ │
│                                                              │
│ ⧉  ⑂  📌  🔊          1 minute ago                            │
└──────────────────────────────────────────────────────────────┘
```

### 4.2 Ukuran dan jarak (rekomendasi)

- Lebar kartu: mengikuti kolom percakapan, maksimum 680 px.
- Radius sudut: 12 px.
- Padding dalam kartu: 16 px.
- Jarak antara ringkasan status dan kartu: 12 px.
- Jarak antar tombol: 8 px.
- Tinggi tombol: 36 px. Lebar minimum: 96 px.
- Jarak antara kartu dan bar aksi pesan: 8 px.

### 4.3 Tipografi

| Elemen | Ukuran | Berat | Warna (mode gelap) |
|---|---|---|---|
| Ringkasan status | 15 px | 400 | `#9a9a9a` |
| Header kecil | 12 px, huruf kapital | 600 | `#8a8a8a` |
| Pertanyaan | 16 px | 600 | `#f0f0f0` |
| Deskripsi opsi | 13 px | 400 | `#9a9a9a` |
| Label tombol | 15 px | 500 | `#111111` (tombol primer) |
| Badge pintasan | 11 px | 500 | `#555555` |

### 4.4 Warna (mode gelap, rekomendasi)

| Peran | Warna |
|---|---|
| Latar kartu | `#252525` |
| Border kartu | `#333333` |
| Tombol primer (latar) | `#f5f5f5` |
| Tombol primer (teks) | `#111111` |
| Tombol sekunder (latar) | `#2f2f2f` |
| Tombol sekunder (teks) | `#e6e6e6` |
| Tombol bahaya (latar) | `#3d1a1a` dengan teks `#ff8a8a` |
| Fokus (cincin) | `#6fb1ff`, lebar 2 px |

Mode terang: balik nilai latar dan teks, dan pertahankan rasio kontras minimal 4.5:1.

### 4.5 Badge pintasan

- Ditampilkan di dalam tombol utama, di sisi kanan label.
- Berisi dua kotak kecil: `Ctrl` dan `⏎`.
- Latar `rgba(0,0,0,0.12)`, border 1 px, radius 4 px.
- Badge boleh disembunyikan saat tombol tidak difokus atau saat layar sempit **(perkiraan)**.

### 4.6 Kolom "Lainnya"

- Berupa textarea satu baris yang melebar otomatis hingga 4 baris.
- Placeholder: "Ketik jawaban lain…".
- Tombol kirim muncul di kanan saat ada teks.
- Enter mengirim, Shift+Enter membuat baris baru.

### 4.7 Mode multi-pilihan

- Opsi tampil sebagai kotak centang, bukan tombol.
- Tombol "Kirim" muncul di bawah daftar opsi.
- Tombol "Kirim" nonaktif sampai ada minimal satu pilihan.

### 4.8 Keadaan visual

| Keadaan | Tampilan |
|---|---|
| Aktif | Tombol berwarna penuh, badge pintasan terlihat, cincin fokus pada tombol pertama. |
| Hover | Tombol sedikit lebih terang (naik 6% kecerahan). |
| Ditekan | Skala 0.98 selama 80 ms. |
| Terjawab | Tombol terpilih tetap berwarna penuh, tombol lain turun opasitas ke 0.4. Badge pintasan hilang. |
| Kedaluwarsa | Semua tombol nonaktif, teks kecil "Tidak dijawab, agen berhenti." |
| Dibatalkan | Semua tombol nonaktif, teks kecil "Dibatalkan." |
| Mengirim | Tombol menampilkan spinner kecil, teks tombol tetap terbaca. |
| Gagal kirim | Banner merah kecil di bawah tombol: "Gagal mengirim. Coba lagi." dengan tombol coba lagi. |

### 4.9 Animasi

- Kartu muncul dengan fade-in 200 ms dan geser naik 8 px.
- Setelah dijawab, kartu mengecil ke ringkasan dalam 250 ms.
- Animasi dinonaktifkan jika pengguna mengaktifkan `prefers-reduced-motion`.

---

## 5. Cara Kerja

### 5.1 Urutan langkah

1. **Agen menyelesaikan pekerjaan yang bisa diselesaikan sendiri.** Contoh: menjalankan tes, memeriksa CI, membuat branch.
2. **Agen menulis ringkasan status** sebagai teks biasa. Pada contoh screenshot: "21.6-11 selesai di PR 176: CI hijau, suite lokal 4520 tes 0 gagal. Belum di-merge."
3. **Agen memanggil alat keputusan** dengan pertanyaan dan opsi.
4. **Runtime membuat event `decision_request`**, menyimpannya ke log, lalu menahan giliran.
5. **Klien menerima event** dan merender kartu dengan status `aktif`.
6. **Pengguna memilih.** Klik tombol, tekan Ctrl+Enter, atau mengisi kolom "Lainnya" lalu kirim.
7. **Klien mengirim POST** ke endpoint keputusan dengan `id` dan jawaban.
8. **Runtime memvalidasi jawaban.** Pastikan `id` cocok, opsi ada, dan kartu belum kedaluwarsa.
9. **Runtime membuat event `decision_answer`**, lalu mengembalikan jawaban ke agen sebagai hasil alat.
10. **Agen membaca jawaban** dan melanjutkan atau berhenti sesuai pilihan.
11. **Klien mengubah kartu** menjadi `terjawab`.

### 5.2 Aturan perilaku agen

- Setelah kartu dikirim, agen **tidak boleh** menjalankan aksi yang dimaksud sebelum jawaban diterima.
- Jika jawaban berisi "Tunda" atau "Batal", agen tidak melakukan aksi itu dan menjelaskan langkah berikutnya.
- Jika jawaban bebas berisi instruksi lain, agen memperlakukannya sebagai keputusan baru dan bisa menanyakan ulang jika ambigu.
- Jika batas waktu terlewati, agen tidak melakukan aksi berisiko. Ia melaporkan status dan menunggu.

### 5.3 Perilaku saat sesi tanpa pengguna

- Agen tidak memaksa aksi berisiko. Ia menyiapkan pekerjaan, memasang kartu, lalu berhenti.
- Kartu tetap tersimpan di log. Pengguna bisa menjawabnya nanti saat membuka percakapan.

### 5.4 Pemulihan

- Jika koneksi putus saat kartu aktif, kartu dimuat ulang dari log dengan keadaan terakhir.
- Jika halaman dibuka ulang setelah jawaban dikirim, runtime mengirim ulang `decision_answer` agar kartu tampil sebagai `terjawab`.
- Jawaban tidak boleh dikirim dua kali. Runtime membuang jawaban kedua untuk `id` yang sama.

---

## 6. Bagaimana Terpicu

### 6.1 Pemicu utama

| Pemicu | Contoh | Kind | Catatan |
|---|---|---|---|
| **Aksi tidak bisa dibatalkan** | Merge ke `main`, deploy produksi, hapus data | `confirm` | Wajib untuk aksi jenis ini. |
| **Pilihan pendekatan** | Dua cara implementasi yang sama masuk akal | `choice` | Pilihan 2 sampai 4 opsi. |
| **Klarifikasi lingkup** | Instruksi ambigu, misalnya "rapikan" tanpa target | `clarify` | Biasanya dengan kolom "Lainnya". |
| **Aturan pengguna** | "Tanya dulu sebelum merge" | sesuai jenis aksi | Berlaku untuk sisa sesi. |

### 6.2 Syarat pemicu (aturan keputusan agen)

Agen memanggil alat keputusan jika **semua** syarat berikut terpenuhi:

1. Langkah berikutnya tidak bisa dibatalkan dengan mudah, **atau** ada lebih dari satu jalur yang wajar.
2. Keputusannya tidak bisa diambil dari konteks yang sudah ada.
3. Pengguna masih bisa dihubungi, atau keputusan itu bisa ditunda tanpa merugikan.

Jika salah satu syarat tidak terpenuhi, agen mengambil keputusan sendiri dan menyebutkannya di ringkasan.

### 6.3 Tidak terpicu

- Pertanyaan yang jawabannya bisa dicari sendiri, misalnya nama file atau versi paket.
- Langkah rutin yang sudah disetujui pengguna dalam instruksi tertulis.
- Aksi yang bisa dibatalkan dengan mudah, misalnya menulis ke branch kerja.

### 6.4 Pemicu dari sisi antarmuka

- Kartu bisa juga dipicu dari tombol pada bar aksi pesan **(perkiraan)**, misalnya tombol "Ulangi" yang meminta konfirmasi sebelum menjalankan ulang.

---

## 7. Aksesibilitas

- Pertanyaan dibacakan saat kartu muncul. Gunakan `role="group"` dengan `aria-labelledby` yang menunjuk ke teks pertanyaan.
- Tombol berupa elemen `<button>` asli, bukan `<div>`.
- Keadaan dinyatakan dengan teks, bukan hanya warna.
- Pintasan Ctrl+Enter harus bisa dilihat di teks tombol (`aria-keyshortcuts="Control+Enter"`).
- Fokus awal pindah ke tombol primer saat kartu muncul, kecuali pengguna sedang mengetik di kotak input.
- Urutan tab: tombol opsi, lalu kolom "Lainnya", lalu tombol kirim.
- Kontras minimal 4.5:1 untuk teks, 3:1 untuk batas tombol.

---

## 8. Keandalan dan Keamanan

- **Idempotensi.** Setiap `id` kartu hanya menerima satu jawaban.
- **Validasi.** Runtime menolak `optionIds` yang tidak ada di daftar opsi, dan menolak `customText` jika `allowCustom` bernilai `false`.
- **Batas panjang.** `customText` dibatasi, misalnya 2.000 karakter.
- **Kedaluwarsa.** Batas waktu default misalnya 10 menit. Setelah itu runtime mengirim `decision_answer` dengan `decidedBy: "timeout"`.
- **Jangan percaya klien.** Runtime tetap memeriksa bahwa aksi yang dijawab memang diizinkan, misalnya pengguna punya hak merge.
- **Tanpa rahasia di kartu.** Jangan menampilkan token atau kredensial di teks pertanyaan.

---

## 9. Kinerja

- Kartu hanya dirender sekali. Setelah terjawab, ia menjadi komponen statis dengan `React.memo` atau setara.
- Ringkasan status yang panjang dipotong dengan tombol "Tampilkan selengkapnya" jika lebih dari 8 baris.

---

## 10. Daftar Periksa Implementasi

- [ ] Tipe item `decision` ditambahkan ke reducer.
- [ ] Alat `ask_decision` terdaftar di runtime dengan skema `options` 1 sampai 4.
- [ ] Runtime menahan giliran dan menangani batas waktu.
- [ ] Endpoint POST keputusan memvalidasi `id`, opsi, dan keadaan kartu.
- [ ] Event `decision_request` dan `decision_answer` disimpan dengan `seq`.
- [ ] Renderer menampilkan tiga keadaan utama: aktif, terjawab, kedaluwarsa.
- [ ] Pintasan Ctrl+Enter untuk opsi primer.
- [ ] Kolom "Lainnya" hanya tampil jika `allowCustom` bernilai `true`.
- [ ] Mode multi-pilihan dengan kotak centang.
- [ ] Animasi dinonaktifkan untuk `prefers-reduced-motion`.
- [ ] Aksesibilitas: `role`, `aria-keyshortcuts`, fokus awal, urutan tab.
- [ ] Pemulihan koneksi dan replay dari log.

---

## 11. Glosarium

- **Giliran (turn).** Satu siklus dari pesan pengguna sampai agen selesai menjawab.
- **Gerbang persetujuan (approval gate).** Titik henti yang menunggu keputusan manusia.
- **Pintasan (shortcut).** Tombol keyboard yang memicu opsi utama tanpa mouse.
- **Hasil alat (tool result).** Data yang dikembalikan ke agen setelah alat dijalankan. Di sini, jawaban pengguna.
