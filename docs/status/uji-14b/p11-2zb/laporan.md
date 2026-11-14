# 11.2zb: Deny dan kartu kedaluwarsa selesai lokal, tanpa model

Tanggal 2026-11-15. Cabang `fase-14b-p11-2zb-deny-lokal`. Tanpa migrasi, tanpa perubahan klien, DB nyata dan kunci API tidak disentuh.

## Ringkasan
Jawaban kartu izin dengan pilihan **Deny** atau kartu **kedaluwarsa** (Allow pada kartu lewat batas waktu) tidak lagi memanggil model. Hasil tool `denied_by_user` / `approval_expired` dicatat pada baris aktivitas, checkpoint difinalisasi lewat `finalize_pending_tool_call` (receipt ikut), dan stream ditutup seperti giliran biasa. Pengguna bisa menolak izin saat penyedia AI mati. Model menerima hasil itu pada giliran berikutnya lewat riwayat percakapan.

**Penjaga:** bila ada hasil aksi nyata di `pending_action_results` (tool sudah jalan, mis. Allow → model gagal → Deny), jawaban **tidak** diselesaikan lokal sebagai ditolak. Jalur model dipakai dengan hasil tersimpan, dan model tidak diberi `denied_by_user`.

## Perubahan kode
- `services/agent/chat_pipeline/resume_response.py`: fungsi `_local_approval_result` (penjaga + `tools_local.run_approval`, yang tidak menjalankan tool pada penolakan maupun kedaluwarsa). Bila hasilnya ada, sumber stream diganti satu item `__tool_result__` (jalur finalizer, aktivitas, receipt yang sama), gerbang kualitas dan model dilewati, notice "balasan kosong" dimatikan.
- `services/agent/gemini_client.py` (`resume_agentic_stream`, cabang approval): `load_action_result` kini juga dipakai untuk Deny; hasil tersimpan menang atas `denied_by_user` dan `action_done` mengikutinya. Tidak ada jalur penyimpanan kedua.
- Tes: `test_resume_double_execution.py` (dari 11.2zb0, diubah ke perilaku baru + tes penjaga), `test_g4c_izin_tersimpan.py` (status aktivitas Deny kini `error` karena hasilnya `denied_by_user`).
- Skrip uji Electron: `apps/desktop/test/p11-2zb-deny-lokal.mjs`.

## Skenario sebelum/sesudah (tes offline, jalur nyata kecuali model dan efek tool)
| Skenario | Panggilan model | Eksekusi tool | Keadaan kartu |
|---|---|---|---|
| Deny (sebelum) | 1 per kirim (gagal bila model mati) | 0 | kembali `pending`, galat |
| **Deny (sesudah)** | **0** | 0 | checkpoint selesai, hasil `denied_by_user`, kirim ulang memutar receipt |
| Kedaluwarsa + Allow/Deny (sebelum) | 1 per kirim | 0 | `pending`, `approval_expired` tersimpan sebagai hasil aksi |
| **Kedaluwarsa + Allow/Deny (sesudah)** | **0** | 0 | checkpoint selesai, hasil `approval_expired`/`denied_by_user`, tidak disimpan di `pending_action_results` |
| Allow gagal lalu Deny (sebelum) | 1 | 1 | model diberi `denied_by_user` padahal tool sudah jalan |
| **Allow gagal lalu Deny (sesudah, penjaga)** | 1 | 1 (tidak ulang) | model diberi hasil tersimpan (`run: 1`), bukan `denied_by_user`; checkpoint selesai |
| Allow normal | 1 | 1 | tidak berubah |
| `save_action_result` gagal + Retry | 2 | **2** | **xfail tetap** (celah write-ahead, 11.2zc) |

## Uji Electron nyata (data sementara, tanpa kunci API)
`node apps/desktop/test/p11-2zb-deny-lokal.mjs` (UI di-build di worktree): kartu Run shell dengan `state.approval` nyata. Seed bawaan tidak punya `approval`, jadi skrip menyemai kartunya sendiri (satu segar, satu dengan `asked_at` 1 hari lalu) per tema.
- **28/28 cek lulus**, terang dan gelap. Per skenario (Deny, kedaluwarsa+Allow once): kartu tertutup; tidak ada `role=alert` galat; tepat 1 request `ask-user-response`; tanpa tombol Retry; baris "Denied echo hi" / "Allowed once echo hi" dengan blok hasil `Failed (denied_by_user)` / `Failed (approval_expired)` dan pesan penolakan.
- Foto: `light-deny-1-sebelum`, `light-deny-2-sesudah`, `light-expired-*`, `dark-deny-*`, `dark-expired-*` (`.png` di folder ini).
- Banner "Works is not connected to an AI provider yet" di atas chat adalah status penyedia bawaan, bukan galat jawaban.

## Revisi pemilik 2026-11-15: judul baris kartu kedaluwarsa
Kartu kedaluwarsa yang dijawab Allow kini berjudul "Expired echo hi" (bukan "Allowed once ..."); hasil tetap `Failed (approval_expired)`. Sumber judul = klien: `apps/ui/src/components/activity/approval-row.tsx` memakai "Expired" bila `error_code === "approval_expired"` (satu tempat; backend tidak diubah). Tes vitest ditambah di `approval-row.test.tsx` (3/3 lulus). Electron diulang hanya skenario kedaluwarsa (`P112ZB_ONLY=expired`), terang + gelap, 16/16 cek lulus termasuk cek judul baru; PNG `light-expired-*` dan `dark-expired-*` diganti.

## Offline
`cd services/agent && .venv/Scripts/python.exe run_offline_tests.py`: modul=356, test=5088, **failure=0, error=0**, skip=8, koneksi non-loopback diblokir 0.
Putaran pertama setelah perubahan menemukan 35 kegagalan karena `approval_choice` mengembalikan `deny` untuk jawaban non-izin (state tanpa `approval`); diperbaiki dengan syarat `approval.get("tool")` di `_local_approval_result`. `EXPECTED_CONTRACT_SHA256` tidak berubah (tidak ada perubahan API).

## Belum/Tidak dicek
- Catatan Deny dari pengguna ("what to do instead", `other_text`) masuk ke hasil tool pada baris aktivitas; model hanya melihatnya bila konteks giliran berikutnya memuat aktivitas. Tidak diuji dengan model sungguhan.
- Penyedia AI sungguhan tidak diuji (tanpa kunci): "tanpa panggilan model" dibuktikan lewat model palsu (0 panggilan) dan ketiadaan teks galat penyedia di Electron.
- Kartu `propose_plan` tidak berubah (jalur sendiri); Telegram/WhatsApp memakai endpoint yang sama, tidak diuji terpisah.
- Celah write-ahead (proses mati antara eksekusi dan penyimpanan) tetap terbuka: 11.2zc.
- vitest UI tidak dijalankan: klien tidak diubah.
- Tes `test_g4c_izin_tersimpan` gagal bila dijalankan sendiri dengan `python -m unittest` (butuh lingkungan harness), lulus dalam `run_offline_tests.py`; sudah demikian sebelum perubahan.
