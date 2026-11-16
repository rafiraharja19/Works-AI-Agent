# L8.5 Persiapan perataan i18n (18a): laporan

Cabang `fase-14b-l8-5-persiapan`, base `fase-14b-l8-integrasi` (sudah berisi jalur K L8.1-L8.4 dan T-12).

## 1. Angka dihitung ulang (kode sekarang, setelah hapus kunci mati)
Dihitung `apps/ui/scripts/inventaris-i18n.mjs` (AST TypeScript, bukan grep). Angka §2 rencana 18 berasal dari audit lama dan sudah bergeser.

```
lib/i18n.tsx: 894 baris, 800 kunci kamus
panggilan t(/translate( : literal 838 (dengan parameter 128), ternary 17, template 7, lain 22
berkas useI18n: 92
berkas t: 93
berkas TranslationKey: 12
berkas Translate: 7
berkas translate: 2
berkas Lang: 2
berkas getActionPromptTranslations: 1
impor lib/i18n: 100 berkas
kunci mati: 0; kunci ganda (nilai sama): 37 kelompok
```

| Hal | Rencana (audit 2026-11-04) | Sekarang |
|---|---|---|
| Baris `lib/i18n.tsx` | 874 | 894 (setelah hapus 64 kunci; 959 sebelumnya) |
| Kunci kamus | ±779 | 800 (864 sebelum hapus 64 kunci mati) |
| Panggilan `t(` literal | 738 (semua jenis) | 838 literal, 128 dengan parameter |
| Ternary | (bagian dari 23 non-literal) | 17 |
| Template literal | ±10 | 7 |
| Non-literal lain | | 22 |
| Berkas dengan `useI18n` | 85 | 92 |
| Berkas mengimpor `lib/i18n` | | 100 |

## 2. Kunci mati dan ganda
- **64 kunci mati dihapus** dari `lib/i18n.tsx`. Kriteria konservatif: literal kunci tidak muncul di mana pun di `src`, dan tidak ada potongan template/string di `src` yang menjadi awalan kunci (kunci dinamis). `tsc --noEmit` lulus; tidak ada kunci mentah (`bot.x`, `act.x`, ...) di potret.
- **Kunci ganda (nilai sama): 37 kelompok**, tidak dihapus: aturan §7 rencana, teks ditulis di tiap tempat bila konteks berbeda. Daftar di bawah.

<details><summary>Kunci ganda</summary>

```
"Previous version": bot.treePrevious, bot.versions.previous, bot.explainPrev
"Next version": bot.treeNext, bot.versions.next, bot.explainNext
"Undo": bot.treeUndoEdit, bot.archiveUndo, act.undo, bot.sideChatUndo
"Cancel": common.cancel, bot.codeEditCancel, camera.cancel, bot.modeCancel, bot.explainCancel, bot.artifactActionConfirmNo
"Close": common.close, bot.imageLightboxClose
"Delete": common.delete, bot.actionKindDelete
"Send": bot.send, bot.sideChatSend
"Working…": act.working, act.running.other
"{n} tokens": usage.tokens, act.subagents.tokens
"Review": act.learned.review, bot.artifactQuizReview
"Auto": act.auto, bot.modelAuto, bot.mode_auto
"Plan": act.plan, bot.mode_plan
"Subagents": act.subagents.label, subagent.title
"Failed": act.subagents.failed, subagent.failed, bot.artifactStatusFailed
"Stop": browser.banner.stop, bot.codeRunStop
"Action": browser.activity.action, bot.artifactTypeAction
"Done": subagent.done, bot.goal_done, bot.todo_completed
"Stopped": subagent.stopped, act.stopped, bot.codeRunStopped, bot.goal_stopped
"Copy": act.copy, bot.explainCopy, bot.artifactCopy
"Copied": act.copied, bot.explainCopied
"Try again": bot.status.retry, bot.previewRetry, bot.artifactQuizRetry, bot.historySearchRetry
"Retry": bot.status.retryStopped, bot.explainRetry, bot.artifactRetry
"Diagram": bot.codeLabelDiagram, bot.mermaidFenceTitle, bot.artifactTypeDiagram
"Expand": bot.codeExpand, bot.sideChatExpand
"Download": bot.codeDownload, bot.artifactDownload, bot.exportDownload
"Edit": bot.codeEdit, bot.artifactActionEdit
"Preview": bot.codePreview, bot.codePreviewTitle, bot.filePreview
"Open": bot.artifactOpen, bot.fileOpen
"Copy answer": bot.sideChatCopy, bot.copyText
"Waiting for your answer": bot.goal_waiting, bot.statusAwaitingInput
"Progress": bot.todoTitle, bot.artifactTypeProgress
"Next": bot.artifactQuizNext, bot.carouselNextLabel, bot.askUserQuestionNext
"Question {current} of {total}": bot.artifactQuizStep, bot.askUserQuestionStep
"Back": bot.carouselPrevLabel, bot.askUserQuestionBack
"Skip": bot.askUserQuestionSkip, bot.suggestSkip
"New chat": bot.newChatTitle, shortcut.newChat
"Yesterday": bot.historyYesterday, bot.messageTimeYesterday
```
</details>

## 3. Inventaris kasus tangan (untuk L8.6/L8.7)
```
## ternary
components/activity/activity-compact.tsx:19
components/activity/activity-group.tsx:107
components/chat-archive-dialog.tsx:179
components/chat-archive-dialog.tsx:257
components/chat-archive-dialog.tsx:258
components/chat-archive-dialog.tsx:259
components/chat-artifact-webapp.tsx:442
components/chat-composer.tsx:589
components/chat-composer.tsx:634
components/chat-response-toc.tsx:86
components/chat-response-toc.tsx:99
components/chat-response-toc.tsx:138
components/chat-side-chat.tsx:404
components/chat-stream-status.tsx:104
components/chat-user-message.tsx:108
components/chat-user-message.tsx:156
lib/activity/label.ts:36

## template literal
components/chat-goal-bar.tsx:67 `bot.goal_${goal.phase}`
components/chat-mode-picker.tsx:62 `bot.mode_${mode}`
components/chat-mode-picker.tsx:69 `bot.mode_${mode}`
components/chat-mode-picker.tsx:85 `bot.mode_${item}`
components/chat-mode-picker.tsx:86 `bot.modeHint_${item}`
components/chat-todo-progress.tsx:35 `bot.todo_${item.status}`
components/chat-toolbar-actions.tsx:24 `bot.mode_${mode}`

## non-literal lain
components/activity/activity-compact.tsx:15 t(`act.running.${item.kind}` as TranslationKey)
components/chat-artifact-action.tsx:184 t(ACTION_KIND_LABEL[op.kind] ?? "bot.actionKindCreate")
components/chat-artifact-card.tsx:34 t(key)
components/chat-artifact-status.tsx:57 t(style.labelKey)
components/chat-code-block.tsx:819 t(ROLE_LABEL_KEY[meta.role])
components/chat-explain-markers.tsx:57 t(`bot.explainKind.${note.kind}` as TranslationKey)
components/chat-explain-markers.tsx:146 t(ERROR_KEY[code] ?? "bot.explainErrGeneric")
components/chat-export-dialog.tsx:143 t(name)
components/chat-export-dialog.tsx:146 t(name)
components/chat-export-dialog.tsx:147 t(hint)
components/chat-markdown.tsx:214 t(config.i18nKey)
components/chat-stream-status.tsx:93 t(STATUS_LABEL[status])
components/chat-stream-status.tsx:174 t(STATUS_LABEL[selected.status])
components/files/attach-menu.tsx:78 t(`files.error.${error.code}` as TranslationKey)
components/files/attach-menu.tsx:86 t(`files.error.${error.code}` as TranslationKey)
components/files/attach-menu.tsx:146 t(source.labelKey)
components/side-chat-layout-menu.tsx:56 t(key)
lib/activity/label.ts:28 t(`act.running.${running?.kind ?? "other"}` as TranslationKey)
lib/activity/label.ts:38 t(`act.past.${kind}${n === 1 ? "One" : "Many"}` as TranslationKey, { n })
lib/activity/label.ts:61 t(`act.turn.${kind}${n === 1 ? "One" : "Many"}` as TranslationKey, { n })
lib/chat/sections.ts:89 t(PROMPT_KEYS[action], {
    title: JSON.stringify(boundedText(section.title, 20
lib/files/use-save-file.ts:23 t(`files.error.${result.code}` as TranslationKey)

## kunci di data (medan *Key)
components/chat-artifact-status.tsx:25 labelKey: "bot.artifactStatusPending"
components/chat-artifact-status.tsx:26 labelKey: "bot.artifactStatusActive"
components/chat-artifact-status.tsx:27 labelKey: "bot.artifactStatusCompleted"
components/chat-artifact-status.tsx:28 labelKey: "bot.artifactStatusFailed"
components/chat-markdown.tsx:52 i18nKey: "bot.calloutNote"
components/chat-markdown.tsx:53 i18nKey: "bot.calloutTip"
components/chat-markdown.tsx:54 i18nKey: "bot.calloutWarning"
components/chat-markdown.tsx:55 i18nKey: "bot.calloutImportant"
components/chat-markdown.tsx:56 i18nKey: "bot.calloutSuccess"
lib/files/sources/camera.ts:9 labelKey: "files.source.camera"
lib/files/sources/local.ts:28 labelKey: "files.source.local"
```

Catatan khusus:
- **`roleLabel(t, role)`**: kamus tidak punya kunci `role.*`, jadi fungsi ini praktis hanya mengkapitalkan huruf awal `role`. Padanan tanpa `t`: `role.charAt(0).toUpperCase() + role.slice(1)`.
- **`getActionPromptTranslations(key)`** dipakai satu berkas; mengembalikan `[en[key]]`.
- **`lang`/`locale`** dipakai `chat-artifact-chart/table`, `chat-bot-response`, `chat-composer`, `chat-history-search-modal`, `chat-reading-mode`, `lib/chat-export.ts`, `lib/format-message-time.ts` (tipe `Lang` di dua berkas terakhir). Keputusan pemilik: `localeCompare(b, "id")` di `chat-artifact-table.tsx` menjadi `"en"` (L8.7).
- Pemakai tes: `hooks/use-shortcut.test.tsx` dan `lib/activity/model.test.ts` mengimpor `lib/i18n`.

## 4. Potret teks
`apps/ui/test/potret-teks.mjs`: Electron nyata, tema terang, 1280x800, reduced-motion, data seed `seed_ui_audit.py --demo` di folder sementara (di luar repo, bukan data nyata). Mencatat `innerText` dan atribut `aria-label/title/placeholder/alt/value/option` per layar, gabungan semua posisi gulir, termasuk: 14 rute dan tab (Knowledge, Skills & tools, Tasks), 17 pane Settings, Pair, halaman tidak ditemukan, 13 percakapan seed (termasuk arsip), tiap menu/popup yang dibuka pemicunya (hanya dibuka, tidak ada item diklik), dan overlay Ctrl+K, Ctrl+/, Ctrl+Shift+A. Durasi, jam, tanggal, uuid, port, dan jalur folder data dimasker. Pembanding: `--diff a.json b.json [--only prefix]` (urutan baris diabaikan; jumlah baris dihitung).
Keluaran: `docs/design/potret-teks/sebelum.json` (156 layar). Belum dicakup: menu aplikasi native, hover/tooltip, dialog yang butuh klik item, keadaan galat.

### Determinisme (dua run berturut-turut)
Hasil: **sama kecuali satu layar**, `tasks:activity`. Satu run memuat baris "Chat task · stream_error" tambahan (8 vs 7 item): efek samping backend (percobaan run goal tanpa provider saat percakapan ber-goal dibuka), bergantung waktu. Sumber selisih lain yang ditemukan dan sudah ditutup: kunjungan pertama saat backend dingin (pemanasan semua layar dan percakapan), daftar yang divirtualisasi (gabungan posisi gulir), urutan baris dengan stempel waktu sama (pembanding abaikan urutan), "just now", port. **Sisa:** `tasks:activity` (dan turunannya) boleh dikecualikan dari pembandingan di L8.6-L8.8 atau dijelaskan barisnya satu per satu; teks pada layar itu sendiri berasal dari kunci biasa.

## 5. Verifikasi
- `npm run typecheck`: lulus. `npm run lint`: 0 galat (39 peringatan lama).
- vitest per berkas: `use-shortcut.test.tsx`, `lib/activity/model.test.ts`, `lib/no-indonesian-strings.test.ts`, `design-tokens.test.ts`, `lib/motion.test.ts`: 146 lulus (`--maxWorkers=2`).
- Potret pada build setelah penghapusan kunci: tidak ada kunci mentah. `sebelum.json` final diambil ulang setelah jalur K merge (sudah termasuk di sini); tidak perlu ulang kecuali integrasi berubah lagi sebelum L8.6a.
