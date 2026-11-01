# Dokumentasi: Tampilan Aktivitas Agen (Agentic Activity Stream)

> **Catatan sumber.** Dokumen ini disusun dari screenshot sesi agen dan pola umum antarmuka agen. Bagian yang berupa perkiraan ditandai **(perkiraan)**. Nilai visual yang tertulis dengan angka (warna, jarak, ukuran) adalah **spesifikasi rekomendasi** untuk membuat tiruan, bukan nilai resmi dari produk asli.

---

## 1. Ringkasan

Agentic activity stream adalah daftar item berurutan di dalam panel percakapan yang menampilkan **apa yang sedang dikerjakan agen**, bukan hanya jawabannya. Setiap langkah agen (menjalankan perintah, membaca atau mengubah file, mencari di web, memanggil layanan eksternal, meminta izin, bertanya ke pengguna) tampil sebagai item tersendiri. Item yang sudah selesai dapat dilipat, sedangkan teks penjelasan tetap terbuka.

Tujuan utama:

1. Pengguna bisa memantau progres tanpa membaca semua detail.
2. Pengguna bisa membuka detail teknis (perintah dan output) kapan saja.
3. Pengguna bisa menyetujui atau menolak aksi berisiko di tengah jalan.

---

## 2. Anatomi Umum

```
┌─────────────────────────────────────────────────────────────┐
│ [Avatar] Teks asisten (narasi progres)                       │
│                                                              │
│ ▾ Ringkasan grup (klik untuk melipat/membuka)                │
│   ┌─────────────────────────────────────────────────────┐   │
│   │ BASH                                 [⧉ salin]  ▴    │   │
│   │ $ gh pr checks 162 --repo …                         │   │
│   │ ───────────────────────────────────────────────     │   │
│   │ test   pass   9m8s   https://github.com/…           │   │
│   │ Status: Finished in background                      │   │
│   └─────────────────────────────────────────────────────┘   │
│                                                              │
│ Teks asisten berikutnya…                                     │
│                                                              │
│ [⧉ Salin] [⑂ Bercabang] [📌 Pin] [🔊 Baca]     Just now       │
└─────────────────────────────────────────────────────────────┘
```

Urutan lapisan dari atas ke bawah:

1. **Pesan asisten** (bubble atau blok teks).
2. **Grup aktivitas** (opsional, berisi beberapa tool call berurutan).
3. **Kartu tool call** (satu kartu per panggilan alat).
4. **Isi kartu** (perintah, output, diff, daftar hasil, dan sebagainya).
5. **Bar aksi pesan** (muncul di bawah pesan asisten terakhir atau saat hover).

---

## 3. Jenis-Jenis Item

### 3.1 Teks asisten (narasi)

- Berupa paragraf prosa, bisa mengandung markdown (tebal, miring, kode inline, tautan, daftar).
- Selalu **terbuka** dan tidak bisa dilipat.
- Saat masih ditulis, token muncul satu per satu dengan **kursor berkedip** di ujungnya.
- Tautan ke objek (misalnya PR) tampil sebagai **chip** kecil: ikon cabang, nama repo, nomor, dan judul singkat.

### 3.2 Grup aktivitas (ringkasan yang bisa dilipat)

Header grup berisi:

- **Ikon panah** di kanan: `▾` (terbuka) atau `▸` (tertutup).
- **Label ringkas** yang menjelaskan tujuan sekelompok langkah, misalnya:
  - `Waited for CI on PR 162`
  - `Confirmed CI`
  - `Merged PR 162`
- Label dibuat dalam kalimat kerja (bentuk lampau untuk yang sudah selesai, bentuk progresif untuk yang sedang berjalan, misalnya `Waiting for CI…`).

Grup digunakan ketika beberapa tool call berurutan punya tujuan yang sama. Grup dengan satu tool call tetap boleh berdiri sendiri.

### 3.3 Kartu tool call

Setiap kartu punya struktur:

| Bagian | Isi | Keterangan |
|---|---|---|
| Header | Nama alat dalam huruf kapital kecil (misalnya `BASH`, `READ`, `EDIT`, `SEARCH`) | Ikon kecil di kiri |
| Ringkasan argumen | Perintah, path file, atau query | Maksimal satu baris, dipotong dengan `…` |
| Status | `running`, `ok`, `error`, `waiting` | Ditampilkan sebagai badge atau ikon |
| Output | Isi hasil | Monospace, bisa dipotong dan dibuka penuh |
| Aksi kartu | Salin, buka, coba lagi | Muncul saat hover atau selalu terlihat (perkiraan) |

Varian kartu:

- **Shell (`BASH`).** Header menampilkan prompt `$`. Output memakai font monospace. Jika lebih dari 12 baris, tampilkan 12 baris pertama dengan tombol "Tampilkan semua".
- **Baca file (`READ`).** Ringkasan berisi path dan rentang baris, misalnya `src/app.ts · baris 1–120`.
- **Edit/tulis file (`EDIT`, `WRITE`).** Tampil sebagai **diff**: baris hapus berlatar merah muda, baris tambah berlatar hijau muda, nomor baris di kiri.
- **Pencarian/web (`SEARCH`, `FETCH`).** Menampilkan query atau URL, lalu daftar hasil berupa judul dan domain. Setiap hasil bisa diklik.
- **Konektor/MCP.** Nama layanan (misalnya nama aplikasi) sebagai label, dengan ikon layanan. Jika tidak ada kartu khusus, pakai kartu generik: nama alat, JSON input yang bisa dilipat, dan output teks.
- **Subagen.** Kartu bertingkat. Di dalamnya ada stream tersendiri dengan indentasi satu tingkat. Header menampilkan nama tugas dan jumlah langkah.
- **Error.** Latar kartu merah muda dengan border kiri merah. Pesan error ditampilkan di atas output.

### 3.4 Pertanyaan ke pengguna

- Tampil sebagai kartu dengan latar sedikit berbeda (misalnya biru muda) dan ikon tanda tanya.
- Berisi pertanyaan dan 2–4 pilihan dalam bentuk tombol. Opsi "Lainnya" dengan kolom teks selalu tersedia.
- Saat kartu ini aktif, agen berhenti dan status grup menjadi `waiting`.
- Setelah dijawab, kartu berubah menjadi ringkasan singkat: pertanyaan dan jawaban yang dipilih.

### 3.5 Permintaan izin

- Muncul untuk aksi yang butuh persetujuan (misalnya menjalankan perintah yang mengubah sistem).
- Berisi: nama aksi, perintah atau target, alasan singkat, dan dua tombol utama `Setujui` dan `Tolak`. Ada pilihan tambahan `Selalu izinkan untuk sesi ini` (perkiraan).
- Selama menunggu, agen dijeda. Status kartu `waiting` dengan animasi denyut lembut.

### 3.6 Daftar tugas (task list)

- Ditampilkan sebagai widget terpisah di samping atau di atas stream.
- Setiap item punya ikon status: lingkaran kosong (belum), lingkaran setengah berputar (sedang), centang (selesai), silang (gagal).
- Item yang sedang berjalan ditulis dalam bentuk progresif.

### 3.7 Kartu hasil (file)

- Berisi ikon tipe file, nama file, ukuran, dan tombol `Pratinjau` serta `Unduh`.
- Untuk dokumen atau halaman, tampil juga miniatur kecil.

### 3.8 Pemikiran (reasoning)

- Tampil sebagai baris kecil berlabel "Berpikir…" (atau "Thought for Xs" setelah selesai), berwarna abu-abu redup, tertutup secara default.
- Jika dibuka, isinya tampil dengan gaya teks yang lebih kecil dan lebih redup.

### 3.9 Status latar belakang

- Label kecil seperti `Finished in background` atau `Running in background`, dengan ikon jam atau gear.
- Ini menandakan proses yang berjalan terpisah dari giliran percakapan. Pengguna bisa terus memakai aplikasi.

---

## 4. Macam Tampilan (Mode Render)

| Mode | Kapan dipakai | Ciri visual |
|---|---|---|
| **Linear** | Sesi pendek, sedikit langkah | Semua item terbuka, urut kronologis |
| **Grup terlipat** | Sesi panjang (seperti screenshot) | Grup tertutup, tool call di dalamnya terbuka saat berjalan |
| **Ringkas** | Pengguna memilih mode ringkas (perkiraan) | Hanya teks dan status akhir; detail disembunyikan |
| **Detail** | Pengguna ingin audit penuh | Semua output dan argumen terbuka |
| **Panel tugas** | Tugas bertahap dengan banyak checkpoint | Daftar tugas di samping percakapan |

Aturan default yang dianjurkan:

- Item sedang berjalan **terbuka**.
- Item selesai dan berhasil **tertutup** setelah beberapa saat atau saat giliran berikutnya dimulai.
- Item error **tetap terbuka** agar pengguna langsung melihat masalahnya.
- Teks asisten **selalu terbuka**.

---

## 5. Visual (Spesifikasi Rekomendasi)

### 5.1 Tata letak

- Lebar kolom percakapan: maksimum 760 px, di tengah layar.
- Jarak antar item: 12 px. Jarak antar grup: 20 px.
- Indentasi isi grup: 16 px dari tepi kiri kolom.
- Sudut kartu: radius 10 px.
- Padding dalam kartu: 12 px horizontal, 10 px vertikal.

### 5.2 Tipografi

- Teks asisten: sans-serif 15–16 px, tinggi baris 1.6.
- Label grup: sans-serif 13–14 px, berat 500, warna sedikit lebih redup dari teks utama.
- Isi kartu (perintah, output): monospace 12.5–13 px, tinggi baris 1.5.
- Badge status: huruf kecil 11 px, berat 600, huruf kapital.

### 5.3 Warna (mode gelap dan terang)

| Peran | Mode gelap | Mode terang |
|---|---|---|
| Latar utama | `#1e1e1e` | `#ffffff` |
| Latar kartu | `#252525` | `#f5f5f5` |
| Border kartu | `#333333` | `#e2e2e2` |
| Teks utama | `#e6e6e6` | `#1f1f1f` |
| Teks sekunder | `#9a9a9a` | `#6b6b6b` |
| Aksen tautan | `#6fb1ff` | `#1a66cc` |
| Sukses | `#4cc38a` | `#1f8a5b` |
| Error | `#ff6b6b` | `#c62828` |
| Menunggu | `#f5b847` | `#b26a00` |
| Diff tambah | latar `#17381f` | latar `#e6f6ea` |
| Diff hapus | latar `#3d1a1a` | latar `#fdeaea` |

Nilai di atas adalah titik awal. Sesuaikan dengan sistem warna Anda.

### 5.4 Ikon status

| Status | Ikon | Animasi |
|---|---|---|
| `running` | Lingkaran setengah berputar | Putar 1 detik per putaran, linear |
| `ok` | Centang hijau | Tidak ada |
| `error` | Silang merah | Tidak ada |
| `waiting` | Jam atau titik tiga | Denyut opasitas 0.4 ↔ 1.0, siklus 1.5 detik |
| `background` | Ikon gear kecil | Putar pelan, 3 detik per putaran |

### 5.5 Kursor streaming

- Kursor berupa garis vertikal 2 px, tinggi sama dengan baris teks, warna aksen.
- Berkedip 1 kali per detik. Hilang ketika giliran selesai.

---

## 6. Perilaku Saat Bekerja

Ini urutan visual selama agen bekerja, dari awal sampai selesai:

1. **Kirim pesan.** Pesan pengguna langsung tampil di kanan. Di bawah pesan asisten muncul indikator "Sedang berpikir…" dengan tiga titik berdenyut.
2. **Pemikiran dimulai.** Baris "Berpikir…" muncul. Setelah selesai, baris berubah menjadi "Berpikir selama Xs" dan tertutup.
3. **Teks pertama muncul.** Teks asisten diketik token demi token dengan kursor berkedip.
4. **Tool call dimulai.** Kartu baru muncul dengan status `running` dan ikon berputar. Isi kartu kosong dan terbuka.
5. **Output mengalir.** Output shell atau hasil pencarian bertambah baris demi baris. Scroll di dalam kartu otomatis mengikuti bagian bawah selama pengguna belum menggulir ke atas.
6. **Tool call selesai.** Ikon berubah menjadi centang atau silang. Kartu tertutup setelah sekitar 600 ms, kecuali status error.
7. **Langkah berikutnya.** Teks penjelasan baru muncul, lalu tool call berikutnya. Proses ini berulang.
8. **Menunggu izin atau jawaban.** Kartu izin atau pertanyaan muncul. Indikator global berubah menjadi "Menunggu Anda". Stream berhenti bergerak.
9. **Selesai.** Kursor hilang, grup terakhir tertutup, bar aksi pesan muncul di bawah teks terakhir.

Catatan waktu:

- Tampilkan durasi di sebelah label grup atau kartu (misalnya `9m8s`) setelah selesai. Selama berjalan, tampilkan penghitung naik (misalnya `1m 23s`).
- Jangan menampilkan penghitung jika durasi di bawah 1 detik.

---

## 7. Interaksi: Apa yang Terjadi Saat Diklik

### 7.1 Header grup

| Aksi | Hasil |
|---|---|
| Klik header | Membuka atau menutup isi grup. Ikon berubah `▸` ↔ `▾` dengan rotasi 90° selama 150 ms. |
| Klik header saat grup berjalan | Sama seperti di atas. Status tetap berjalan. |

### 7.2 Kartu tool call

| Target | Aksi | Hasil |
|---|---|---|
| Header kartu | Klik | Membuka atau menutup kartu. |
| Tombol **Salin** | Klik | Isi perintah atau output disalin ke clipboard. Tombol berubah menjadi "Tersalin" selama 1.5 detik. |
| Tombol **Tampilkan semua** | Klik | Output penuh ditampilkan. Tombol berubah menjadi "Ciutkan". |
| Baris output | Klik-dua-kali | Memilih teks untuk disalin manual. |
| Chip file/path | Klik | Membuka pratinjau file di panel samping. |
| Tautan di output | Klik | Membuka tautan di tab baru. |
| Tombol **Coba lagi** (pada error) | Klik | Mengirim permintaan ulang ke runtime untuk langkah yang sama. Kartu lama tetap ada, kartu baru ditambahkan di bawahnya. |
| Tombol **Ringkas/Detail** (pada subagen) | Klik | Mengganti tampilan subagen antara ringkas dan detail. |

### 7.3 Kartu izin

| Tombol | Hasil |
|---|---|
| **Setujui** | Kartu berubah menjadi "Disetujui". Agen lanjut. Status tool call menjadi `running`. |
| **Tolak** | Kartu berubah menjadi "Ditolak". Agen menerima pesan penolakan dan mencoba jalur lain atau berhenti dan menjelaskan. |
| **Selalu izinkan untuk sesi ini** (perkiraan) | Sama seperti setujui, dan izin serupa tidak ditanya lagi di sesi ini. |

### 7.4 Kartu pertanyaan

| Aksi | Hasil |
|---|---|
| Klik salah satu opsi | Jawaban dikirim. Kartu menjadi ringkasan dengan opsi terpilih ditandai. Agen lanjut. |
| Isi kolom "Lainnya" lalu kirim | Jawaban bebas dikirim dengan cara yang sama. |
| Abaikan (tidak menjawab) | Agen tetap menunggu. Indikator "Menunggu Anda" terus tampil. |

### 7.5 Kartu hasil file

| Tombol | Hasil |
|---|---|
| **Pratinjau** | Panel samping terbuka dengan isi file. |
| **Unduh** | File diunduh ke perangkat. |
| Klik nama file | Sama seperti Pratinjau. |

### 7.6 Bar aksi pesan asisten

Bar muncul di bawah pesan asisten terakhir, atau saat hover pada pesan lain. Tombol-tombolnya:

| Tombol | Ikon | Hasil |
|---|---|---|
| **Salin** | Dua persegi bertumpuk | Seluruh teks pesan (tanpa kartu tool call) disalin. Ikon berubah menjadi centang selama 1.5 detik. |
| **Bercabang** | Cabang | Membuat percakapan baru yang berisi riwayat sampai pesan ini. Pengguna berpindah ke percakapan baru. |
| **Pin** | Paku | Pesan ditandai dan muncul di daftar pin. Ikon terisi saat aktif. |
| **Baca keras** | Speaker | Teks dibacakan dengan suara sintetis. Tombol berubah menjadi "Berhenti" selama pembacaan. |
| **Ulangi** (perkiraan) | Panah melingkar | Giliran terakhir dijalankan ulang. |
| **Suka/Tidak suka** (perkiraan) | Jempol | Umpan balik dikirim. Tombol terpilih ditandai. |

Waktu relatif (misalnya "Just now") ditampilkan di sisi kanan bar.

### 7.7 Pesan pengguna

| Aksi | Hasil |
|---|---|
| Klik **Edit** | Pesan menjadi kotak teks. Mengirim ulang akan membuat cabang baru dari titik itu. |
| Klik **Salin** | Teks pesan disalin. |

---

## 8. Keadaan Khusus (State)

| Keadaan | Tampilan |
|---|---|
| **Kosong** (sesi baru) | Hanya kotak input dan sapaan singkat. Stream tidak tampil. |
| **Memuat riwayat** | Tiga baris placeholder abu-abu berkedip. |
| **Koneksi putus** | Banner kecil di atas stream: "Menyambung ulang…". Event yang terlewat diambil ulang dari log. |
| **Koneksi pulih** | Banner hilang. Stream melanjutkan dari posisi terakhir. |
| **Dibatalkan pengguna** | Tombol berhenti pada indikator berubah menjadi "Dihentikan". Kartu yang masih `running` menjadi `cancelled` dengan warna abu-abu. |
| **Batas waktu** | Kartu menjadi `timeout` dengan pesan "Melebihi batas waktu" dan tombol Coba lagi. |
| **Output sangat panjang** | Hanya ratusan baris pertama yang dirender, lalu tombol "Muat lebih banyak". |
| **Giliran gagal total** | Banner merah di bagian bawah stream dengan pesan error dan tombol "Coba lagi giliran". |

---

## 9. Kontrol Global

- **Tombol berhenti** muncul di kotak input selama agen bekerja. Klik untuk menghentikan giliran.
- **Lipat semua / buka semua.** Tombol kecil di header percakapan. Berguna untuk audit cepat.
- **Auto-scroll.** Stream mengikuti bagian bawah saat pengguna sudah berada di bawah. Jika pengguna menggulir ke atas, auto-scroll berhenti dan muncul tombol "Lompat ke terbaru".
- **Mode ringkas/detail.** Preferensi tampilan disimpan per pengguna (perkiraan).

---

## 10. Arsitektur

### 10.1 Diagram alur

```
 ┌──────────┐   prompt   ┌────────────────┐   tool_use    ┌───────────────┐
 │ Pengguna │──────────▶ │ Agent runtime  │─────────────▶ │ Tool executor │
 └──────────┘            │ (loop model)   │◀───────────── │ shell/file/   │
      ▲                  └───────┬────────┘   tool_result │ web/MCP       │
      │                          │ emit event            └───────────────┘
      │ keputusan (POST)         ▼
 ┌────┴──────────┐        ┌────────────────┐   SSE/WS     ┌────────────────┐
 │ Kartu izin /  │◀───────│ Event log      │────────────▶ │ Client store   │
 │ pertanyaan    │        │ (berurutan,    │              │ (reducer)      │
 └───────────────┘        │  dapat replay) │              └───────┬────────┘
                          └────────────────┘                      ▼
                                                        ┌────────────────┐
                                                        │ Renderer       │
                                                        │ (komponen per  │
                                                        │  tipe item)    │
                                                        └────────────────┘
```

### 10.2 Komponen

| Komponen | Tanggung jawab |
|---|---|
| **Agent runtime** | Menjalankan loop model, memanggil tool, dan memancarkan event. |
| **Tool executor** | Menjalankan perintah, membaca dan menulis file, memanggil web dan konektor. |
| **Approval gate** | Menahan eksekusi sampai ada keputusan pengguna. |
| **Event log** | Menyimpan setiap event dengan nomor urut. Dipakai untuk replay dan pemulihan. |
| **Transport** | SSE untuk server ke klien. POST terpisah untuk keputusan dari klien. |
| **Client store** | Menyimpan event mentah dan hasil reducer. |
| **Reducer** | Mengubah event menjadi daftar item UI. |
| **Grouper** | Mengelompokkan item berurutan menjadi grup ringkasan. |
| **Renderer** | Memilih komponen berdasarkan tipe item. Fallback ke kartu generik. |

### 10.3 Skema event

```ts
type AgentEvent =
  | { seq: number; type: "turn_start"; turnId: string }
  | { seq: number; type: "reasoning_start"; id: string }
  | { seq: number; type: "reasoning_end"; id: string; durationMs: number }
  | { seq: number; type: "text_delta"; id: string; text: string }
  | { seq: number; type: "tool_start"; id: string; name: string; input: unknown; group?: string }
  | { seq: number; type: "tool_output"; id: string; chunk: string; stream: "stdout" | "stderr" }
  | { seq: number; type: "tool_end"; id: string; status: "ok" | "error" | "cancelled" | "timeout"; durationMs: number }
  | { seq: number; type: "approval_request"; id: string; action: string; target: string; reason: string }
  | { seq: number; type: "ask_user"; id: string; question: string; options: string[] }
  | { seq: number; type: "file"; id: string; name: string; size: number; url: string }
  | { seq: number; type: "task_update"; tasks: { id: string; label: string; status: "todo" | "doing" | "done" | "failed" }[] }
  | { seq: number; type: "turn_end"; turnId: string; status: "done" | "stopped" | "failed" };
```

Aturan skema:

- `seq` selalu naik dan unik per sesi. Klien memakai nilai ini untuk melanjutkan stream setelah koneksi putus.
- `id` menghubungkan event pembuka dan penutup, misalnya `tool_start` dengan `tool_end`.
- `group` opsional. Jika ada, grouper memakai nilai ini sebagai judul grup. Jika tidak ada, grouper membuat grup dari urutan tool call berturut-turut.

### 10.4 Reducer (contoh)

```ts
type Item =
  | { kind: "text"; id: string; text: string; streaming: boolean }
  | { kind: "reasoning"; id: string; durationMs?: number; open: boolean }
  | { kind: "tool"; id: string; name: string; input: unknown;
      output: string; status: "running" | "ok" | "error" | "cancelled" | "timeout"; open: boolean; durationMs?: number }
  | { kind: "approval"; id: string; action: string; target: string; reason: string; decided?: "approved" | "denied" }
  | { kind: "ask"; id: string; question: string; options: string[]; answer?: string }
  | { kind: "file"; id: string; name: string; size: number; url: string };

function reduce(items: Item[], e: AgentEvent): Item[] {
  switch (e.type) {
    case "text_delta": {
      const last = items.at(-1);
      if (last?.kind === "text" && last.id === e.id)
        return [...items.slice(0, -1), { ...last, text: last.text + e.text }];
      return [...items, { kind: "text", id: e.id, text: e.text, streaming: true }];
    }
    case "reasoning_start":
      return [...items, { kind: "reasoning", id: e.id, open: false }];
    case "reasoning_end":
      return items.map(i => i.kind === "reasoning" && i.id === e.id
        ? { ...i, durationMs: e.durationMs } : i);
    case "tool_start":
      return [...items, { kind: "tool", id: e.id, name: e.name, input: e.input,
                           output: "", status: "running", open: true }];
    case "tool_output":
      return items.map(i => i.kind === "tool" && i.id === e.id
        ? { ...i, output: i.output + e.chunk } : i);
    case "tool_end":
      return items.map(i => i.kind === "tool" && i.id === e.id
        ? { ...i, status: e.status, durationMs: e.durationMs, open: e.status !== "ok" } : i);
    case "approval_request":
      return [...items, { kind: "approval", id: e.id, action: e.action, target: e.target, reason: e.reason }];
    case "ask_user":
      return [...items, { kind: "ask", id: e.id, question: e.question, options: e.options }];
    case "file":
      return [...items, { kind: "file", id: e.id, name: e.name, size: e.size, url: e.url }];
    default:
      return items;
  }
}
```

Catatan: pada `tool_end` dengan status `ok`, kartu tetap terbuka sebentar lalu ditutup oleh timer di UI (sekitar 600 ms), agar pengguna sempat melihat hasilnya.

### 10.5 Grouper (aturan)

1. Tool call berurutan dengan `group` yang sama masuk ke satu grup.
2. Jika tidak ada `group`, tool call berurutan tanpa teks di antaranya masuk ke satu grup.
3. Teks asisten selalu memutus grup.
4. Kartu izin dan pertanyaan selalu berdiri sendiri, tidak pernah masuk ke grup.
5. Judul grup dibuat dari label `group` jika ada. Jika tidak, pakai nama tool utama dan jumlah langkah, misalnya `Ran 4 commands`.
6. Status grup diturunkan dari anggotanya: jika ada yang `running`, grup `running`. Jika ada `error`, grup menampilkan badge error tetapi tetap bisa dilipat.

### 10.6 Renderer

Pemetaan tipe item ke komponen:

| Item | Komponen |
|---|---|
| `text` | `AssistantText` (markdown + chip tautan + kursor streaming) |
| `reasoning` | `ReasoningRow` (baris abu-abu, bisa dibuka) |
| `tool` (`bash`) | `ShellCard` |
| `tool` (`read`) | `FileReadCard` |
| `tool` (`edit`/`write`) | `DiffCard` |
| `tool` (`search`/`fetch`) | `SearchCard` |
| `tool` (lainnya) | `GenericToolCard` |
| `approval` | `ApprovalCard` |
| `ask` | `QuestionCard` |
| `file` | `FileResultCard` |

Setiap komponen tool menerima `name`, `input`, `output`, `status`, dan `open`. Jika `name` tidak dikenal, gunakan `GenericToolCard`.

---

## 11. Aliran Keputusan (Approval dan Pertanyaan)

```
agen minta aksi berisiko
  → runtime kirim approval_request
  → runtime berhenti menunggu (promise tertahan, timeout misalnya 10 menit)
  → klien tampilkan ApprovalCard
  → pengguna klik Setujui/Tolak
  → klien kirim POST /decisions { id, decision }
  → runtime melepas penahanan dan lanjut atau membatalkan
  → runtime kirim tool_end sesuai hasil
```

Untuk pertanyaan (`ask_user`) alurnya sama, dengan jawaban berupa teks.

Jika batas waktu terlewati tanpa keputusan, runtime mengirim `tool_end` dengan status `timeout`, dan kartu menampilkan pesan tersebut.

---

## 12. Pemulihan dan Keandalan

- **Replay.** Saat halaman dibuka ulang, klien meminta semua event dengan `seq` lebih besar dari nol, lalu menjalankan reducer dari awal.
- **Pemulihan koneksi.** Klien menyimpan `seq` terakhir. Saat menyambung ulang, klien meminta event setelah `seq` tersebut. SSE mendukung ini lewat header `Last-Event-ID`.
- **Idempotensi.** Setiap event punya `seq` unik. Klien membuang event dengan `seq` yang sudah pernah diterima.
- **Heartbeat.** Server mengirim komentar kosong tiap 15 detik agar koneksi tidak dianggap mati oleh proxy.
- **Penyimpanan.** Event disimpan per giliran. Giliran yang sudah selesai bisa dipadatkan menjadi ringkasan untuk mengurangi beban render.

---

## 13. Aksesibilitas

- Setiap grup dan kartu memakai elemen `<details>` atau `aria-expanded` pada tombol header.
- Status dikomunikasikan lewat teks, bukan hanya warna atau ikon. Contoh: "berjalan", "berhasil", "gagal".
- Region stream memakai `aria-live="polite"` untuk pesan teks. Output tool yang berubah cepat tidak diumumkan agar pembaca layar tidak kewalahan. Umumkan hanya perubahan status.
- Navigasi keyboard: `Tab` berpindah antar header dan tombol. `Enter` atau `Space` membuka atau menutup.
- Kontras teks minimal 4.5:1 pada mode terang dan gelap.
- Hormati `prefers-reduced-motion`: matikan animasi denyut dan putar, ganti dengan indikator statis.

---

## 14. Kinerja

- Virtualisasi daftar item saat jumlah item lebih dari 200.
- Gabungkan `tool_output` yang datang dalam waktu dekat (misalnya tiap 50 ms) menjadi satu pembaruan state untuk mengurangi render.
- Output tool dibatasi di klien, misalnya 2.000 baris per kartu, dengan tombol untuk memuat sisanya dari server.
- Gunakan `React.memo` atau setara pada kartu yang sudah selesai, karena state-nya tidak lagi berubah.

---

## 15. Daftar Periksa Implementasi

- [ ] Skema event disepakati dan memiliki `seq`.
- [ ] Event log disimpan per sesi.
- [ ] Transport SSE dengan `Last-Event-ID` dan heartbeat.
- [ ] Endpoint POST untuk keputusan izin dan jawaban pertanyaan.
- [ ] Reducer menangani semua tipe event.
- [ ] Grouper mengikuti aturan 10.5.
- [ ] Komponen kartu untuk setiap tipe tool, dengan fallback generik.
- [ ] Kursor streaming dan indikator berjalan.
- [ ] Penghitung durasi untuk item yang berjalan dan selesai.
- [ ] Bar aksi pesan (salin, bercabang, pin, baca keras).
- [ ] Auto-scroll dengan tombol "Lompat ke terbaru".
- [ ] Keadaan khusus: koneksi putus, dibatalkan, timeout, error.
- [ ] Mode terang dan gelap.
- [ ] Aksesibilitas dan `prefers-reduced-motion`.
- [ ] Virtualisasi dan pembatasan output.

---

## 16. Glosarium

- **Turn (giliran).** Satu siklus dari pesan pengguna sampai agen selesai menjawab.
- **Tool call.** Satu panggilan alat oleh model, misalnya menjalankan perintah.
- **Event.** Satu pesan kecil dari runtime ke klien yang menggambarkan perubahan.
- **Grup.** Sekelompok item berurutan yang ditampilkan sebagai satu ringkasan yang bisa dilipat.
- **Approval gate.** Titik henti yang menunggu keputusan pengguna sebelum aksi dijalankan.
- **Replay.** Membangun ulang tampilan dari log event.
