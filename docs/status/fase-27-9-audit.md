# Fase 27.9: audit keamanan & kualitas Fase 27 (dokumen saja)

- Status: **selesai audit, siap PR dokumen ke `main` (menunggu CI `ci-ok` hijau dan uji live pemilik)**
- Diperbarui: 2026-12-08 WIB (Works Auditor, Gemini 4 Neon, item papan 67)
- Branch / worktree: `fase-27-9-audit` di `D:\Works-AI-Agent\fase-27-9-audit`
- Acuan: `docs/design/rencana-fase-27-36.md` (§3 butir A1–A4, §5 Fase 27), `docs/design/audit-fase-26b.md`

## Lingkup yang diaudit (PR sudah merge)
- PR #874 (`4fbd9f22`) — 27.1 A1 zoom gambar (`apps/ui/src/components/chat-file-preview-panel.tsx`)
- PR #878 (`a9f7e8db`) — 27.3 A3 sinkron Appearance (`apps/ui/src/lib/appearance.ts`, `apps/ui/src/main.tsx`, `apps/ui/src/components/side-chat-window.tsx`)
- PR #880 (`92ce8ace`) — 27.4 A4 backend STT `POST /api/stt` (`services/agent/routers/stt.py`, `services/agent/main.py`)
- PR #883 (`4fe41458`) — 27.5 A4 UI mikrofon `MediaRecorder` + `Settings > Chat > Voice & Input` (`apps/ui/src/components/chat-composer.tsx`, `apps/ui/src/components/settings/chat-section.tsx`)
- PR #884 (`59ecad3c`) — 27.2 A2 izin WhatsApp pola `claim → finalize` (`services/agent/whatsapp_gateway.py`)

## Ringkasan hasil audit
- **Verdict:** **lulus dengan catatan rendah (menunggu uji live pemilik)**.
- **Temuan tinggi:** 0 (tidak ada eskalasi `ask` blokir).
- **Temuan sedang:** 0.
- **Temuan rendah / catatan:** 5 (`R1`–`R5`, rincian `file:baris` dan jalur penyalahgunaan ada di `docs/design/audit-fase-27.md`):
  - `R1`: `/pause` dan `/new` terhalang saat kartu izin WhatsApp `pending` (`whatsapp_gateway.py:297-310, 395-398`).
  - `R2`: validasi durasi wadah biner WebM/Ogg bersifat *best-effort* pada header/chained Ogg manipulatif (`routers/stt.py:328-567`), tertahan token lokal + 5 MB + 20 req/mnt.
  - `R3`: tombol Mic tetap tampil di `web-remote` walau `/api/stt` ditolak `403`, dan auto-stop 120 dtk UI dapat sedikit melampaui 120,0 dtk pada flush WebM (`chat-composer.tsx:555-561, 614-621`, `routers/stt.py:561`).
  - `R4`: klik ganda saat `getUserMedia` pending dapat menimpa ref stream/recorder pertama (`chat-composer.tsx:571-613`).
  - `R5`: risiko sisa terdokumentasi untuk `autoSend` (mati bawaan, termasuk interpretasi `/auto`) dan pengiriman audio pada kunci Gemini free tier.
- **Metodologi:** `securitymaxxing` tidak tersedia di agen ini; telaah manual setara (`diff`, `llm`, `secrets`, `authz`) dilakukan dan dicatat lengkap di laporan. Tidak ada kode produk yang diubah.

## Keluaran dokumen
- `docs/design/audit-fase-27.md` *(baru)* — laporan audit lengkap + **CHECKLIST UJI LIVE PEMILIK** (izin WhatsApp & STT).
- `docs/status/fase-27-9-audit.md` *(baru)* — berkas status irisan ini.
- `docs/security-model.md` — tambah §6 (Fase 27: izin WhatsApp `claim → finalize` & input suara STT + risiko sisa).
- `services/agent/docs/tools-and-permissions.md` — perbarui alur persetujuan (27.2 WhatsApp `claim → finalize`) dan catat batas input suara `POST /api/stt` (27.4/27.5).
- `docs/uji-kapabilitas.md` — perbarui `C18-12` (sesuai 27.2 tanpa deny diam-diam) dan tambah kasus uji `C18-24` (27.2 izin WhatsApp) serta `C12-29` & `C12-30` (27.4/27.5 STT).
- `docs/PLAN.md` — perbarui baris status Fase 27.

## Langkah berikutnya
- Verifikasi uji sinkronisasi & kebersihan dokumen (`test_docs_sync.py`, `test_repo_hygiene.py`).
- Buka PR dokumen `fase-27-9-audit` → `main`, pantau CI `ci-ok` sampai hijau, lalu lapor `worker_done` (berhenti di PR; menunggu izin merge dan eksekusi checklist uji live pemilik).
