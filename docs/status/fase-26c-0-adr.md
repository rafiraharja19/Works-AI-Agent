# Fase 26c.0: ADR dan mockup kartu Connect
- Status: berhenti (2 kali compact); menunggu main chat memecah sisa pekerjaan
- Diperbarui: 2026-12-03 (sesi 26c.0, Sonnet 5.5)
- Branch / worktree: claude/fase-26c-0-adr-f3aa12 di D:\VSCode\Works-AI-Agent\.claude\worktrees\fase-26-6c-dokumen-e20b56
- Langkah terakhir selesai: cek kode dan semua pertanyaan teks/visual ke pemilik (hasil di bawah)
- Langkah berikutnya: lihat "Sisa pekerjaan"
- Menunggu: main chat
- Rencana disetujui: docs/design/rencana-fase-26c.md
- Bahan: apps/ui/src/components/secret-card/secret-card.tsx, docs/design/works-design.md
- Aturan khusus alur: hanya dokumen, mockup, screenshot; berhenti di PR; jangan merge, jangan mulai 26c.1/26c.4

## Sisa pekerjaan (belum ada yang ditulis)
1. ADR §13 "ADR Fase 26c: kartu Connect connector/MCP" di akhir `docs/ARCHITECTURE.md`: kontrak `request_connection(server, reason)`, keadaan dari backend, `question.kind = "connect"`, resume diputuskan dari status `mcp_manager` (bukan teks jawaban), `needs_connection` untuk subagen, `requires.mcp` pada skill, kebijakan kanal, prinsip keamanan, hasil cek kode dan keputusan pemilik di bawah. Tambah satu baris di log keputusan `docs/design/works-design.md` Lampiran A (baris terakhir sekitar 575).
2. Berkas baru `docs/design/mockup-fase-26c.html`: 4 keadaan (sign_in, missing_env, approve dengan OSV, install) × 5 status (menunggu, berjalan, berhasil, gagal + Retry, dibatalkan), chat dan Inbox, terang dan gelap, 720 dan 1280. Aturan mockup: works-design.md §12. Salin token/komponen dari `docs/design/mockup-fase-25-34.html` (CSS baris 7–293; `chatFrame` ~333; kartu rahasia ~355–364; chips dan hash URL ~485–537). Jangan ubah mockup lain.
3. Screenshot terang+gelap ke `docs/design/screenshots/fase-26c-0/` (skrip Playwright atau `apps/desktop/test/cdp.mjs` yang menulis PNG), kirim ke pemilik lewat SendUserFile, agen melihat maksimal 2 gambar scale 0.5.
4. PR docs-only ke `main` (body diakhiri baris Claude Code), baca CI lewat tool ccd_pr, berhenti; merge hanya dengan izin pemilik.

Belum dibaca: aturan kerja di `docs/PLAN.md`.

## Hasil cek kode (services/agent)
### Tool MCP baru bisa dipakai di giliran yang sama sesudah resume: YA
- `chat_pipeline/resume_response.py:208-214` membangun ulang daftar tool setiap resume (`capabilities.gather("", True).tools()`), lalu diteruskan ke `resume_agentic_stream` (`:241-249`).
- `capabilities.py:126-153` (`:135` `mcp_manager.manager.tool()`, `:97-98` menambahkannya).
- `mcp_manager.py:437-439` `tool()`; `:472-484` full_tool dari `_registry`; `:405-424` `_rebuild_registry` dipanggil connect (`:370-371`) dan disconnect (`:377`); connect `:342-372` (False bila belum approved; OAuth tanpa token dan tanpa flow → `needs_sign_in`).
- `gemini_client.py:1153` `resume_agentic_stream`; `:1253` memakai tools baru; `:1273-1289` loop.
- Tanpa jeda TIDAK tersedia: daftar tool tetap per loop (`gemini_client.py:874-880`, `:1008-1023` mengembalikan `tool_unavailable`). Dispatcher memeriksa nama secara dinamis (`chat_pipeline/helpers.py:62, 90-91, 145-146`).
- Catatan: mode lazy (`mcp_manager.py:426-439`) hanya memberi META_TOOL; `system_instruction` dari giliran asal dipakai ulang (`gemini_client.py:1043, 1254`) sehingga petunjuk skill bisa basi (26c.4) dan hasil resume sebaiknya memuat nama tool; jeda approval tidak menaikkan `ask_round` (`:1044`, hanya `:921`); filter MAX_ASK_ROUNDS (`:1256-1264`) hanya membuang `ask_user_question` (`:662`); panggilan lain di batch yang sama mendapat `deferred` (`:1036-1037`).
- Titik sentuh 26c.1: cabang `request_connection` di `gemini_client.py:1195-1227` (tiru `request_secret` `:1199-1203`); `resume_response.py:198-206` (waiting_item) dan `:235` (`_local_approval_result`).

### OAuth `state` sekali pakai dengan TTL: ADA, tapi 5 menit
- `mcp_oauth.py:31` `FLOW_TIMEOUT_SECONDS = 300.0`; `:104-114` Flow; `:141-149` satu alur menunggu per server; `:162-174` `deliver` hanya menerima bila state cocok, belum kedaluwarsa, belum selesai (efektif sekali pakai, di memori); `:157-159` finish; `:187-195` menunggu 5 menit.
- `:177-184` `redirect_handler` membuka browser di mesin backend. Untuk kanal (26c.5) tautan harus dikirim, bukan dibuka, dan TTL perlu jadi ±10 menit.

### Lainnya
- `routers/admin.py`: `:149-162` advisory (status clean|advisories|malware|unchecked|skipped); `:165-174` approve (malware → 409 `package_malware`, audit, connect); `:186-200` PUT env → reconnect bila approved; `:243-269` oauth/start (400 `mcp_not_oauth`, 409 `mcp_not_approved`, 409 `mcp_oauth_waiting`); `:287-295` callback tanpa token, state wajib cocok.
- `mcp_manager.py:490-495` `status()`: id, connected, tools, error, warnings, needs_sign_in; belum ada `missing_env`. `tools_capabilities.py:87-96` hanya meneruskan id, status, transport, trusted_read_only, connected, tools (rencana baris 9 menyebut needs_sign_in/error: tidak sesuai).
- UI: `apps/ui/src/lib/settings-api.ts:428-432, 512-522` (teks advisory dan approve); `access-section.tsx:397-404`; `describe-error.ts:94`; `lib/card-utils.ts:5` `cardKind()`.
- Katalog: `curated_catalog.py:78-92` (command, args, url, auth, requires.env, api_hosts, read_tools) menjadi isi kartu install; `:95-100` id MCP = id server.

## Keputusan pemilik (AskUserQuestion, 2026-12-03)
1. Judul: sign_in "Sign in to {Name}"; missing_env "{Name} needs a key"; approve "Approve {Name}"; install "Install {Name}".
2. missing_env: satu field rahasia per variabel (label = nama variabel, tombol Show), tombol "Save and connect" aktif bila semua terisi; petunjuk "Works stores them encrypted on this computer. The model never sees the values."; Cancel.
3. approve: ringkasan OSV selalu terlihat: command/URL dalam blok mono + baris advisory sama dengan dialog Approve di Settings; malware: tanpa tombol Approve; tombol [Cancel] [Approve and connect].
4. install: dua klik: "Install" → kartu berubah ke keadaan approve dengan OSV → "Approve and connect". Isi kartu install: "From the Works catalog", command/URL mono (mis. `npx -y notion-mcp@1.4.1`), "Needs: NOTION_TOKEN", "Connects to: api.notion.com", "Sign-in: none".
5. sign_in: tombol awal "Sign in"; saat menunggu: "Waiting for you to finish signing in…" dengan spinner, tautan "Open the sign-in page again", [Cancel].
6. Berhasil: kartu melipat jadi satu baris aktivitas "✓ {Name} · Connected: N tools".
7. Gagal: judul "Couldn't connect to {Name}.", satu kalimat tetap per kode + lipatan "Details ▾" berisi kode galat teknis (pemilik memilih ini, bukan rekomendasi); tanpa pesan mentah server; [Cancel] [Retry].
8. Dibatalkan: satu baris aktivitas redup "– {Name} · Connection cancelled"; agent lanjut tanpa connector.
9. Alasan agent di subjudul: "{host atau penerbit} · {reason}" (mis. "mcp.notion.com · To read your meeting notes.").
10. Tombol utama: warna netral gelap seperti Save pada kartu rahasia.
11. Inbox: kartu penuh sama seperti di chat, di bawah nama percakapan (mis. "Meeting notes chat · 2 min ago").
12. Teks kanal (versi pendek): "Sign in to {Name} (one-time, 10 min, open on your PC): <link>"; keadaan lain: "Open Works on your PC to connect {Name}." (rencana menyebut "PC or web-remote"; teks pilihan hanya PC).
13. Teks berjalan: "Opening sign-in page…", "Saving key…", "Checking advisories…", "Installing…", "Connecting…".
14. Kalimat galat: sign_in_timeout "The sign-in timed out. Try again."; sign_in_denied "The server denied the sign-in. Try again."; key_not_saved "The key couldn't be saved. Check it and try again."; install_failed "The connector couldn't be installed. Try again."; connect_failed "The server didn't respond. Check your connection or key, then try again."; package_malware "This version is reported as malware, so Works did not install it." (tanpa Retry).

## Catatan
- ADR memakai §13 (§11–§12 dipakai PR #854/#855, §14 sesi 26b.0). Bentrok nomor dirapikan main chat.
