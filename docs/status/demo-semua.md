# Daftar periksa demo hidup Works (semua perubahan Fase 14b di main)
- Status: selesai (ditutup batch hygiene 2026-12-06)

Dipakai pemilik saat membuka demo hidup. Tiap baris = satu sub-fase atau irisan Fase 14b yang sudah merge ke `main` (sampai PR [#282](https://github.com/rafiraharja19/Works-AI-Agent/pull/282)). Kolom terakhir kosong: pemilik mengisi `terlihat` atau `tertinggal`.

Sumber: `docs/design/rencana-14b.md` §3.6 dan §5, `docs/status/fase-14b.md`, `docs/status/komparasi/*.md`, `docs/design/rencana-gerbang-3-6.md`. Bila sebuah baris bertanda "perlu dicek", langkah lihat belum pasti; buka berkas utama yang disebut.

## Cara membuka demo

1. Dari checkout ini: `cd apps/desktop` lalu `npm run demo:semua`.
2. Untuk mengisi ulang data contoh dari awal: `npm run demo:semua -- --reset`.
3. Data demo ada di `D:\VSCode\Works-demo-data`. Data itu terpisah dari DB nyata; demo tidak menyentuh data asli.
4. Tanpa model palsu. Chat baru tidak dijawab, kecuali kunci API sendiri dimasukkan di Settings.
5. Karena chat baru tidak dijawab, keadaan giliran berjalan (Working, Reconnecting, Thinking) hanya bisa dilihat bila data contoh memuatnya. Lihat bagian "Kebutuhan data: status pengisi demo" di akhir.

## Sidebar

| Sub-fase / PR | Apa yang berubah | Di mana dilihat | Butuh data | Terlihat / tertinggal |
|---|---|---|---|---|
| 14b.2 [#206](https://github.com/rafiraharja19/Works-AI-Agent/pull/206) | Sidebar gabungan tiga keadaan (expanded, rail, hidden), diingat saat dibuka lagi. Berisi New chat, Search, Inbox dengan badge, Knowledge, Tasks, Recents; Settings di bawah. | Sidebar → klik tombol toggle sidebar (perlu dicek lokasi tombolnya di `apps/ui` `app-sidebar.tsx`); ulangi untuk melihat tiga keadaan. | Tidak ada | |
| 14b.B1 [#201](https://github.com/rafiraharja19/Works-AI-Agent/pull/201) | Kanal asal percakapan (WhatsApp, Telegram, email, desktop) dan judul percakapan dengan cadangan. | Sidebar → Recents → chip filter kanal di bawah judul Recents. | Percakapan asal WhatsApp dan Telegram. | |
| 14b.qf [#210](https://github.com/rafiraharja19/Works-AI-Agent/pull/210) | Chip filter kanal 28 px; kontras tombol primer dan teks destruktif diperbaiki; Esc menutup popover Explain dengan benar. | Sidebar → Recents → chip kanal. Tombol primer di mana saja (mis. dialog). Popover Explain di pesan chat, tekan Esc. | Percakapan multi-kanal supaya chip tampil. | |
| S2-7 [#213](https://github.com/rafiraharja19/Works-AI-Agent/pull/213) | Daftar Recents tidak lagi kadang kosong. | Sidebar → Recents: harus ada percakapan. | Riwayat percakapan. | |
| G1 [#278](https://github.com/rafiraharja19/Works-AI-Agent/pull/278) | Sidebar sesuai mockup: logo W, New chat ikon `+`, kepadatan baris 34/30 px, label grup 12 px, lebar 240/56 px, ikon WhatsApp dan Telegram buatan sendiri. | Sidebar expanded → logo W di header. Mode rail → logo saja. Ikon kanal di Inbox dan Settings → Remote. | Status koneksi WhatsApp dan Telegram: butuh kanal nyata. | |
| 14b.9d [#223](https://github.com/rafiraharja19/Works-AI-Agent/pull/223) | Spinner di Recents saat percakapan berjalan; titik waiting. | Sidebar → Recents saat ada giliran berjalan. Perlu dicek: di demo chat baru tidak dijawab, jadi spinner hanya tampil bila data contoh punya giliran berjalan. | Giliran berjalan (lihat "Kebutuhan data"). | |

## Chat dan composer

| Sub-fase / PR | Apa yang berubah | Di mana dilihat | Butuh data | Terlihat / tertinggal |
|---|---|---|---|---|
| 14b.6 [#205](https://github.com/rafiraharja19/Works-AI-Agent/pull/205) | Token warna, tipografi, kontrol dasar (Button, Switch, Select). Garis diagram Mermaid terlihat. | Seluruh aplikasi; diagram Mermaid di percakapan. | Diagram Mermaid. | |
| 14b.10a [#212](https://github.com/rafiraharja19/Works-AI-Agent/pull/212) | Bubble pesan abu dengan serif, pill AI dihapus, like dan dislike dihapus, aksi jawaban muncul saat hover, pemilih model di composer. | Buka percakapan → arahkan kursor ke jawaban asisten → aksi muncul. | Percakapan dengan jawaban asisten. | |
| 14b.10a-R [#217](https://github.com/rafiraharja19/Works-AI-Agent/pull/217) | Composer dua lapis: area tulis di atas, baris kontrol di bawah (+, mikrofon, model, mode, kirim). Model dipilih sebelum pesan pertama. Tile lampiran. | Halaman awal dan chat → baris bawah composer. | Tidak ada. | |
| 14b.10e [#218](https://github.com/rafiraharja19/Works-AI-Agent/pull/218) | Toast sukses dan info dihapus (galat tetap muncul). Tanpa outline atau cincin fokus. Tile lampiran persegi. Kalimat "can make mistakes" dihapus. | Lakukan aksi yang biasanya memunculkan toast sukses (mis. simpan pengaturan): tidak ada toast. Composer dan tile lampiran. | Tidak ada. | |
| R6 [#264](https://github.com/rafiraharja19/Works-AI-Agent/pull/264) | Satu lebar kolom chat (48 rem) untuk pesan, dock, goal bar, composer. Model awal bertahan saat muat ulang. Tombol composer hover seperti Button. | Chat → ubah lebar jendela (mis. 1280 dan 1600 px); muat ulang halaman saat memilih model awal. | Tidak ada. | |
| 14b.10b [#214](https://github.com/rafiraharja19/Works-AI-Agent/pull/214) | Blok konten `ChatBlock`: ikon jenis dan judul, aksi hover, "Open" ke panel. Tabel dengan "Show more" di atas 12 baris. Chart dan WebAppFrame. | Percakapan dengan blok → arahkan kursor ke blok → Open. | Artifact, tabel, chart, web-app dalam percakapan. | |
| R5 [#261](https://github.com/rafiraharja19/Works-AI-Agent/pull/261) | Gambar ukuran asli, klik membuka lightbox. Tabel kosong bertuliskan "No rows". Options-card dengan "Show more". | Percakapan dengan gambar, tabel, options-card → klik gambar. | Gambar, tabel kosong, options-card. | |
| R1 [#256](https://github.com/rafiraharja19/Works-AI-Agent/pull/256) | AiExplainPopover dan AiLabel dihapus; i18n dibersihkan. | Chat: tidak ada lagi popover AI di pesan. | Tidak ada. | |
| 14b.16 [#209](https://github.com/rafiraharja19/Works-AI-Agent/pull/209), lanjut [#253](https://github.com/rafiraharja19/Works-AI-Agent/pull/253) | Dock bawah chat: footer mengalir, tombol jump-to-latest, antrean "Queued", goal dan todo di dock tanpa polling, rencana terstruktur, kunci composer saat kartu aktif. | Chat → saat ada kartu pertanyaan atau izin, dan saat ada rencana atau todo. Antrean: kirim pesan saat giliran berjalan. | Kartu pertanyaan, rencana terstruktur, todo, goal aktif. | |
| R-dock [#259](https://github.com/rafiraharja19/Works-AI-Agent/pull/259) | Pil "Waiting for you" di atas composer dan di bawah kartu pertanyaan. Chip duplikat dihapus. | Chat → saat ada kartu pertanyaan yang belum dijawab. | Kartu pertanyaan yang belum dijawab. | |
| 14b.B2 [#202](https://github.com/rafiraharja19/Works-AI-Agent/pull/202), koreksi [#227](https://github.com/rafiraharja19/Works-AI-Agent/pull/227) | Kartu izin dan pertanyaan inline di kolom chat. Galat dalam bahasa Indonesia penuh. Kartu lama dibersihkan. | Chat → kartu izin atau pertanyaan di kolom chat. | Kartu izin ("Allowed once") dan kartu pertanyaan. | |

## Activity stream

| Sub-fase / PR | Apa yang berubah | Di mana dilihat | Butuh data | Terlihat / tertinggal |
|---|---|---|---|---|
| 14b.B4 [#204](https://github.com/rafiraharja19/Works-AI-Agent/pull/204) | Frame stream `tool_activity`, todo, goal, reasoning, subagen, belajar. Tidak ada tampilan sendiri; terlihat lewat baris di bawah. | Lewat baris activity di chat. | Tidak ada. | |
| 14b.9 PR 1 [#219](https://github.com/rafiraharja19/Works-AI-Agent/pull/219), 9b-2 [#220](https://github.com/rafiraharja19/Works-AI-Agent/pull/220) | Aktivitas tool tampil sebagai grup di stream. Kartu aktivitas lama dihapus. Header "Working… m:ss". | Chat dengan tool call → grup aktivitas di bawah pertanyaan. | Giliran dengan tool call (shell, baca berkas). | |
| 9a [#221](https://github.com/rafiraharja19/Works-AI-Agent/pull/221) | "Reconnecting…" saat stream putus; muat ulang halaman menyambung ke giliran yang masih berjalan. | Saat giliran berjalan, muat ulang halaman (F5). Perlu dicek: cara memutus stream di demo. | Giliran berjalan. | |
| 9c [#222](https://github.com/rafiraharja19/Works-AI-Agent/pull/222) | Baris "Started N subagents" dan "Running / Finished in background · Open result". | Chat dengan subagen atau tugas latar. | Subagen dan tugas latar. Baris tidak tersimpan setelah muat ulang (catatan di komparasi 9c). | |
| 9e [#224](https://github.com/rafiraharja19/Works-AI-Agent/pull/224) | Ringkasan giliran "Worked for …", footer "Changed N files · View changes · Roll back", nomor percobaan retry. | Akhir giliran yang mengubah berkas. | Giliran dengan berkas berubah dan durasi. | |
| R4a [#252](https://github.com/rafiraharja19/Works-AI-Agent/pull/252) | Backend: urutan dan durasi activity (`text_offset`). | Urutan grup dan narasi di chat. | Giliran dengan narasi diselingi tool. | |
| R4b [#255](https://github.com/rafiraharja19/Works-AI-Agent/pull/255) | Narasi memutus grup. Accordion per aksi. Teks baris sebesar teks chat. | Chat → klik baris aksi untuk membuka kartu. Galat bisa dibuka. | Giliran dengan narasi diselingi tool, dan galat. | |
| R4c [#257](https://github.com/rafiraharja19/Works-AI-Agent/pull/257) | "Thinking…", baris reasoning, kursor saat streaming. | Chat → saat giliran berjalan. | Reasoning. Demo tanpa model: perlu seed frame reasoning. | |
| R4d [#260](https://github.com/rafiraharja19/Works-AI-Agent/pull/260) | "Reconnecting…" jadi baris aktivitas di kolom chat. Durasi dari backend. Status tak dikenal menutup giliran dengan aman. | Chat → saat stream putus. | Giliran berjalan atau putus. | |
| G4a [#279](https://github.com/rafiraharja19/Works-AI-Agent/pull/279) | Grup per jenis ("Edited a file", "Ran a command · 1 failed", "Searched"). Hitungan angka, durasi selalu tampil, kartu galat shell, (×N), MCP sebagai satu grup. | Chat → grup aktivitas. | Shell sukses, shell gagal (exit 1), perintah berulang, panggilan MCP. | |
| G4a-2 [#280](https://github.com/rafiraharja19/Works-AI-Agent/pull/280) | Sisa beda mockup (butir S1–S4). | Perlu dicek: daftar butir S1–S4 ada di PR, bukan di komparasi. | Sesuai butir PR. | |
| G4b [#281](https://github.com/rafiraharja19/Works-AI-Agent/pull/281) | Baris khusus: Recalled, Open result, Allowed once, judul "Waiting for you", "Working… m:ss" dan antrean, giliran dihentikan dengan banner merah dan Retry, "Reconnecting…" satu baris. | Chat → baris khusus di grup aktivitas. | Memori recall, izin yang sudah diizinkan, giliran dihentikan. | |
| 9f [#226](https://github.com/rafiraharja19/Works-AI-Agent/pull/226) | Baris khas: "Recalled N memories", "Saved preference · Undo", "Remembered … · Undo", "Suggested a skill · Review", "Learned N things · Review", lencana Auto, tanda Plan, pembatas goal. | Chat → baris belajar di bawah giliran. Undo menghapus memori. | Memori tersimpan, preferensi, usulan skill, goal aktif. | |
| G3 [#277](https://github.com/rafiraharja19/Works-AI-Agent/pull/277) | Ringkasan giliran dan footer sesuai mockup. Pembatas goal sesudah giliran, sebelum composer. | Akhir giliran; pembatas goal di atas composer. | Goal aktif. | |
| 5g [#233](https://github.com/rafiraharja19/Works-AI-Agent/pull/233) | "Collapse all" dan "Expand all" untuk aktivitas. | Chat → tombol Collapse all atau Expand all di atas aktivitas. Perlu dicek lokasi tombolnya. | Giliran dengan banyak grup. | |

## Side chat dan chapters

| Sub-fase / PR | Apa yang berubah | Di mana dilihat | Butuh data | Terlihat / tertinggal |
|---|---|---|---|---|
| 14b.10c PR 1 [#215](https://github.com/rafiraharja19/Works-AI-Agent/pull/215), perbaikan [#216](https://github.com/rafiraharja19/Works-AI-Agent/pull/216) | Side chat bertab. Empat posisi (kanan, kiri, atas, bawah), Fill dan Split, mengapung, strip aktivitas. Tiap tab punya stream sendiri. | Ctrl+; atau tombol Side chat di toolbar kanan chat. Ctrl+W menutup tab, Undo mengembalikan. | Percakapan dengan jawaban asisten (jangkar tab). | |
| R7 [#254](https://github.com/rafiraharja19/Works-AI-Agent/pull/254) | Strip tab tanpa bilah gulir; roda mouse menggeser tab; bayangan float memakai bayangan jendela. | Side chat dengan banyak tab → roda mouse di strip tab. | Beberapa tab (bisa dibuat manual). | |
| Fix R8 [#266](https://github.com/rafiraharja19/Works-AI-Agent/pull/266) | Perbaikan balapan Ctrl+; saat pemulihan tab. | Tekan Ctrl+; berulang cepat lalu pindah tab. | Tidak ada. | |
| R6 side composer [#264](https://github.com/rafiraharja19/Works-AI-Agent/pull/264) | Composer side chat memakai varian composer utama; tepi atas dan bawah sejajar. | Side chat → composer di bawah panel. | Tidak ada. | |
| Chapters (PR 3) | **Belum dikerjakan.** | Tidak ada di demo. | — | tertinggal |
| 10c PR 2 (jendela OS), 14b.10d (WebAppFrame di Electron) | **Belum dikerjakan.** Menunggu arahan. | Tidak ada di demo. | — | tertinggal |

## Session rail dan Inspector (Output, Changes, dll.)

| Sub-fase / PR | Apa yang berubah | Di mana dilihat | Butuh data | Terlihat / tertinggal |
|---|---|---|---|---|
| 14b.5 [#207](https://github.com/rafiraharja19/Works-AI-Agent/pull/207) | Session rail melayang, FeatureBoundary per kartu, popover Explain. | Toolbar kanan chat → ikon Session Rail. | Tidak ada. | |
| R8 [#263](https://github.com/rafiraharja19/Works-AI-Agent/pull/263) | Toolbar chat: Session Rail, Side chat, ⋯ (Globe, Terminal, Folder dihapus). Batas kartu rail. Kartu Output memuat berkas buatan agen. | Toolbar kanan → Session Rail → kartu Output. | Gambar atau audio buatan agen di `ai-generated/`. | |
| O1 [#271](https://github.com/rafiraharja19/Works-AI-Agent/pull/271) | `run_shell` foreground memindai folder kerja dan mencatat berkas baru. | Rail → kartu Output setelah `run_shell` membuat berkas. | Giliran dengan `run_shell` yang membuat berkas. | |
| O2 [#268](https://github.com/rafiraharja19/Works-AI-Agent/pull/268) | Kartu Output memuat dokumen baru dari checkpoint. | Rail → kartu Output. | Berkas dokumen dari checkpoint. | |
| O-e2e [#272](https://github.com/rafiraharja19/Works-AI-Agent/pull/272) | Verifikasi .docx buatan `run_shell` tampil di kartu Output. | Rail → kartu Output. | File .docx buatan `run_shell`. | |
| Belum: membuka berkas dari Output | Ditunda ke Folder kerja (14b.20). Berkas dari `execute_code`, `run_skill_script`, `run_shell` background, dan MCP belum tercatat. | Tidak ada di demo. | — | tertinggal |

## Settings

| Sub-fase / PR | Apa yang berubah | Di mana dilihat | Butuh data | Terlihat / tertinggal |
|---|---|---|---|---|
| 14b.17a [#232](https://github.com/rafiraharja19/Works-AI-Agent/pull/232) | Primitif kontrol: Select dan Combobox dengan tooltip opsi, Checkbox bergaya Works. | Settings → dropdown mana saja. | Tidak ada. | |
| 14b.17b [#236](https://github.com/rafiraharja19/Works-AI-Agent/pull/236) | Pane Settings memakai Select dan Combobox Works (providers, subagents). | Settings → Providers; Settings → Subagents → model. | Penyedia dan profil subagen. | |
| 14b.17c [#238](https://github.com/rafiraharja19/Works-AI-Agent/pull/238) | Knowledge dan Tasks memakai Select dan DateTimeField. | Sidebar → Knowledge (filter memori); sidebar → Tasks (tenggat, pengingat). | Memori, tugas, pengingat. | |
| 14b.17d [#235](https://github.com/rafiraharja19/Works-AI-Agent/pull/235) | Kontrol chat (cabang, artefak, kalkulasi) dan setup memakai Select Works. | Chat → kontrol cabang atau tindakan artefak; halaman setup. | Cabang percakapan, artefak. | |
| 14b.17e [#237](https://github.com/rafiraharja19/Works-AI-Agent/pull/237) | Toggle nyala/mati memakai Switch (SwitchRow) di 12 berkas. | Settings → Desktop, Approvals, Browser, Email, dll. | Tidak ada. | |
| 14b.17f [#234](https://github.com/rafiraharja19/Works-AI-Agent/pull/234) | PromptDialog: Duplicate profile, Rename conversation, Set a goal; fokus kembali. | Settings → Subagents → Duplicate profile; sidebar → percakapan → Rename. | Profil subagen. | |
| 14b.17g [#244](https://github.com/rafiraharja19/Works-AI-Agent/pull/244) | NativeSelect dihapus dan dijaga gerbang tes. | Tidak terlihat. Tidak ada langkah lihat. | — | |
| 14b.B3 [#203](https://github.com/rafiraharja19/Works-AI-Agent/pull/203), perbaikan [#228](https://github.com/rafiraharja19/Works-AI-Agent/pull/228) | Developer mode dan pengaturan baru; pemakaian per pesan di payload (belum tampil, N14b-12). | Perlu dicek: lokasi developer mode di Settings. | Tidak ada. | |
| 14b.4 Settings modal, 14b.14 Settings mudah | **Belum dikerjakan.** | Tidak ada di demo. | — | tertinggal |

## Menu Electron

| Sub-fase / PR | Apa yang berubah | Di mana dilihat | Butuh data | Terlihat / tertinggal |
|---|---|---|---|---|
| G2 (N14b-26) [#276](https://github.com/rafiraharja19/Works-AI-Agent/pull/276) | Menu dibangun dari registri shortcut `app-commands.json`. Menu Edit berisi Search (Ctrl+K). Menu Go berisi Go to Chat, Inbox, Knowledge, Tasks (Ctrl+1…4). | Menu bar → Go → Inbox. Menu bar → Edit → Search. | Tidak ada. | |

## Lainnya

| Sub-fase / PR | Apa yang berubah | Di mana dilihat | Butuh data | Terlihat / tertinggal |
|---|---|---|---|---|
| 14b.T [#200](https://github.com/rafiraharja19/Works-AI-Agent/pull/200) | Alat uji `ui-sweep` dan skenario. Tidak ada tampilan. | Tidak ada. | — | |
| 14b.B1 backend (lihat baris Sidebar) | Kanal asal dan judul (backend). | Lihat Sidebar. | — | |
| R11 [#251](https://github.com/rafiraharja19/Works-AI-Agent/pull/251) | Tes, harness, dan lampu (N14b-41, 50, 89, 90, 91). Perlu dicek: arti "lampu" di PR. | Tidak ada tampilan utama. | — | |
| Fix tes [#262](https://github.com/rafiraharja19/Works-AI-Agent/pull/262) | Tes flaky backend (cwd proses cucu). | Tidak ada. | — | |

## PR dokumen dan CI (tanpa langkah lihat)

- Dokumen: [#199](https://github.com/rafiraharja19/Works-AI-Agent/pull/199), [#225](https://github.com/rafiraharja19/Works-AI-Agent/pull/225), [#230](https://github.com/rafiraharja19/Works-AI-Agent/pull/230), [#231](https://github.com/rafiraharja19/Works-AI-Agent/pull/231), [#242](https://github.com/rafiraharja19/Works-AI-Agent/pull/242), [#246](https://github.com/rafiraharja19/Works-AI-Agent/pull/246), [#247](https://github.com/rafiraharja19/Works-AI-Agent/pull/247), [#248](https://github.com/rafiraharja19/Works-AI-Agent/pull/248), [#249](https://github.com/rafiraharja19/Works-AI-Agent/pull/249), [#250](https://github.com/rafiraharja19/Works-AI-Agent/pull/250), [#265](https://github.com/rafiraharja19/Works-AI-Agent/pull/265), [#267](https://github.com/rafiraharja19/Works-AI-Agent/pull/267), [#273](https://github.com/rafiraharja19/Works-AI-Agent/pull/273), [#274](https://github.com/rafiraharja19/Works-AI-Agent/pull/274), [#275](https://github.com/rafiraharja19/Works-AI-Agent/pull/275).
- Tes dan verifikasi: [#269](https://github.com/rafiraharja19/Works-AI-Agent/pull/269), [#270](https://github.com/rafiraharja19/Works-AI-Agent/pull/270).
- CI, aturan kerja, tooling: [#239](https://github.com/rafiraharja19/Works-AI-Agent/pull/239), [#240](https://github.com/rafiraharja19/Works-AI-Agent/pull/240), [#241](https://github.com/rafiraharja19/Works-AI-Agent/pull/241), [#245](https://github.com/rafiraharja19/Works-AI-Agent/pull/245), [#258](https://github.com/rafiraharja19/Works-AI-Agent/pull/258), [#282](https://github.com/rafiraharja19/Works-AI-Agent/pull/282).
- Gerbang kode: [#244](https://github.com/rafiraharja19/Works-AI-Agent/pull/244) (sudah tercantum di Settings).

## Kebutuhan data: status pengisi demo (D1d)

`npm run demo:semua` menjalankan `seed_ui_audit.py --demo` sebelum backend menyala, lalu `seedDemo` lewat API setelah backend siap. Semua berawalan `[Demo] `; run kedua melaporkan `created: 0`. Bukti tangkapan: `docs/status/uji-14b/demo/` (terang dan gelap).

| # | Kebutuhan | Status |
|---|---|---|
| 1 | Percakapan WhatsApp dan Telegram | Diisi (`[Demo] Dari WhatsApp`, `[Demo] Dari Telegram`). Email: tidak diisi. |
| 2 | Status koneksi WhatsApp/Telegram | Butuh kanal nyata. |
| 3 | Percakapan dengan tool call, galat, MCP | Diisi (`[Demo] Galeri activity`: shell, shell gagal, ×N, edit/write, search, MCP, memory_search). |
| 4 | Kartu izin | "Allowed once" (`approval` G4c) diisi. "Waiting for you" dan kartu pertanyaan belum dijawab: tidak diisi (butuh run nyata). |
| 5 | Rencana terstruktur, todo | Tidak diisi. Goal aktif diisi di `[Demo] Side chat dan chapters`. |
| 6 | Narasi diselingi tool | Sebagian: tiap giliran satu grup, belum ada narasi di tengah giliran. |
| 7 | Reasoning, giliran berjalan atau putus | Tidak diisi. Giliran dihentikan (Stopped) diisi. |
| 8 | Subagen, tugas latar | Tidak diisi. |
| 9 | Berkas berubah, durasi | Diisi (checkpoint dua berkas: Changed N files, Roll back). |
| 10 | Memori, preferensi | Memori dan preferensi tersimpan diisi; usulan skill dan "learned" tidak. |
| 11 | Gambar, tabel, chart, Mermaid, web-app, options-card | Tidak diisi. |
| 12 | Berkas buatan agen (`ai-generated/`, .docx) | Tidak diisi. |
| 13 | Side chat bertab | Diisi (2 tab, jangkar jawaban asisten) beserta chapters. |
| 14 | Profil subagen | Tidak diisi (pakai bawaan). Memori untuk filter Knowledge diisi. |
| 15 | Tasks dan pengingat | Tidak didukung (tidak ada API pembuatan). |
| 16 | Goal aktif | Diisi. |

Juga diisi: percakapan berbintang dan diarsipkan. `unsupported` yang dilaporkan: tasks, inbox, skills.
