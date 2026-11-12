# G4c: jawaban izin disimpan backend · 2026-11-06

Perbaikan atas keputusan tambahan butir 1 di [G4b.md](G4b.md) (PR 281, "Merge, perbaiki nanti"). Tampilan tidak berubah dari G4b/mockup `docs/design/mockup-14b.html` (baris datar "◯ Allowed once **perintah**"); yang berubah adalah sumber datanya.

## Masalah
`lib/answered-approvals.ts` menyimpan jawaban izin di memori UI, dikunci menurut teks perintah (`target`). Akibatnya (1) baris "Allowed once" muncul di giliran lain yang menjalankan perintah sama padahal izin tidak diberikan di sana (informasi keamanan menyesatkan); (2) baris hilang saat aplikasi ditutup.

## Perbaikan
Jawaban dicatat **pada tool call yang meminta izin** dan ikut item aktivitas (stream dan riwayat). Item aktivitas mendapat bidang `approval: { decision: "allow_once" | "allow_chat" | "deny", answered_at: <ms epoch> }`.

| Lapisan | Perubahan |
|---|---|
| `gemini_client.py` | State jeda izin (`approval`) menyimpan `call_id` tool call. `resume_agentic_stream` meneruskan hasil tool yang disetujui/ditolak sebagai item `__tool_result__` (sebelumnya tidak ada, sehingga item `waiting_approval` dibuang saat resume dan panggilan itu hilang dari riwayat). |
| `tool_activity.py` | `ActivityTracker.adopt_answered(item, decision, answered_at_ms)`: memuat item yang menunggu izin, menandai `approval`, status kembali `running` sampai hasil tiba. |
| `chat_pipeline/resume_response.py` | Saat jawaban diterima, keputusan diturunkan dari `tools_local.approval_choice` (satu-satunya pengurai jawaban izin), frame `tool_activity` berisi `approval` dikirim ke stream, lalu hasil tool menutup item. Daftar akhir disimpan bersama pesan (`tool_activity`). Kartu Rencana (`propose_plan`) tidak ikut. |
| UI | `components/activity/approval-row.tsx` (baru) menggambar baris dari `item.approval`; `chat-message-item.tsx` menaruh satu baris per tool call yang dijawab di depan grup yang memuatnya. `lib/answered-approvals.ts` dihapus, `rememberApproval` di `chat.tsx` dihapus, `QuestionAnswered` kembali hanya untuk pertanyaan biasa. |

## Tanpa migrasi skema
`tool_activity` sudah berupa kolom JSON pada baris pesan (`messages.tool_activity`); bidang `approval` hanya menambah kunci pada objek item. Item lama tanpa `approval` tetap valid (tidak ada baris untuknya). Tidak ada migrasi.

## Perilaku
- Hanya tool call yang benar-benar dijawab punya `approval`; tool otomatis (`auto`), perintah sama di giliran lain, dan item yang belum dijawab tidak menampilkan baris.
- Judul: "Allowed once" / "Allowed for this chat" / "Denied" (pilihan Deny dan jawaban teks bebas/komposer = `deny`, sama seperti eksekusi di backend).
- Bertahan setelah muat ulang dan setelah aplikasi ditutup (tersimpan di DB bersama pesan).

## Uji
- Backend: `services/agent/test_g4c_izin_tersimpan.py` (jawaban tersimpan dan dikirim per tool call untuk tiga keputusan; perintah sama di giliran lain tanpa jeda izin tidak membawa jawaban; pelacak mencatat keputusan).
- UI: `approval-row.test.tsx`.
- Electron nyata (`npm run test:activity-interaksi`, terang dan gelap, `WORKS_DATA_DIR` sementara): izin dijawab → baris muncul; muat ulang dari riwayat → baris tetap; giliran lain dengan perintah sama tanpa izin → tidak ada baris. Riwayat pada skenario muat ulang disajikan lewat tiruan `/messages` dan `/active-path` di halaman (backend uji tanpa penyedia AI tidak bisa menghasilkan giliran sungguhan).
- `galeri-aktivitas.mjs` (skenario izin) disesuaikan: frame hasil membawa `approval`. Galeri penuh tidak dipotret ulang.

## Gerbang
Lihat bagian hasil di deskripsi PR.
