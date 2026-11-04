# 14b.18 Perataan lapisan i18n (menyelesaikan N14b-22 dan janji 6f)

Rencana implementasi. Asal: temuan **N14b-22** di `docs/status/komparasi/14b-6.md` (baris 25) dan irisan **6f** di `rencana-14b.md:381` ("Lapisan `i18n.tsx` dihapus: `t()` diratakan menjadi string Inggris"). Pemilik memutuskan 2026-11-02 bahwa perataan menjadi fase tersendiri (codemod AST); keputusan 2026-11-04: **dijadikan sub-fase 14b.18, dikerjakan paling akhir** supaya tidak bentrok dengan sub-fase UI lain (terutama 14b.17).

Dibuat dari pembacaan kode `origin/main` setelah PR 229. Belum ada kode yang diubah. Semua angka dihitung ulang oleh pelaksana di awal (lihat §7).

## 1. Tujuan dan batasan
- **Tujuan:** hapus `lib/i18n.tsx` dan semua `useI18n()`/`t()`. Teks Inggris tertulis langsung di komponen.
- **Tidak berubah bagi pengguna:** tidak ada teks yang diubah, ditambah, atau dihapus (kecuali kunci yang terbukti tidak dipakai). Hasil tampilan harus **identik**.
- **Bukan tujuan:** menambah bahasa lain (keputusan 2026-10-20 sudah membuang kamus Indonesia dan pemilih bahasa), menulis ulang copy, atau merombak komponen.

## 2. Keadaan sekarang
| Hal | Nilai (audit 2026-11-04) |
|---|---|
| `lib/i18n.tsx` | 874 baris, kamus `en` ±779 kunci, konteks tetap `{ lang: "en", locale: "en-US", t: translate }` |
| Panggilan `t(` | 738 di 84 berkas |
| Berkas yang memanggil `useI18n` | 85 |
| Panggilan `t` dengan parameter `{n}` dst. | 104 |
| Panggilan dengan kunci non-literal | 23 (ternary, `t(variabel)`) |
| Kunci disusun dari template literal | ±10 (`bot.mode_${mode}`, `bot.goal_${phase}`, `bot.explainKind.${kind}`, `files.error.${code}`, `bot.todo_${status}`) |
| Kunci disimpan di data | `labelKey`, `promptKey`, `i18nKey`, `ACTION_KIND_LABEL`, `STATUS_LABEL`, `ROLE_LABEL_KEY`, `PROMPT_KEYS` dan sejenisnya |
| Ekspor lain | `TranslationKey` (11 berkas), `Translate` (6), `translate` (2, kode tanpa React), `Lang` (2), `getActionPromptTranslations`, `roleLabel` |
| Pemakai `lang` | `chat-artifact-chart/table`, `chat-bot-response`, `chat-composer`, `chat-history-search-modal`, `chat-reading-mode` (sebagian hanya untuk format tanggal) |
| Tes yang mengimpor `lib/i18n` | 2 |
| Penjaga teks Indonesia | `lib/no-indonesian-strings.test.ts` memindai seluruh `src`, sudah lulus |

## 3. Pendekatan (kunci dulu, baru hapus)

Satu prinsip: **teks tidak boleh berubah**. Tiga lapis pengaman:
1. **Potret teks sebelum** (17a-style): skrip yang menjalankan tiap layar dan mengekstrak semua teks yang tampil (`innerText` per route, termasuk dialog dan menu utama) disimpan sebagai berkas JSON.
2. **Codemod mekanis** hanya untuk kasus aman; sisanya tangan.
3. **Potret teks sesudah** dibandingkan dengan yang sebelum; selisih harus nol.

### Aturan perubahan per kasus
| Kasus | Sebelum | Sesudah |
|---|---|---|
| Kunci literal tanpa parameter | `t("bot.archiveTitle")` | `"Archived conversations"` (atau teks JSX bila di posisi anak) |
| Kunci literal dengan parameter | `t("bot.treeVersion", { n, total })` | `` `Version ${n}/${total}` `` |
| Kunci dalam ternary | `t(a ? "k1" : "k2")` | `a ? "teks 1" : "teks 2"` |
| Kunci dari template literal | `t(\`bot.mode_${mode}\`)` | konstanta peta `MODE_LABEL: Record<Mode, string>` di dekat pemakainya |
| Kunci tersimpan di data | `{ labelKey: "…" }` lalu `t(item.labelKey)` | ganti medan menjadi `label: "teks"`; pemakai membaca langsung |
| `getActionPromptTranslations(key)` | daftar terjemahan | ganti dengan satu string (hanya Inggris); periksa pemakainya satu per satu |
| `roleLabel(t, role)` | memakai `t` | versi tanpa `t`, peta peran → teks |
| Tanggal/angka memakai `lang`/`locale` | `lang` dari `useI18n` | konstanta `"en-US"` di satu berkas util (`lib/format.ts` bila sudah ada) |

Teks bertanda `{n}` yang dipakai dua tempat atau lebih menjadi fungsi kecil atau konstanta, bukan disalin ke dua tempat tanpa alasan.

## 4. Irisan

### 18a Persiapan
| Perubahan | Berkas | Tes |
|---|---|---|
| Hitung ulang semua angka §2 dan catat di PR | — | — |
| Skrip **potret teks** per layar: Electron/Chromium nyata, terang saja, semua route, dialog utama, menu utama, dengan data seed tetap; keluaran JSON ke `docs/design/potret-teks/sebelum.json` | `apps/ui/test/potret-teks.mjs` *(baru)* | Dijalankan dua kali berturut-turut: hasil harus sama persis (tidak acak) |
| Daftar **kunci mati** (ada di kamus, tak dipakai) dan **kunci ganda** (nilai sama) lalu hapus yang mati | `lib/i18n.tsx` | `npm run typecheck`, tes lulus |
| Inventaris tangan: 23 kunci non-literal, ±10 template literal, semua `*Key` di data, `getActionPromptTranslations`, `roleLabel`, `lang` | catatan di PR | — |

### 18b Codemod untuk kasus aman
Skrip `ts-morph`/jscodeshift (`apps/ui/scripts/flatten-i18n.mjs`, tidak disimpan di build) yang mengganti kunci literal (dengan atau tanpa parameter) dan ternary, menghapus `useI18n` yang tidak terpakai lagi, dan memangkas impor. Dikerjakan **per kelompok folder, satu PR per kelompok** agar bisa ditinjau:
1. `components/settings/*` dan `routes/settings*`
2. `components/knowledge/*`, `components/tasks/*`, `components/files/*`
3. `components/chat-*` (bagian terbesar, mungkin dipecah dua)
4. `components/activity/*`, `components/question-card/*`, `components/ui/*`, sisa `components/*`
5. `routes/*`, `lib/*`

Tes: skrip diuji dulu pada fixture kecil (tiap kasus di §3), lalu hasil tiap PR diperiksa dengan `npm run typecheck`, `lint`, `test`, dan potret teks.

### 18c Kasus tangan
Kunci dari template literal, kunci di data, `getActionPromptTranslations`, `roleLabel`, dan pemakai `lang`. Dikerjakan manual per kasus dengan aturan §3, dalam satu atau dua PR. Tes lama yang memakai `translate`/`TranslationKey` dipindah ke teks langsung.

### 18d Hapus lapisan dan gerbang
| Perubahan | Berkas | Tes |
|---|---|---|
| Hapus `lib/i18n.tsx` dan impornya | `lib/i18n.tsx` | typecheck |
| Gerbang: ESLint `no-restricted-imports` untuk `@/lib/i18n` dan `no-restricted-syntax` untuk panggilan `t(` dari `useI18n`; pemindai teks Indonesia tetap | konfigurasi lint, `no-indonesian-strings.test.ts` | Mutasi tangan: sisipkan impor `lib/i18n` lalu `t("x")`, tes/lint harus merah |
| **Potret teks sesudah** dibandingkan dengan `sebelum.json` | `docs/design/potret-teks/` | Selisih nol; bila ada selisih, tiap baris dijelaskan |
| Dokumen: `rencana-14b.md` (6f ditandai selesai di 14b.18, N14b-22 ditutup), `status/fase-14b.md`, `docs/code-map.md` bila menyebut `i18n.tsx`, laporan `komparasi/14b-6.md` | docs | — |

## 5. Verifikasi
1. `cd apps/ui && npm run typecheck && npm run lint && npm test && npm run build` di setiap PR.
2. **Potret teks** sebelum dan sesudah di setiap PR (hanya layar yang disentuh PR itu; di 18d seluruhnya). Selisih harus nol.
3. Sapuan `ui-sweep-scenarios.mjs`: tidak ada kegagalan baru.
4. Electron nyata, terang dan gelap, untuk 5 layar acak per PR: tidak ada teks hilang, tidak ada `bot.xxx` mentah, tidak ada `{n}` yang belum terisi.
5. Cari sisa: `rg 'useI18n|from "@/lib/i18n"|\bt\("'` tidak menemukan apa pun di 18d.

## 6. Cabang dan PR
Dikerjakan **setelah 14b.17 dan sub-fase UI lain merge** (§7). Cabang: `fase-14b-18a-persiapan`, `…-18b-<kelompok>` (5 PR), `…-18c-tangan`, `…-18d-hapus`. Berhenti di tiap PR untuk tinjauan pemilik. Merge hanya dengan izin dan CI hijau. Commit memakai `git -c user.name="RAFI RAHARJA" commit`. Dikerjakan di Sonnet (Opus hanya merencanakan).

## 7. Risiko dan hal yang harus diperiksa pelaksana
- **Konflik dengan sub-fase lain:** perubahan menyentuh ±84 berkas. Mulai hanya setelah 14b.17 dan sub-fase UI lain yang masih terbuka merge. Selama 18b berjalan, tidak ada PR UI lain yang dibuka; kalau ada, rebase dulu.
- **Kunci non-literal yang luput dari codemod:** hasil yang tertinggal terlihat sebagai galat tipe setelah `TranslationKey` dihapus (18d), jadi urutan hapus di akhir menjadi jaring pengaman.
- **Nilai kunci yang sama dipakai dua tempat dengan konteks berbeda:** tulis teksnya di kedua tempat; jangan menyatukan hanya karena sama.
- **`locale`/`lang`:** `chat-artifact-table.tsx:78` memakai `localeCompare(b, "id")`, locale Indonesia untuk pengurutan. Itu bukan teks, tetapi bertentangan dengan keputusan "hanya Inggris". Catat sebagai temuan kecil; ubah ke `"en"` hanya bila pemilik setuju (bisa mengubah urutan hasil).
- **Teks yang disuntik di prompt sistem atau backend** tidak termasuk (hanya `apps/ui`).
- **Tes snapshot atau tes yang mencari teks lewat kunci** harus dipindah ke teks langsung, tanpa menurunkan cakupan.
- **Perubahan teks tak sengaja** (mis. `{n}` terpotong, spasi): potret teks adalah pengaman utama; jangan dilewati.

## 8. Selesai bila
- `lib/i18n.tsx` terhapus; tidak ada `useI18n`, `t(`, `TranslationKey`, atau `translate` di `src`; gerbang lint dan tes menjaganya.
- Potret teks sebelum dan sesudah identik.
- Semua tes, lint, typecheck, dan build lulus; sapuan tanpa kegagalan baru.
- Irisan 6f ditandai selesai di `rencana-14b.md`, N14b-22 ditutup, laporan 14b.6 dikoreksi.
