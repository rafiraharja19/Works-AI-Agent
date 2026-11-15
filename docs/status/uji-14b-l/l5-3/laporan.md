# Laporan 14b-L L5.3: baris delegasi "Profil · tugas"

Branch `fase-14b-l5-3-baris-delegasi`.

## Berkas
- `apps/ui/src/components/activity/delegation-rows.tsx`: baris subagen = `SubagentAvatar` 16 px (mockup `.av` 16 px di baris chat) + "Profil · tugas" (`truncate` + `title` teks penuh). Ikon/tint dicari dari `GET /api/subagents/profiles` (kunci query `subagent-profiles`, sama dengan kartu rail) berdasar nama profil; tak ketemu = `Bot`/neutral. `running` = status running/started.
- `apps/ui/src/lib/activity/run-state.ts`: `SubagentRun.task?` + `parseSubagentActivity` membacanya (field L1.3). Run lama tanpa `task` = nama profil saja.
- `apps/ui/src/components/activity/delegation-rows.test.tsx`: +2 tes (task/ellipsis/tooltip/tanpa task; ikon-tint + running + label aksesibel).
- `apps/desktop/test/l5-3-baris-delegasi-interaksi.mjs`: uji Electron nyata (stream tiruan, data seed sementara).
- Tangkapan: `light|dark-running.png`, `light|dark-selesai.png`.

## Hasil
- vitest activity + lib/activity + design-tokens: 89/89 hijau. `npm run lint`: 0 galat (38 warning lama). tsc: lihat catatan PR.
- Electron nyata, terang + gelap: 8/8 OK (baris "Researcher · Harga GPU" avatar berdenyut; task panjang terpotong + tooltip penuh; run tanpa task = "run-lama", avatar diam; selesai = berhenti berdenyut).

## Keputusan/catatan
- Ikon status (spinner/centang/X) diganti avatar (mockup tak punya ikon status); status gagal tetap lewat teks "Failed", berjalan lewat denyut avatar.
- Avatar 16 px lewat `className="size-4"` (SubagentAvatar tidak diubah); ikon di dalamnya tetap 13 px (mockup 10 px) karena ukuran ikon tetap di komponen.
- Frame tidak membawa ikon/tint, jadi di-join dari daftar profil; sebelum daftar termuat avatar sempat neutral/Bot sesaat.
- `chat-message-item.tsx` tidak disentuh.

## Belum/Tidak dicek
Lebar selain 1280; pencocokan visual piksel vs mockup; delegasi nyata dengan model (tidak ada penyedia di data seed).
