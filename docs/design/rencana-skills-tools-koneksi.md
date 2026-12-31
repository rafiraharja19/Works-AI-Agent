# Rencana 38.7: satu halaman untuk MCP, API, plugin, skill, dan tool

Status: **disetujui pemilik 2026-12-31**, belum dikerjakan. Dikerjakan setelah composer (38.2p) dan sebelum 37.4b. Mockup: [mockup-skills-tools-koneksi.html](mockup-skills-tools-koneksi.html).

## 1. Tujuan

Pemilik bisa menambah, menemukan, dan mengubah MCP, API, plugin, skill, dan tool dari satu tempat. Sekaligus menutup dua celah: MCP lewat URL yang memakai kunci API atau OAuth buatan sendiri, dan API biasa yang belum punya jalur resmi.

## 2. Hasil audit (`origin/main`, 2026-12-31)

| # | Temuan | Bukti |
|---|---|---|
| A1 | MCP dilihat di Skills & tools, tetapi ditambah dan diatur di Settings › Access | `skills-tools-list.tsx` (`adds.connector`), `access-section.tsx` (`McpCard`) |
| A2 | Connector tanpa tool aktif tidak muncul di Skills & tools. Jadi yang gagal atau belum masuk akun justru hilang | `connectors` dibentuk dari daftar tool |
| A3 | Pengaturan MCP tidak bisa diedit; harus dihapus lalu dibuat ulang. Tidak ada tombol mati | `/api/mcp/servers` tidak punya rute ubah |
| A4 | Impor config JSON MCP ada di backend, tetapi UI tidak memakainya | `POST /api/mcp/import` |
| A5 | MCP lewat URL hanya mendukung tanpa login atau OAuth dengan pendaftaran otomatis | `mcp_manager._client_for`, `store/mcp.py` |
| A6 | Tidak ada connector API biasa | tidak ada tabel atau tool-nya |
| A7 | Plugin tidak bisa dimatikan, hanya dihapus. Isi skill tidak bisa diedit | `routers/plugins.py`, `routers/skills.py` |
| A8 | Formulir memakai istilah ID, Transport, dan Trust | `McpForm` |
| A9 | Hanya 50 tool pertama per server yang dibaca, tanpa pemberitahuan | `MAX_TOOLS_PER_SERVER` |

## 3. Alur

1. **Daftar** (`/skills-tools`): "Needs you", cari, lalu Connections, Plugins, Skills, Tools. Baris membuka rincian; sakelar menyalakan atau mematikan.
2. **Tambah**: tempel alamat, perintah, config, atau kata pencarian. Works menampilkan jenisnya dan pemilik bisa mengubahnya. Pilihan lain: Popular, atau pilih jenis.
3. **Tinjau**: satu halaman berisi apa yang akan berjalan, cara masuk, dan izin aksi. Satu tombol: "Approve and connect".
4. **Rincian**: identitas, tool atau aksi beserta izinnya, sambungan, siapa yang boleh memakai, lalu hapus.

## 4. Keputusan

| # | Keputusan |
|---|---|
| SK-1 | Nama halaman tetap "Skills & tools". MCP dan API digabung dalam kelompok "Connections" dan jenisnya ditulis di baris |
| SK-2 | Kartu Connectors pindah dari Settings › Access. Settings menyisakan satu baris tautan; alamat lama tetap mengarah ke tempat baru |
| SK-3 | Katalog masuk ke halaman Add. Rute `/skills-tools/catalog*` tetap bekerja; Catalog sources (folder manifest, auto-approve, impor repo) dicapai dari "Show all" |
| SK-4 | Pengenalan jenis memakai aturan bentuk teks, tanpa model AI dan tanpa permintaan jaringan. Jaringan baru dipakai setelah Continue |
| SK-5 | Izin per tool: "Runs on its own", "Ask first", "Off". Tool yang bisa mengubah data tidak punya pilihan "Runs on its own" |
| SK-6 | Tombol "Add" di kepala halaman menambah, bukan menggantikan, baris tambah di akhir kelompok (N-7) |
| SK-7 | Batas 50 tool dinaikkan atau diberi pemberitahuan "50 of N"; angkanya ditetapkan di 38.7b |

## 5. Keamanan

- **Persetujuan.** Tidak ada proses atau sambungan sebelum disetujui. Mengubah alamat, perintah, atau nama header mewajibkan persetujuan ulang. Config berisi banyak server menampilkan setiap perintah dan hanya memasang yang dipilih.
- **Rahasia.** Kunci disimpan di `secret_store`, terikat ke satu connection, tidak masuk log, audit, prompt, atau jawaban API, dan disamarkan dari hasil tool. Kunci Works sendiri tidak bisa dirujuk.
- **Kunci hanya ke asalnya.** Header rahasia hanya dikirim ke skema, host, dan port yang disetujui. Pengalihan ke asal lain ditolak. Alamat dengan kunci wajib `https`; `http` hanya untuk komputer ini.
- **Alamat jaringan lokal.** Boleh bila pemilik mengetiknya, dengan peringatan. Berkas OpenAPI tidak boleh menetapkan alamat tujuan tanpa ditampilkan. `$ref` ke luar dokumen ditolak. Ukuran dan jumlah aksi dibatasi.
- **API.** Model hanya mengisi parameter yang terdaftar; metode, host, dan header tidak bisa diubah model. Nilai jalur dikodekan. Hasil ditandai tidak tepercaya dan dipotong.
- **GET belum tentu aman.** GET dari OpenAPI atau yang ditambah sendiri dianggap baca, tetapi pemilik bisa memilih "Ask first". Aksi lain mulai mati bila berasal dari OpenAPI.
- **MCP.** Petunjuk "read only" datang dari server, jadi tool baru mulai dari "Ask first"; "Runs on its own" adalah pilihan pemilik dan hanya tersedia untuk tool yang mengaku hanya membaca. Aturan `read_tools` katalog tetap berlaku.
- **Mode.** Full access, Plan, jadwal, dan kanal luar tetap mengikuti `approval_policy`; "Off" berlaku di semua mode. Pilihan per Team dan Bot hanya bisa mempersempit.
- **Edit skill** membuat versi baru, melewati pemeriksaan teks yang sama, dan bisa dikembalikan. Skill dari katalog diedit sebagai salinan.

## 6. Irisan

Urutan: `38.7a 🔒 → 38.7b 🔒 → 38.7c 🔒`, `38.7d` paralel; lalu `38.7e → 38.7f → 38.7g → 38.7h`.

| Irisan | Isi | Berkas utama | Selesai bila | Test | Sesi |
|---|---|---|---|---|---|
| 38.7a 🔒 | **Login MCP lengkap**: kunci API, header, dan OAuth dengan Client ID/Secret sendiri | `mcp_manager.py`, `mcp_oauth.py`, `store/mcp.py`, migrasi | Tiga cara masuk tersambung ke server uji; kunci tidak terkirim ke asal lain | Server MCP palsu, pengalihan, penyamaran | S-h |
| 38.7b 🔒 | **Ubah, nyala/mati, dan izin per tool** untuk MCP; sakelar plugin; edit skill sebagai versi baru | rute MCP, plugin, skill; `approval_policy.py` | Perubahan perintah meminta persetujuan ulang; "Off" berlaku di semua mode | Matriks mode dan kanal | S-h |
| 38.7c 🔒 | **Connector API**: tabel, impor OpenAPI, aksi manual, pemanggil HTTP; masuk katalog tool 31e.8 supaya prompt tidak membesar | `api_connections.py` *(baru)*, `tool_registry.py`, migrasi | GET dan POST berjalan sesuai izin; kunci tidak pernah terlihat model | OpenAPI rusak, `$ref`, pengalihan, jalur | S-h |
| 38.7d | **Pengenal jenis** untuk teks, berkas, dan folder | `lib/detect-connection.ts` *(baru)* | Semua contoh mockup dikenali; yang meragukan bisa diubah | Vitest tabel contoh | S-l |
| 38.7e | **Halaman daftar**: Needs you, sakelar, connector yang gagal tetap tampil | `skills-tools-list.tsx`, `skills-tools-data.ts` | Sesuai mockup | Vitest; Electron terang/gelap, 720/1280 | S-m |
| 38.7f | **Halaman Add dan tinjau**, termasuk katalog dan impor JSON | `skills-tools-add.tsx`, `skills-tools-review.tsx`, `popular-mcps.tsx` | Sesuai mockup | sama | S-h |
| 38.7g | **Halaman rincian** dan pemindahan dari Settings › Access | `skills-tools-detail.tsx`, `access-section.tsx` | Semua fungsi lama masih terjangkau; tautan lama bekerja | sama | S-h |
| 38.7h | **Audit** dan pembaruan `security-model.md`, `tools-and-permissions.md` | dokumen | Temuan tinggi ditutup | `securitymaxxing:diff` | S-m |

## 7. Hubungan dengan irisan lain

- **37.5 dan 37.5b** memakai data connection yang sama; pilihan per agen dan folder nanti tampil di kartu "Who can use it". Lebih baik 38.7a–38.7c selesai sebelum 37.5.
- **38.2o dan 38.2p** (pemilih Plugins dan Skills di composer) membaca keadaan nyala yang sama.
- **36.8b** (`.mcp.json` per folder) memakai halaman tinjau 38.7f.
- **26c.3** (kartu Connect di chat) membuka halaman tinjau atau rincian yang sama.

## 8. Tidak dikerjakan

Protokol selain HTTP (misalnya gRPC atau basis data langsung), SSE model lama, *resources* dan *prompts* MCP, serta login Google di Settings › Google. Protokol khusus tetap bisa lewat server MCP penghubung.

## 9. Pemeriksaan mockup

Uji interaksi jsdom lulus dan tampilan dilihat di Chrome, terang dan gelap, 1280 dan 720 px. Belum diperiksa di aplikasi Works; sambungan di mockup hanya simulasi.
