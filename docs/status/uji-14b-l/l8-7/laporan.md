# L8.7 Kasus tangan (18c): laporan

Cabang `fase-14b-l8-7-kasus-tangan`, base `fase-14b-l8-integrasi` (sudah berisi L8.6a-e).

## Hasil
Tidak ada lagi impor `lib/i18n` di `apps/ui/src` selain berkas kamusnya (`node scripts/inventaris-i18n.mjs`: 0 panggilan `t(`/`translate(`, 0 ternary, 0 template, 0 non-literal, 0 impor). Kamus (800 kunci) masih ada dan dihapus di L8.8.

Pengerjaan (rincian aturan di `docs/status/keputusan-l8/l8-7.md`):
- Helper berparameter `t` kehilangan parameternya: `lib/activity/label.ts` (peta `RUNNING_LABEL`/`PAST_LABEL`/`TURN_LABEL`), `scenarioLabel`, `attachChatFile`, `statusLabel` subagen, `groupLabel`/`groupConversations` sidebar, `artifactTypeLabel`, `buildSectionPrompt`.
- Kunci di data/peta menjadi teks langsung: `ARTIFACT_TYPE_LABELS`, `STATUS_STYLE`, `ERROR_KEY`, `KIND_LABEL` (explain), `CALLOUT_LABELS`, `STATUS_LABEL` (stream), `ROLE_LABEL` (kode), `FORMATS` (ekspor), `MOVES` (side chat), sumber file (`label`), `FILE_ERROR_TEXT`, `MODE_LABEL`/`MODE_HINT` (`lib/work-mode.ts`), `GOAL_PHASE_LABEL`, `TODO_STATUS_LABEL`.
- `chat-store.ts` (`foundationError`) dan `chat-file-changes.tsx` (`translate`) diratakan dengan opsi baru codemod `--globals=`.
- `lang`/`locale` -> "en-US": `lib/format-message-time.ts`, `lib/chart-scale.ts`, `chat-history-search-modal`, `chat-composer` (pengenalan suara), `lib/chat-export.ts` (tabel Indonesia dihapus; `buildConversationExport` tanpa argumen `lang`; `chat-export.test.ts` ikut disesuaikan). `localeCompare(b, "id")` -> `"en"` (keputusan pemilik).
- Tes: `lib/activity/model.test.ts` tidak lagi mengimpor `translate`; memakai API tanpa `t`.

## Verifikasi
- `npm run typecheck` lulus; `npm run lint` 0 galat (39 peringatan lama).
- vitest `--maxWorkers=2` per folder: `lib/activity` 4/27, `lib/chat` 10/74, `lib/chat-export`+`chart`+`format`+`chat-store` 7/37, `components/chat-` 37/198, `activity` 7/62, `inspector` 8/64, `ui` 12/113, `question-card` 4/37, `routes` 7/49, `hooks` 1/8, `sidebar`+`side-chat`+`code-`+`model` 7/56, `scripts/flatten-i18n` 17 tes: lulus.
- Pemeriksaan teks kamus: semua 800 nilai kamus (potongan >= 3 karakter di luar `{param}`) masih ditemukan di `src` sebagai teks (skrip sementara, tidak di-commit).
- Potret teks penuh (156 layar) vs `sebelum.json`: **selisih nol** (termasuk `tasks:activity` kali ini). Urutan `localeCompare` tidak terlihat di layar seed.
