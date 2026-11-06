# G4a: struktur grup dan kartu aktivitas · 2026-11-06

Sumber kebenaran: mockup `docs/design/mockup-14b.html` bagian "Agentic activity stream" (potongan: `../uji-14b/G3/galeri-mockup/selesai.jpg`). Rencana: `docs/design/rencana-gerbang-3-6.md`, "Tambahan: G4a dan G4b". Gambar Works dipotret ulang (`npm run test:galeri-aktivitas`, Electron nyata, terang dan gelap, lebar 1280) di [galeri](../uji-14b/G3/galeri/); berdampingan dengan mockup di [galeri-berdampingan](../uji-14b/G3/galeri-berdampingan/) (`<tema>-<jenis>.png`, Works di kiri, mockup di kanan; mockup hanya tema terang). Data uji galeri disesuaikan agar sama dengan mockup (durasi 6.1s untuk perintah gagal, `git status` dua kali 0.6s, hasil web dua baris, server "GitHub").

| # | Butir | Sebelum | Sesudah | Mockup | Status |
|---|---|---|---|---|---|
| 1 | Label grup | "Edited a file", "Ran a command · 1 failed", "Searched" | Hitungan selalu angka: "Edited 1 file +4 −1" (+ hijau, − merah), "Ran 3 commands · 1 failed · 7.3s" (failed merah), "Searched the web · 2 results · 1.8s"; jamak/tunggal lewat kunci i18n `act.past.*`, `act.results.*` | "Edited 1 file +4 −1", "Ran 3 commands · 1 failed · 9.4s", "Searched the web · 2 results · 1.8s" | sama |
| 2 | Dua tingkat | grup → baris aksi ("Run command git status") → kartu | grup → kartu langsung: kepala kartu "✓ $ git status", "✕ $ npm test -- parser", "Read src/parser.ts", path edit; isi (output, diff, hasil) di bawah kepala | grup → kartu | sama |
| 3 | Durasi per baris/kartu | disembunyikan bila < 1 s | selalu tampil di kanan kepala kartu dan di header grup; < 1 s tampil "0.9s" (minimal 0.1s), 0 disembunyikan; `formatStepDuration` (ringkasan giliran "Worked for" tetap memakai aturan lama ≥ 1 s) | "1.2s", "0.9s" | sama |
| 4 | Kartu galat shell | "Failed (E_EXIT)" di baris dan di kartu, "exit 1" di bawah | tepi merah, "✕ $ perintah", "exit 1" merah + "6.1s" di kepala, output di bawah, "Show all 48 lines" | sama | sama |
| 5 | Pengulangan | "×3" rata kanan | "(×2)" di samping perintah, durasi dijumlahkan | "$ git status (×2) 1.2s" | sama |
| 7 | MCP/GitHub | grup "Used a tool" → baris "Call github.create_pull_request" → "GitHub · mcp_call" + Input | satu grup berjudul "GitHub · create_pull_request · 0.9s" (satu tool MCP dalam grup: judul di header grup), kartu di bawahnya = input mono + hasil; banyak tool = "Used N tools" dan tiap kartu berjudul "server · tool" | "GitHub · create_pull_request · 0.9s" (chevron, input + hasil) | sama |

## Jenis lain (mockup diam), mengikuti pola baru
Write/move ("Wrote 1 file", kartu path + durasi), delete via shell ("Ran 1 command", "✓ $ rm old.txt"), grep ("Searched 1 time", kartu kueri + hasil), fetch ("Read 1 web page", kartu URL), browser, tool umum, memori dan preferensi: label hitungan, dua tingkat, durasi; gambar di galeri.

## Catatan keputusan (tanpa pilihan desain baru)
- Kartu tanpa rincian (baca berkas, perintah tanpa output) tidak punya tombol lipat; kartu dengan rincian dilipat lewat klik kepala (`aria-expanded`). Bawaan: perintah ok dan baca berkas tertutup, jenis lain terbuka, galat terbuka.
- Mockup mengelompokkan "Read src/parser.ts" dalam "Ran 3 commands"; Works memisah menurut jenis ("Ran N commands, Read 1 file"). Data uji galeri hanya memuat perintah.
- Ikon status kartu non-shell mengikuti ikon jenis (tabel §7); ✓ dipakai untuk perintah sukses, ✕ untuk galat.
- Kode galat non-exit (mis. `E_LOCKED`, `E_DENIED`) tampil di kepala kartu sebagai "Failed (kode)"; bila ada exit code, "exit N".

## Gerbang
`npm run typecheck`, `lint` (0 galat), `test` di `apps/ui`: lulus kecuali `legacy-scripts.test.ts > test-prism-language-map.mjs` (modul Prism hilang di worktree ini; tidak terkait perubahan). `npm run test:activity-interaksi` 84/84 (harapan skenario disesuaikan: kartu selalu ada, isi dilipat). `npm run test:galeri-aktivitas` selesai.

## Sisa beda terhadap mockup (G4a-2, disetujui pemilik "Perbaiki di PR 279")
| # | Butir | Sebelum | Sesudah | Status |
|---|---|---|---|---|
| S1 | Bawaan lipat | (sudah tertutup di kode; galeri "terbuka" membukanya) | diuji: kartu perintah ok tertutup bawaan, grup MCP satu tool tertutup, galat terbuka | sama |
| S2 | Kartu galat shell | 12 baris awal, area gulir | 4 baris awal, tanpa gulir, "Show all N lines" (kartu ok tetap 12 baris) | sama |
| S3 | Tombol copy | tidak ada | ikon copy di kanan kepala kartu sesudah durasi; `aria-label` "Copy" ("Copied" sesaat); menyalin perintah (shell), jalur (baca), diff/hasil (lainnya) | sama |
| S4 | Ikon jenis di judul grup | tanpa ikon | ikon jenis pertama grup (terminal, pensil, cari, colokan, dst.) sebelum label | sama |
| S5 | Grup campuran | label mencantumkan semua jenis ("Ran 3 commands, Read 1 file") | dipertahankan, tanpa perubahan kode: keputusan pemilik 2026-11-06 "(c) Satu grup, label gabung" | selesai (keputusan pemilik) |

**S5, pertanyaan (sudah dijawab):** mockup hanya sekali menaruh kartu "Read src/parser.ts" di dalam grup "Ran 3 commands" (3 = 1 `npm test` + `git status ×2`), label tanpa kata "Read". Bagian lain mockup memisah per jenis ("Read 3 files" dan "Ran 2 commands" grup sendiri-sendiri). Tiga tafsir: (a) grup mencampur jenis dan label hanya menghitung jenis dominan; (b) grup dipecah per jenis; (c) mockup tidak konsisten dan label campuran Works ("Ran 3 commands, Read 1 file") dipertahankan. **Keputusan pemilik 2026-11-06: (c)**, satu grup dengan label gabung; perilaku Works sekarang dipertahankan.

## Belum (G4b)
Butir 6, 8–13 tidak dikerjakan.
