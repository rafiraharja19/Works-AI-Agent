# Audit pane Settings › Models & keys, dan usulan versi ringkas

Status: **bentuk pane disetujui pemilik 2026-11-19** (jawaban atas tujuh pertanyaan, §6); dua pertanyaan baru tentang grup model menunggu pemilik (§6.2). Hanya dokumen dan mockup; tidak ada kode aplikasi yang diubah. Mockup: [mockup-fase-22.html](mockup-fase-22.html), pane "Models & keys" (tiga segmen). Tangkapan layar: `docs/status/komparasi/bukti/22-mk-mockup/`. Usulan perubahan rencana: [rencana-fase-22.md](rencana-fase-22.md) §5 (baris 22.2-r, ditandai "usulan, menunggu pemilik").

Keluhan pemilik: pane terlalu panjang; kartu model dan kartu lain memenuhi halaman. Keputusan pemilik 2026-11-19 yang menjadi dasar usulan: (1) satu kartu "Models", satu baris per model, klik membuka detail di tempat, satu baris terbuka sekaligus; (2) segmented control di puncak pane: Providers & models / Roles / API keys; (3) API keys satu kartu, baris per kunci, dikelompokkan per kegunaan, "Add another key" dan rujukan `secret:` di balik "Advanced", token Telegram hanya di Remote; (4) kolom cari di daftar model selalu ada.

## 1. Inventaris sekarang

Rute: `routes/settings.tsx:31-37` (`ModelsAndKeys` = `ProvidersSection` lalu `KeysSection`, jarak antarbagian 16 px), entri pane `settings.tsx:52`, daftar pane panjang `settings.tsx:68` (`LONG_PANES`, navigasi antarkartu 14g). `settings-index.ts:19-20` memetakan kedua berkas ke pane `models`.

### 1.1 `providers-section.tsx` (544 baris)

`ProvidersSection` (`:535-544`) merender tiga bagian berurutan: `ProvidersCard`, `ModelsCards`, `RolesCard`.

| Kartu / bagian | Baris | Isi | Tombol (per kemunculan) |
|---|---|---|---|
| Providers (`ProvidersCard`) | 132-221 | kepala "Providers · N connected"; satu baris per provider (titik status, nama, detail, daftar kunci bila > 1) | kepala: **Add provider** (`:141`, secondary); tiap baris: **Re-enable keys** (`:179`, bersyarat), **Edit / Replace key** (`:188`), **Delete** (`:192`, bukan bawaan) = hingga **3** |
| Form provider (`ProviderForm`) | 35-124, dibuka `:213` | 9 kolom: ID, Name, Type, Base URL, Key reference, Extra keys, Key order, Daily request limit, Enabled (`:73-113`); deskripsi panjang di Extra keys dan Key order | Cancel (`:115`), Add provider / Save changes (`:118`) |
| Pengantar model | 370-375 | kalimat "Gemini models that are not listed here still work…" (`:371`) dan **Add model** (`:372`) | 1 |
| Form model (`ModelForm`) | 223-294, dibuka `:376` | 6 kolom: Model ID, Provider, Name at the provider, Max output tokens, USD input, USD output (`:264-282`) | Cancel (`:285`), Add model / Save changes (`:288`) |
| **Satu kartu per model** (`ModelCard`) | 296-360, dipakai `:382` | judul = id model, catatan = provider; kalimat "What this model can do." (`:329`) + nama jarak jauh + harga + lencana biaya; baris **Vision** (Switch, `:335`); baris **Max output** bila ada (`:356`) | kepala: **Edit** (`:308`), **Delete** (`:311`) |
| Roles (`RolesCard`) | 513-533 | empat baris tetap (`ROLE_ROWS` `:391-396`: Chat, Fast tasks/titles/risk check, Images, Subagents) ditambah peran lain yang ada; kalimat penutup 3 baris (`:529`) | tiap baris (`RoleRow` `:475-511`): pemilih model (`:489`), **Fallbacks** (`:500`); bila terbuka (`RoleEditor` `:411-473`): daftar urut dengan ✕ per model (`:438`), pemilih "Add a model…" (`:449`), menu ⋯ "Order by cost" (`:458`) |

### 1.2 `keys-section.tsx` (194 baris)

| Kartu / bagian | Baris | Isi | Tombol |
|---|---|---|---|
| API keys (`KeysSection`) | 171-194 | kepala; kalimat 2 baris (`:177`); satu `SecretRow` per rahasia; baris "Storage: … Backups never include keys." (`:182`); kosong: "No keys known." (`:186`) | — |
| Baris kunci (`SecretRow`) | 20-115 | label, lencana sumber, "…abcd", rahasia internal (hanya Developer mode, `:42`); catatan Groq (`:71-73`); **form terbuka bawaan bila kunci belum ada** (`:74`: `replacing \|\| !secret.stored`) berisi kolom + Save; catatan `.env` (`:112`) | menu ⋯ (`:43`: Replace, Test, Remove); Save (`:97`); Cancel (`:100`, hanya saat Replace) |
| Add another key (`AddSecretForm`) | 120-169 | kartu sendiri, **selalu terbuka**: kalimat penjelas 2 baris dengan `secret:` (`:140-142`), dua kolom (`:143`, `:157`), galat nama (`:156`) | **Add key** (`:161`) |

Rahasia yang dikenal backend (`services/agent/secret_store.py:29-36`, selalu tampil walau kosong): Google Gemini, Groq, Anthropic, Tavily (web search), Telegram bot, Claude Code token. Ditambah kunci bernama bebas. Jadi pada pemasangan baru ada **enam baris** dan sebagian besar punya form terbuka.

### 1.3 Hitungan

- Kartu di pane: 1 (Providers) + N (satu per model) + 1 (Roles) + 1 (API keys) + 1 (Add another key) = **N + 4 kartu**, ditambah form yang terbuka.
- Tombol yang terlihat tanpa interaksi (3 model, 2 provider, 6 kunci dengan 4 belum diisi): Add provider 1, Add model 1, model 3×2 = 6, provider 2×2 = 4, Fallbacks 4, Save di baris kunci 4, ⋯ kunci 2 (yang sudah diisi), Add key 1 = **±23 tombol** (belum menghitung Switch Vision dan form yang dibuka).

## 2. Perkiraan tinggi halaman

Angka "sekarang" adalah **estimasi dari kelas CSS** (padding `py-[9px]`, kepala kartu 41 px, baris 46-56 px, kartu model ≈ 150 px ditambah jarak 12 px), bukan ukuran di Electron; 22.2-r mengukur ulang di Electron sebelum dan sesudah. Angka "usulan" **diukur** pada mockup di Chromium (Edge headless, lebar jendela 720, termasuk judul pane, segmen, dan baris navigasi pane ±52 px; terang dan gelap sama; data contoh 25 model: Gemini 3, Groq 4, OpenRouter 12, Ollama 6).

| Model terdaftar | Sekarang (semua bagian, scroll satu halaman) | Usulan, segmen Providers & models (grup bawaan: hanya yang pertama terbuka) | Usulan, semua grup terlipat | Usulan: Roles | Usulan: API keys |
|---|---|---|---|---|---|
| 3 | ≈ 1.900-2.000 px | **988 px** | ≈ 930 px | 640 px | 861 px (942 px dengan Advanced) |
| 10 | ≈ 3.050-3.100 px | **1.112 px** | ≈ 977 px | 640 px | 861 px |
| 25 | ≈ 5.450-5.550 px | **1.112 px** | 977 px | 640 px | 861 px |

Keadaan lain pada 25 model (lebar 720): satu grup besar (12 model) terbuka = 1.509 px; dengan "Show all 12 models" = 1.689 px (terburuk); satu baris model terbuka menambah ≈ 358 px.

Rincian estimasi sekarang: tetap ≈ 1.450 px (Providers 3 baris ≈ 180, pengantar model ≈ 40, Roles ≈ 315, API keys ≈ 600 karena form kunci terbuka, Add another key ≈ 250, jarak ≈ 60) ditambah ≈ 160 px per model. Satu baris model terbuka di usulan menambah ≈ 360 px. "Show all" pada grup 12 model menambah 4 × 45 px.

Dampak: tinggi segmen tidak lagi tumbuh bersama jumlah model pada keadaan bawaan (hanya grup pertama terbuka, tiap grup memuat paling banyak delapan baris sampai pemilik menekan "Show all"), dan Fase 22 menambah isi tanpa memperpanjang halaman karena kartu baru masuk ke segmen yang sudah ada.

## 3. Masalah ringkas lain

| # | Temuan | Lokasi | Usulan |
|---|---|---|---|
| M-1 | **Satu kartu per model** menggandakan kepala, kalimat, dan jarak; tinggi tumbuh linear. | `providers-section.tsx:296-360, 382` | Satu kartu "Models", baris per model, detail accordion (keputusan 1) |
| M-2 | **Teks berulang**: "What this model can do." (`:329`) tidak berisi apa-apa; deskripsi peran mengulang judulnya ("Fast tasks, titles and risk check" + hint "Cheap, fast tasks, titles and the Auto mode risk check", `:393`); catatan Groq di API keys (`:72`) mengulang isi tab Models; "Add another key" menjelaskan `secret:` dua kali (`keys-section.tsx:141`, dan lagi di `providers-section.tsx:91`). | lihat kolom | Hapus kalimat kosong; judul peran "Fast tasks", hint "Titles and the Auto mode risk check"; satu penjelasan `secret:` di "Advanced" |
| M-3 | **Deskripsi panjang** di form provider: Extra keys 3 kalimat, Key order 2 kalimat (`:94`, `:97`). | `providers-section.tsx:94-97` | Pindah ke "Advanced…" (22.2-d) dan ringkas jadi satu kalimat |
| M-4 | **Tombol > 2 per baris (KU-1)**: baris provider punya hingga 3 (Re-enable keys, Edit, Delete, `:179-206`); kartu model 2 tombol di kepala ditambah Switch; baris peran: pemilih + Fallbacks (+ menu di dalam). | `:177-208`, `:307-325` | Provider: **Edit** + menu ⋯ (Re-enable keys, Delete…). Bila kunci ditolak: tombol tunggal "Replace key" + ⋯. Model: tanpa tombol di baris, Save changes + ⋯ di detail |
| M-5 | **Form terbuka bawaan**: baris kunci yang belum diisi langsung menampilkan kolom + Save (`keys-section.tsx:74`); kartu "Add another key" selalu terbuka (`:128`), melawan KU-1 (form tertutup bawaan). | `keys-section.tsx:74, 128-166` | Baris belum diisi hanya tombol "Add key" yang membuka kolom; Add another key di balik "Advanced" (keputusan 3) |
| M-6 | **Tombol Add provider tertulis `secondary`** (`providers-section.tsx:141`), padahal §11 `apple-design.md` (2026-10-24) dan mockup 22.2-d menyebutnya satu-satunya primary pane. `primary-buttons.test.ts:38` mengizinkan maks 1 di berkas ini, jadi tes tidak menangkapnya. | `:141` | 22.2-r menjadikannya `primary` |
| M-7 | **Tiga cara melihat kunci** untuk satu fakta: daftar kunci di kartu Providers (`:160-175`), baris di API keys, dan Key reference di form. Pemilik harus berpindah kartu untuk tahu apakah provider siap. | `:160-175`, `keys-section.tsx` | Kunci per provider diringkas di baris provider ("2 keys · rotates on limit"); rincian per kunci di segmen API keys |
| M-8 | **Token Telegram di pane yang salah** (S-06): `telegram_bot_token` tampil di API keys padahal dipakai kanal Remote. | `secret_store.py:35` (daftar), `keys-section.tsx:181` | Disaring di UI; hanya di Remote (22.2-d) |
| M-9 | **Kunci Claude Code token** masih tampil walau Fase 23 menghentikan pemakaiannya (K-4, 23-g). | `secret_store.py:36` | Mockup menampilkannya di grup "Coding agents" bertulisan "No longer used" sampai 23-g (pertanyaan 7) |
| M-10 | **Daftar model tanpa pencarian**; pada 25 model pemilik harus menggulir untuk menemukan satu model. | `ModelsCards` `:364-388` | Kolom "Search models" selalu ada, dengan hitungan "N of M" (keputusan 4, K7 `ListToolbar`) |
| M-11 | **Teks baku mengandung id mentah**: baris model memajang id provider penuh dan nama jarak jauh dalam satu kalimat (`:330`). | `:328-333` | id di baris sebagai teks mono, nama jarak jauh hanya di detail |
| M-12 | **Pelingkupan tes**: `keys-section.test.tsx`, `providers-cost.test.tsx`, `providers-keys.test.tsx` menembak kartu model satu-satu dan tombol Delete/Edit di kepala kartu; akan ikut berubah di 22.2-r. | `components/settings/*.test.tsx` | Tercantum di kolom Test 22.2-r |

## 4. Irisan Fase 22/23 yang mengubah pane ini

Berkas: `providers-section.tsx` (PS), `keys-section.tsx` (KS), `routes/settings.tsx` (RS), `lib/settings-api.ts`, `settings-index.ts`.

| Irisan | Perubahan pada pane | Berkas pane | Dampak usulan |
|---|---|---|---|
| 22.2-a, -b, -c | Backend: preset, uji sambungan, tambah cepat; tanpa UI | — | Tidak ada |
| **22.2-d** | Sheet tiga langkah (Add provider), "Advanced…" membuka form lama; kunci dikelompokkan per kegunaan, "Add another key" dan `secret:` di balik "Advanced"; token Telegram hanya di Remote (S-06); banner "Finish setup" membuka sheet (P-03); deskripsi peran tidak mengulang judulnya | PS, `provider-quick-add.tsx` *(baru)*, KS, `setup-banner.tsx` | **Sebagian besar sudah dilakukan oleh 22.2-r** (pengelompokan kunci, Advanced, deskripsi peran). 22.2-d tinggal sheet, banner, dan penyaringan Telegram |
| **22.2-e** | Kartu "Model catalog" (waktu pembaruan, Refresh, keadaan gagal, sakelar "Refresh automatically"), pemilih sumber harga per model (`app_settings`, satu kunci per model), harga katalog mengisi langkah 3 sheet dan harga kosong, lencana "OpenRouter price, not direct" | PS, `model_catalog.py`, migrasi `price_source` | Kartu masuk ke segmen Providers & models di bawah Models; pemilih ada di detail baris model (pertanyaan 2). Mockup 22.2-e sudah tergambar di sini, jadi langkah "mockup lalu berhenti" 22.2-e dapat dianggap terpenuhi bila pemilik menyetujuinya |
| 22.6-e | Baris Brave Search (K-16) di API keys | KS | Masuk grup "Web search" |
| 23-d | Nama model ramah dan tanda "needs a key" di `model-picker.tsx` (C-02); data model sama dengan daftar Models | `model-picker.tsx` | Tidak menyentuh pane; memakai nama dan harga yang sama |
| 23-g | Works berhenti menyimpan token Claude | KS, `secret_store.py` | Baris "Claude Code token" dihapus |
| 22.6-d | Pane Usage membaca biaya; catatan "Some prices come from the model catalog (estimates)" | `usage-section.tsx` | Tidak menyentuh pane ini |

Fase 14c tidak menyentuh pane ini.

## 5. Usulan, ringkas

Pane = judul + satu kalimat + segmented control (satu segmen tampil sekaligus):

1. **Providers & models**: kartu Providers (baris: titik status, nama, satu kalimat, lencana Local/Free tier, **Edit** + ⋯; kepala memuat **Add provider** primary), kartu **Models** (kolom cari + hitungan; model dikelompokkan per provider, tiap grup terlipat dengan nama dan hitungan; di dalam grup delapan baris pertama lalu "Show all N models"; cari melintasi grup dan membuka otomatis grup yang punya hasil; baris: id mono, peran yang memakai, harga, chevron; satu baris terbuka sekaligus; **Add model** secondary di kepala, membuka baris baru di atas daftar), kartu **Model catalog** (Refresh, "Refresh automatically", catatan harga OpenRouter).
2. **Roles**: satu kartu seperti sekarang, deskripsi diringkas.
3. **API keys**: satu kartu, kelompok AI models / Web search / Coding agents, baris = nama + keterangan + lencana + "…abcd" + ⋯ (atau **Add key** bila kosong); "Advanced" terlipat memuat Add another key, penjelasan `secret:`, dan baris Storage.

Detail baris model (accordion): Provider, Name at the provider, Price in/out, **Price source** (Manual / models.dev / OpenRouter; hanya sumber yang punya entri), Max output tokens, Reads images, "Used by", **Save changes** + ⋯ (Delete model…). Tombol maks dua.

Tautan lama `?section=keys` membuka segmen API keys; segmen bawaan Providers & models. `settings-index.ts` dan `findTarget`/`revealTarget` harus tahu segmen agar pencarian pengaturan membuka segmen yang benar. `LONG_PANES` (navigasi antarkartu) bisa dilepas bila tinggi segmen tidak lagi panjang.

## 6. Keputusan dan pertanyaan

### 6.1 Disetujui pemilik 2026-11-19 (jawaban atas tujuh pertanyaan di PR 705)
1. "Add provider" primary di kepala kartu Providers, hanya di segmen Providers & models.
2. Kartu Model catalog di bawah kartu Models; pemilih sumber harga di detail baris model.
3. **Gabungan:** model dikelompokkan per provider, tiap grup terlipat; di dalam grup 8 baris pertama lalu "Show all N models"; cari tetap lintas grup, dan saat mencari grup yang punya hasil terbuka otomatis.
4. Pane selalu membuka Providers & models; `?section=keys` membuka API keys.
5. Edit provider membuka sheet "by hand" yang sudah terisi.
6. "Add model" secondary di kepala kartu Models, membuka baris baru di atas daftar.
7. Baris "Claude Code token" tetap tampil di grup Coding agents bertulisan "No longer used".

### 6.2 Pertanyaan baru dari keputusan 3 (pilihan pertama = rekomendasi)
1. **Grup mana yang terbuka bawaan.** (a) hanya grup pertama, ditambah grup yang memuat baris terbuka; (b) semua grup yang punya model yang dipakai sebuah peran; (c) semua terbuka bila total ≤ 8 model, selain itu hanya grup pertama.
2. **Urutan grup.** (a) sama dengan urutan di kartu Providers; (b) abjad; (c) grup yang punya model yang dipakai peran di atas, sisanya menurut kartu Providers.

Mockup memakai (a) dan (a). Saat mencari, nama provider juga dicocokkan (mencari "llama" membuka grup Ollama penuh); bila tidak diinginkan, cukup cocokkan id model.

Semua pilihan lain mengikuti §3 rencana (Inggris, sentence case, "…", kamus istilah ramah, KU-1).
