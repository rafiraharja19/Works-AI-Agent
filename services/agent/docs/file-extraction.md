# Berkas, ekstraksi, multi-file, dan ketidakpastian (Phase 8)

Status: IMPLEMENTED LOKAL (belum di-push/deploy; belum ada uji live Gemini dengan berkas nyata).
Flag: `AI_FILE_EXTRACTION=off` mematikan kontrak ekstraksi, presedensi multi-file, klarifikasi versi, dan pemeriksaan gate berkas
(prompt kembali ke aturan multi-file lama). Kesiapan baca berkas (bagian 1) tetap aktif.

## 1. Semua berkas terdaftar dan siap dibaca
- `FileContext.files` memuat SEMUA berkas giliran ini; sebelumnya prompt hanya menyebut berkas pertama. `prompt_builder` mencantumkan
  semuanya ("N files are attached; every one ... must be read").
- `wait_until_readable` (di `main`, sebelum menjawab) menunggu berkas Gemini `PROCESSING` (maks ~10 detik) dan menolak permintaan
  (HTTP 422) bila ada yang `FAILED`/tetap `PROCESSING`. Jawaban tidak pernah berdasar berkas yang belum terbaca.
- Lampiran tanpa instruksi tetap mengikuti kontrak lama (suggestions/klarifikasi) di `prompt_builder`; tidak diproses penuh otomatis.

## 🗺️ Diagram Alur Berkas, Ekstraksi, dan Gate

Sumber: `file_extraction.py`, `source_reconciliation.py`, `quality_gate.py` (`_file_checks`) dan bagian 1-4 dokumen ini.

```mermaid
flowchart TD
    F["Berkas giliran ini (semua, FileContext.files)"] --> RD{"wait_until_readable"}
    RD -- "gagal" --> E422["HTTP 422"]
    RD -- "siap" --> REC["source_reconciliation: presedensi multi-file"]
    REC --> Q{"Varian tanpa referensi eksplisit?"}
    Q -- "ya" --> CLR["needs_clarification: satu pertanyaan deterministik, model TIDAK dipanggil"]
    Q -- "tidak" --> MOD["Model menulis tabel Data | Nilai | Status | Sumber"]
    MOD --> PARSE["parse_extraction_table -> ExtractionResult"]
    PARSE --> CHK["check_extraction + trace_inputs"]
    CHK --> G{"Gate: kegagalan hard?"}
    G -- "extraction_table_missing / uncertain_used / silent_correction / too_many_scenarios / clarify_only" --> RPR["repair maksimal 1x"]
    G -- "tidak" --> OUT["jawaban + telemetry quality_gate.file (jumlah per status)"]
    RPR --> OUT
```

> **Aturan:** ubah alur ekstraksi/presedensi/gate berkas → ubah diagram ini dalam commit yang sama.

## 2. Kontrak ekstraksi (`file_extraction.py`)
Untuk jawaban berbasis berkas dengan perhitungan, multi-file, atau permintaan rinci, model diminta menulis tabel
`Data | Nilai | Status | Sumber` (+ `Catatan`) sebelum analisis. `parse_extraction_table` -> `ExtractionResult` (field id, nilai, status
`confirmed|uncertain|unreadable`, sumber, catatan). Pemeriksaan (`check_extraction`):
- `extraction_table_missing` (hard): perhitungan/multi-file dengan >= 4 angka masukan tanpa tabel (data kecil boleh 1-2 baris).
- `uncertain_used` (hard): nilai `uncertain` dipakai sebagai operand di luar kalimat berlabel skenario/asumsi; nilai `unreadable`
  tidak boleh dihitung sama sekali.
- `silent_correction` (hard): koreksi/normalisasi tanpa nilai asli ("dikoreksi dari <asli>") — harus eksplisit dan dapat dibalik.
- `source_missing` (soft): baris tanpa file/halaman/sel. Status tak dikenal diperlakukan `uncertain`, bukan `confirmed`.
- `trace_inputs`: tiap operand persamaan dipetakan ke id baris tabel (provenance); `untraced_input` (soft) bila angka di luar tabel.
Provenance tersimpan bersama jawaban karena tabel adalah bagian teks pesan; telemetry `quality_gate.file` hanya menyimpan jumlah per
status dan jumlah baris bersumber, bukan nilai data.

## 3. Presedensi multi-file (`source_reconciliation.py`)
Referensi eksplisit pengguna (nama file, "file kedua", "semua/bandingkan") > versi/tanggal yang DISEBUT pengguna dan cocok dengan
satu file > tanya. "File terbaru", nama `final`, atau waktu unggah tidak pernah memilih. Kelompok varian dikenali dari nama
(`v1/v2`, `(2)`, bulan/tanggal, `final/draft`); berkas berbeda jenis dipakai semua.
- Varian tanpa referensi eksplisit -> `needs_clarification`: `main` MENGHENTIKAN alur pada SATU pertanyaan deterministik dan tidak
  memanggil model (tanpa analisis spekulatif). Bila resolusi datang dari gate dan model gagal berhenti pada satu pertanyaan,
  gate menggantinya dengan pertanyaan itu.
- Konflik nilai di ISI berkas tidak terdeteksi di backend; kontrak prompt: tepat dua kemungkinan dengan alur sama -> dua skenario
  berlabel (file + versi/tanggal); lebih dari dua atau alur berbeda -> satu pertanyaan lalu berhenti. Gate `too_many_scenarios` (hard)
  memaksa itu.

## 4. Gate
`classify_gate`: perhitungan atas berkas dan >= 2 berkas -> `verify`. Cek: `clarify_only`, `too_many_scenarios`,
`extraction_table_missing`, `uncertain_used`, `silent_correction` (hard); `source_missing`, `untraced_input` (soft). Repair maksimal
sekali dengan petunjuk per kode.

## Batasan yang diketahui
- Kualitas ekstraksi (OCR/tabel) tetap dari model; backend memeriksa bentuk dan konsistensi angka, bukan kebenaran pembacaan.
- Presedensi versi dari nama file adalah heuristik; nama tak berpola akan dianggap berbeda jenis (semua dipakai) dan konflik isi
  diserahkan ke model + gate.
- Aturan multi-file baru menggantikan "pilih berdasar otoritas" yang lama; belum di-benchmark ulang pada kelas
  `multi_source_ambiguity` (butuh regenerasi Gemini + review). Jalankan ulang sebelum deploy.
- Frontend: sel status tabel ekstraksi dirender sebagai lencana teks; `chat-file-preview-panel` dan `chat-attachment-tile` tidak
  diubah (tidak ada temuan) dan belum diuji manual di mobile.
