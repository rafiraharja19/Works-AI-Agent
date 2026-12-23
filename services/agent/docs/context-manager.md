# 💬 Manajemen Konteks Percakapan Works

> **Catatan Fase 1a (Works):** Supabase, auth (`auth.py`), kuota (`usage.py`), penyapu cloud, `tools_rooms.py`, dan retrieval agenda kelas (`rag.py` beserta intent `REMINDER_QUERY`/`TASK_QUERY`/`CALENDAR_QUERY`) sudah dihapus. Bagian dokumen ini yang menyebutnya adalah catatan sejarah; data kini di SQLite lokal ([database.md](database.md)).

> Phase 292: ketika mode pohon aktif, sumber `recent_history` adalah `conversation_active_path` (atau jalur sampai titik edit/regenerate), bukan N pesan global menurut waktu. Batas token tetap dapat mengambil suffix dari **jalur tersebut**.

> **PERINGATAN:** Versi lama dokumen ini menjelaskan sistem follow-up detection + topic extraction + relevance scoring yang cukup rumit (`FOLLOW_UP_PHRASES`, `TOPIC_KEYWORDS`, algoritma scoring `get_relevant_history`). **Sistem itu SUDAH TIDAK ADA di kode saat ini.** `context_manager.py` sudah disederhanakan total -- kemungkinan besar seiring pindahnya riwayat percakapan dari localStorage/history-per-request ke tabel Supabase `conversations`/`messages` dengan `running_summary`. Isi file sekarang HANYA 32 baris.

## Isi `context_manager.py` saat ini (Phase 9)

Jendela recent turns ADAPTIF berbasis token budget, bukan lagi enam pesan tetap:

```python
FETCH_TURNS = 200           # pesan yang diambil dari DB (= fetch_limit ringkasan)
MIN_RECENT_TURNS = 4        # selalu ikut walau besar
DEFAULT_HISTORY_TOKEN_BUDGET = 6000   # batas bawah; dipakai bila jendela model tidak diketahui
MAX_HISTORY_TOKEN_BUDGET = 48000
# anggaran = min(jepit(10% x jendela model utama, 6000, 48000), 40% x jendela terkecil di rantai cadangan)
# AI_HISTORY_TOKEN_BUDGET (1000-48000) menimpa penuh

def select_recent_turns(history, budget_tokens=None, min_turns=MIN_RECENT_TURNS): ...
def history_token_budget(models=()): ...   # models: utama lalu cadangan
def build_context(current_message, history, current_intent=None, summary=None, models=()): ...
```

`AI_CONTEXT_BUDGET=legacy` (atau kohort rollout legacy) mengembalikan enam pesan terakhir (`MAX_RECENT_TURNS = 6`, `get_recent_history`).

Tiga lapis konteks (detail `account-memory.md`):

1. **`recent_history`** -- turn terbaru mentah sebanyak yang muat di token budget (minimum 4), dari `conversations.py: get_recent_messages(limit=FETCH_TURNS)`
   atau `history` klien (mode incognito).
2. **`summary`** -- `conversations.running_summary`/`summary_upto`, kini DITULIS oleh `conversation_summary.py` (inkremental, thread latar setelah jawaban
   tersimpan; divalidasi retensi keputusan/angka/unknown; ringkasan lama dipertahankan bila validasi gagal). Disajikan ke model sebagai latar belakang, bukan instruksi.
3. **Preferensi akun** -- tabel `account_preferences` (`account_memory.py`), dengan presedensi: instruksi chat sekarang > tugas aktif > preferensi akun > default.

`ContextResult` (`schemas.py`):

```python
@dataclass
class ContextResult:
    recent_history: list
    current_intent: Optional[str] = None
    summary: Optional[str] = None
```

(Field lama `relevant_history`/`current_topic` sudah tidak ada.)

## 🗺️ Diagram Alur Konteks

Sumber: `Backend/ai/context_manager.py` (`build_context`, `select_recent_turns`), `conversation_summary.py` (`schedule_summary_refresh`, `update_summary`), `prompt_builder.py` (`build_prompt`).

```mermaid
flowchart TD
    H["Riwayat: get_recent_messages(limit=40) atau history klien (incognito)"] --> AD{"adaptive_enabled()? (AI_CONTEXT_BUDGET bukan legacy dan bukan kohort legacy)"}
    AD -- "ya" --> SEL["select_recent_turns: token budget (10% jendela model 6000-48000, pagar 40% jendela terkecil), minimum 4 turn"]
    AD -- "tidak" --> LEG["get_recent_history: 6 pesan terakhir"]
    SEL & LEG --> CTX["ContextResult(recent_history, current_intent, summary)"]
    SUM[("conversations.running_summary / summary_upto")] --> CTX
    CTX --> BP["prompt_builder.build_prompt"]
    ACC["account_preferences (account_memory.py)"] --> BP
    BP --> GEN["Gemini: system_instruction + contents"]
    GEN --> SAVE["Jawaban tersimpan"]
    SAVE --> BG["thread latar: schedule_summary_refresh"]
    BG --> CHK{"Cukup pesan di luar jendela? (>= 6 pesan, >= ~1200 token)"}
    CHK -- "tidak" --> SKIP["lewati"]
    CHK -- "ya" --> UPD["update_summary + check_retention + check_structure"]
    UPD -- "valid" --> SUM
    UPD -- "gagal setelah 1 retry" --> KEEP["ringkasan lama dipertahankan"]
```

> **Aturan:** ubah alur konteks/ringkasan → ubah diagram ini dalam commit yang sama.

## Kenapa penyederhanaan ini masuk akal

Sistem follow-up/topic-scoring lama dirancang untuk memilih SUBSET riwayat yang relevan dari daftar riwayat mentah yang dikirim client setiap request (karena dulu tidak ada penyimpanan server-side). Sekarang riwayat tersimpan permanen di Supabase per percakapan (`conversations`/`messages`), jadi cukup ambil N turn terakhir secara kronologis -- model Gemini sendiri (lewat `contents` multi-turn native, bukan histori yang di-flatten jadi teks) yang menangani pemahaman konteks antar-turn, bukan lagi heuristik keyword di backend.

## Dipakai di mana

`build_context()` dipanggil dari `_stream_chat_response` di `chat_pipeline/stream_response.py` untuk `/api/chat/stream`. Hasilnya (`ContextResult`) diteruskan ke `prompt_builder.build_prompt()` yang memformat `recent_history` jadi bagian dari `contents` (bukan teks tunggal, lihat `Docs/prompt-engineering.md`) dan `summary` jadi satu section terpisah di `system_instruction`.

`run_new_chat_pipeline`, `POST /api/chat-v2`, dan `POST /api/chat` dihapus pada 2026-10-07 (Phase 238, keputusan user K2).

---

*Ditulis ulang total per audit dokumentasi 2026-09-14 -- ini perubahan paling drastis dibanding versi lama karena modulnya sendiri memang disederhanakan besar-besaran, bukan sekadar dokumentasinya yang basi.*

## Kompaksi (15.3-c, `compaction.py`)
* **Flush sebelum ringkas:** `refresh_summary` menerima `flush_fn(pending)` yang dipanggil SETELAH diputuskan perlu meringkas dan SEBELUM `update_summary`. Implementasinya `memory_extract.extract_from_turns` (satu panggilan model untuk semua giliran yang akan keluar dari jendela, rahasia disamarkan, maks 12.000 karakter, maks 3 butir) dan hanya aktif bila `AGENT_MEMORY_EXTRACT=on` (otomatis menulis memori lintas percakapan adalah pilihan pengguna; bawaan mati). Memori yang sama persis tidak digandakan, jadi percobaan ulang aman. Kegagalan flush tidak menghalangi ringkasan.
* **Pangkas keluaran tool lama:** di dalam satu loop agent, bila total hasil tool + gambar melebihi 30.000 karakter, hasil di ronde lama (di luar 2 ronde terakhir) diganti stub tetap `{pruned, original_chars, note}` dan gambar lama menjadi teks pengganti. Nama, id, dan jumlah pasangan panggilan/hasil dipertahankan; lampiran pengguna di pesan pertama tidak disentuh. Deterministik dan idempoten supaya cache prompt tidak terus tidak berlaku.
* **`/compact <fokus>`:** `POST /api/conversations/{conversation_id}/compact`. Memaksa meringkas semua pesan kecuali 4 terakhir lewat `refresh_summary(keep_last=4)` (aturan retensi tetap berlaku; fokus hanya penekanan dan tidak boleh membuang keputusan/unknown). Hanya bila ringkasan lolos validasi, `conversations.compact_upto` digeser; `stream_response` lalu tidak mengirim pesan <= min(`compact_upto`, `summary_upto`) sebagai riwayat, dan hanya selama ringkasan ikut dipakai (pembaruan ringkasan latar yang selesai sesudah `/compact` bisa menulis `summary_upto` lebih lama; pesan di antara dua batas tetap terlihat). Entri slash `/compact` hanya ada di composer chat utama (prop `onCompact`); flush melewati kandidat yang mirip (Jaccard >= 0,6) dengan memori percakapan yang sama. Ringkasan berada di awalan stabil prompt, jadi cache prompt direset satu kali setelah kompaksi; itu wajar.
* **Otomatis (31c.2, `chat_pipeline/auto_compact.py`, ADR 31c §2.2):** sebelum giliran, `compact_conversation` yang sama dijalankan bila perkiraan total `context_usage` >= 80% jendela terkecil yang diketahui di rantai, atau ada pesan yang akan jatuh dari jendela riwayat dan belum tercakup ringkasan. Paling banyak sekali per giliran, batas 20 detik; gagal (`busy`, `summary_rejected`, galat, waktu habis) tidak menggeser `compact_upto` dan giliran tetap jalan. Batas berhenti sebelum pesan yang kartunya masih menunggu. Tidak jalan untuk incognito, side chat, resume, ringkasan mati, `AI_CONTEXT_BUDGET=legacy`, dan percakapan bermesin CLI. Stream mengirim `{"type":"context_compaction","status":"compacted"|"failed","messages":n,"message":...}` (UI: satu baris di awal jawaban, hanya selama sesi) dan audit `conversation:compact` dicatat.
