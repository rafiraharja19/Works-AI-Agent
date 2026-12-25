# 35.9 bagian B (B1 sampai B5): serah terima

Berhenti karena batas 2 kali compact. Cabang `fase-35-9-injeksi` (worktree `D:/Works-AI-Agent/fase-36-10b-stop`), task `task_714c1d97c52b`. PR **belum** dibuka. Temuan: [audit-35-9-b.md](audit-35-9-b.md). PR 🔒, jangan merge.

## Selesai: `e733b18c7` (backend B1, B2, B3, B5), sudah di-push

- **B1:** `tools_memory.py`: giliran tercemar kuat membuat `memory_save` masuk antrean (`learning.hold_memory`, `trigger_kind` "tool", status `pending_owner_approval`, audit `asked`); `about_me_update` ditolak `untrusted_source`.
- **B2:** `run_context.merge_taint` (yang kuat tidak tertimpa yang lemah), `subagents.py` menaikkan taint kuat ke induk, `background.py` menandai hasil `route="background_untrusted"` yang dibaca `side_proposals.history_turn`.
- **B3:** `bot_team_drafter.has_hidden`/`sanitize`, `bot_kickoff.py`, `bot_memory.escape_attr`.
- **B5:** `secret_patterns` (token bot Telegram, sandi di alamat, `mask_credentials`), dipakai ekspor Team di `routers/bot_teams.py`.
- Tes baru: `test_injection_35_9.py`, dua tes di `test_bot_kickoff.py`. Satu harapan lama di `test_full_access.py` diubah (`ext:subagent` menjadi `web:example.com`) karena perilaku B2.

### Keputusan B3 per field (salin ke dokumen audit)

- Ketat (semua Cc/Cf/Co/Cs ditolak atau dibuang): nama Bot, `role_tag`, nama Team, butir daftar.
- Panjang (`soul`, `description` Bot dan Team, `reason`): boleh baris baru, tab, ZWNJ, ZWJ, LRM, RLM, ALM. Bidi override/embedding/isolate dan karakter tag ditolak, jadi emoji bendera subdivisi ikut ditolak.

### Jalur tulis lain yang sudah diperiksa untuk B1

Catatan Team dan SOUL hanya ditulis lewat UI atau kartu yang disetujui pemilik (`propose_bot` tidak ditawarkan di giliran tercemar); skill create/update/propose masuk antrean persetujuan; item papan tidak disuntikkan ke prompt. Hanya `memory_save` dan `about_me_update` yang perlu gerbang.

## Verifikasi sejauh ini

- Tes baru gagal dulu (30 dijalankan: 8 gagal, 7 error), lalu lulus.
- Modul terkait dengan env runner: 1577 dijalankan, 1 gagal (harapan lama `test_full_access`), 7 dilewati. Setelah diperbaiki, `test_full_access` + `test_injection_35_9`: 84 lulus.
- `CRLF=0` pada diff.
- **Belum:** suite penuh (CI), typecheck, lint, Vitest, `text-sweep.test.ts`, screenshot.

Cara menjalankan modul terfokus (dari `services/agent`; `unittest` polos memberi gagal palsu):

```
.venv/Scripts/python.exe -c "import sys, run_offline_tests, unittest; unittest.main(module=None, argv=['x', *sys.argv[1:]])" test_injection_35_9
```

## Sisa

1. **B4** (belum ada edit). Model latar = `learning._model()` (`bot_look_around.py`, `bot_upkeep.py`); jangan ubah model yang dipakai. Data Bot tidak membawa nama model: tambah field (mis. `background_model`) di `routers/bots.py` (`list_bots`, `get_bot`, serta balasan create/patch/pindah yang mengembalikan `bot`) dan di `BotRecord` (`apps/ui/src/lib/bot-teams-api.ts:44`). Satu kalimat Inggris di `description` `PaneSwitch` "Suggest next steps" dan "Tidy memory" pada `apps/ui/src/components/settings/bot-automation.tsx` (baris "desktop app" untuk web remote terpisah). Tes: `bot-automation.test.tsx`, fungsi `mount`. `GET /api/roles` tidak cocok (tanpa fallback bawaan).
2. **B5 UI:** `apps/ui/src/components/settings/team-section.tsx:355`, keterangan "Save as template": sebut Soul ikut apa adanya (rahasia berformat dikenal tetap disensor, jadi tulis dengan akurat).
3. Screenshot B4 dan B5 (terang, gelap, 1280 dan 720) ke `docs/design/screenshots/35-9-injeksi/`.
4. typecheck, lint, `text-sweep.test.ts`, Vitest terfokus (`--maxWorkers=2`, cek memori bebas ≥ 900 MB). `node_modules` worktree ini sudah junction ke `fase-34-19b-tampilan-asli`; jangan tulis ke dalamnya.
5. Dokumen: `docs/security-model.md`; tutup T-1 di `docs/design/audit-22-1a.md` (baris 17-18, 21, 27, 29); tutup B1-B5 di `audit-35-9-b.md` dengan SHA.
6. Buka PR ke `main`, kawal `ci-ok` hijau, kirim `worker_done`.

## Di luar cakupan, belum diperbaiki (laporkan ke pemilik)

- `background._write_conversation` tidak memajukan `active_leaf_id`. Di mode pohon, riwayat percakapan latar kosong; `apps/ui/src/lib/chat/tree.ts:38` tampaknya melempar "Missing active path" (dibaca dari kode, belum dicoba di UI).
- Hasil `session_search` hanya ditandai `sessions`, bukan taint kuat.
- Tanda `untrusted` dari hasil latar hilang setelah pesannya keluar dari jendela riwayat (komentar `shortcut:` di `side_proposals.py`).
