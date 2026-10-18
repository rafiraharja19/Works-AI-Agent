"""Catatan Explain (Phase 302): kartu penjelas di samping paragraf jawaban yang kompleks.

Pass kedua setelah jawaban final, pola sama dengan `follow_up_chips`: best-effort, tidak pernah menggagalkan
chat, keluaran tidak valid = daftar kosong. `AI_EXPLAIN_NOTES=off` adalah kill switch. Hasil disimpan di
`message_explain_notes` (tabel terpisah, Phase 301) dan dikirim klien lewat frame SSE `explain_notes`.
"""

from __future__ import annotations

import json
import logging
import os
import re
from typing import Callable, Optional

logger = logging.getLogger(__name__)

FLAG_ENV = "AI_EXPLAIN_NOTES"
MODEL = "gemini-3.5-flash-lite"
KINDS = ("reason", "fun_fact", "code_breakdown", "context")
MAX_NOTES = 6
MIN_ANSWER_CHARS = 500
MIN_BLOCK_CHARS = 60
MAX_BLOCKS = 40
MAX_PROMPT_BLOCK_CHARS = 700
MAX_PROMPT_CHARS = 9000
MAX_TITLE_CHARS = 60
MIN_BODY_CHARS = 30
MAX_BODY_CHARS = 800  # penanda **tebal**/$rumus$ ikut dihitung; sama dengan MAX_BODY di frontend (src/lib/explain-notes.ts)
ANCHOR_WORDS = 10
TIMEOUT_SECONDS = 15.0

_SKIP_ROUTES = {"ask_user_question_resume"}
_URL_RE = re.compile(r"https?://|www\.", re.IGNORECASE)
_FENCE_LINE_RE = re.compile(r"^\s*(```|~~~)")
_MARKDOWN_NOISE_RE = re.compile(r"[*_`#>\[\]()|]|\$+")
_CITE_RE = re.compile(r"\[(?:cite:[^\]]*|\d+)\]")


def enabled() -> bool:
    """Default ON; kill switch independen."""
    return (os.getenv(FLAG_ENV) or "").strip().casefold() not in {"off", "0", "false", "disabled", "no"}


def eligible(*, incognito: bool, answer: str, route: Optional[str], save_failed: bool = False) -> bool:
    """Hanya jawaban panjang yang tersimpan; bukan incognito, side chat, error, atau resume ask_user."""
    if incognito or save_failed or route in _SKIP_ROUTES:
        return False
    return len((answer or "").strip()) >= MIN_ANSWER_CHARS


def split_blocks(answer: str) -> list[str]:
    """Blok tingkat-atas: dipisah baris kosong di LUAR pagar kode. Pagar kode utuh = satu blok."""
    blocks: list[str] = []
    current: list[str] = []
    fence: Optional[str] = None
    for line in (answer or "").splitlines():
        match = _FENCE_LINE_RE.match(line)
        if match:
            marker = match.group(1)
            if fence is None:
                fence = marker
            elif fence == marker:
                fence = None
            current.append(line)
            continue
        if fence is None and not line.strip():
            if current:
                blocks.append("\n".join(current).strip())
                current = []
            continue
        current.append(line)
    if current:
        blocks.append("\n".join(current).strip())
    return [block for block in blocks if block]


def anchor_quote(block: str) -> str:
    """Kutipan pendek awal blok (teks polos) untuk mencocokkan paragraf di klien."""
    lines = block.splitlines()
    if lines and _FENCE_LINE_RE.match(lines[0]):
        # Pagar kode: kutipan diambil dari isi, bukan baris info fence (mis. "```text"), yang tidak tampil di DOM klien.
        lines = lines[1:]
    text = _CITE_RE.sub(" ", "\n".join(lines))
    text = _MARKDOWN_NOISE_RE.sub(" ", text)
    return " ".join(text.split()[:ANCHOR_WORDS])


_JSON_ESCAPE_OR_LONE_BACKSLASH = re.compile(r'\\(?:["\\/]|u[0-9a-fA-F]{4}|[nrtbf](?![A-Za-z]))|\\')


def repair_latex_escapes(raw: str) -> str:
    """Rumus LaTeX di dalam string JSON ditulis model dengan SATU backslash ("\\sin", "\\theta"): `\\s`/`\\c` tidak valid dan `\\t`/`\\f`/`\\b`
    diam-diam menjadi tab/form-feed/backspace. Escape JSON sah (`\\"`, `\\\\`, `\\/`, `\\uXXXX`, serta `\\n \\r \\t \\b \\f` yang TIDAK diikuti huruf)
    dibiarkan; backslash lain digandakan agar menjadi backslash literal."""
    return _JSON_ESCAPE_OR_LONE_BACKSLASH.sub(lambda match: match.group(0) if len(match.group(0)) > 1 else "\\\\", raw)


_CALC_FENCE_RE = re.compile(r"```calc[ \t]*\n.*?\n?```[ \t]*\n?", re.DOTALL)
_CALC_TOKEN_LINE_RE = re.compile(r"^[ \t]*\[\[calc:[A-Za-z0-9_,\s]+\]\][ \t]*$", re.MULTILINE)
_VAL_TOKEN_RE = re.compile(r"\[\[val:[A-Za-z0-9_]+(?:\|([^\]\[\n|]{0,40}))?\]\]")


def strip_calc_markup(answer: str) -> str:
    """Jawaban berhitung memuat blok ```calc (JSON model rumus) dan token [[calc:..]]/[[val:..]] yang bukan teks bacaan: dibuang agar
    kartu dibuat dari prosa dan rumusnya saja (token nilai diganti teks cadangannya)."""
    text = _CALC_FENCE_RE.sub("", answer or "")
    text = _CALC_TOKEN_LINE_RE.sub("", text)
    text = _VAL_TOKEN_RE.sub(lambda match: match.group(1) or "", text)
    return re.sub(r"\n{3,}", "\n\n", text).strip()


def clean_title(title: str) -> str:
    """Judul kartu teks polos: penanda tebal/miring/kode dan $ dibuang."""
    return " ".join(re.sub(r"[*`$]", "", title or "").split())


def clean_body(body: str) -> str:
    """Isi kartu boleh **tebal**, *miring*, `kode`, dan $rumus$; penanda yang tidak berpasangan dibuang agar klien tidak menampilkan
    sisa tanda. Heading `#` di awal dibuang (kartu hanya satu paragraf)."""
    text = " ".join((body or "").split())
    text = re.sub(r"^#+\s*", "", text)
    if len(re.findall(r"(?<!\\)\$", text)) % 2:
        text = re.sub(r"(?<!\\)\$", "", text)
    if text.count("`") % 2:
        text = text.replace("`", "")
    # Bintang di luar rumus: jumlah ganjil (mis. satu "*" nyasar) -> semua bintang dibuang.
    outside = re.sub(r"\$[^$]*\$", "", text)
    if outside.count("*") % 2:
        text = text.replace("*", "")
    return " ".join(text.split())


def _eligible_block(block: str) -> bool:
    if len(block) < MIN_BLOCK_CHARS:
        return False
    return not block.lstrip().startswith("#")


def build_prompt(user_message: str, blocks: list[str]) -> str:
    shown: list[str] = []
    budget = MAX_PROMPT_CHARS
    for index, block in enumerate(blocks[:MAX_BLOCKS]):
        entry = f"[{index}] {block[:MAX_PROMPT_BLOCK_CHARS]}"
        if budget - len(entry) < 0:
            break
        budget -= len(entry)
        shown.append(entry)
    return (
        "Kamu menulis catatan samping singkat untuk jawaban asisten yang SUDAH selesai. Catatan tampil di "
        "margin kanan, di sebelah satu blok jawaban. Pilih hanya blok yang kompleks (penjelasan sulit, rumus, "
        "kode, diagram ASCII) atau yang punya konteks menarik; BOLEH memilih nol blok.\n"
        "Aturan:\n"
        f"- Maksimal {MAX_NOTES} catatan, satu per blok, hanya untuk blok yang benar-benar memerlukannya.\n"
        "- Setiap catatan MENAMBAH informasi yang belum ada di blok itu; jangan mengulang atau merangkum blok.\n"
        f"- kind salah satu: {', '.join(KINDS)}.\n"
        "  reason = alasan kenapa jawaban/rumus/pendekatan ini dipilih; fun_fact = fakta menarik terkait blok; "
        "code_breakdown = bedah baris kode atau bagian diagram; context = latar belakang/istilah tambahan.\n"
        f"- title maksimal {MAX_TITLE_CHARS} karakter, TEKS POLOS (tanpa tanda * ` atau $). body satu paragraf ({MIN_BODY_CHARS}-"
        f"{MAX_BODY_CHARS} karakter), bahasa sama dengan jawaban, tanpa tautan, tanpa heading, daftar, atau pagar kode.\n"
        "- Rumus atau notasi matematika/fisika di body ditulis LaTeX di antara satu tanda dolar, mis. $\\sin(2\\theta)$, "
        "$v_0^2$, $\\theta = 45^\\circ$ (jangan menulis rumus sebagai teks mentah seperti sin(2theta)).\n"
        "- Beri penekanan pada informasi penting agar mudah dipindai, hemat (sekitar 3-5 penekanan per catatan, jangan seluruh "
        "kalimat): **tebal** untuk rumus/hasil angka kunci, nama orang, tanggal atau waktu penting, dan kesimpulan; *miring* untuk "
        "istilah asing atau teknis, judul karya, dan kondisi/syarat; ***tebal-miring*** hanya untuk SATU kesimpulan terpenting "
        "per catatan. Rumus tebal ditulis **$x^2$**.\n"
        "- Bila beberapa catatan berasal dari blok yang bersebelahan atau dari SATU daftar, buat paling banyak 2 catatan untuk daftar itu "
        "dan tiap isinya singkat (maksimal sekitar 450 karakter) agar kartu tidak saling berdesakan di layar.\n"
        "- Jangan mengarang fakta; jika ragu, jangan buat catatan.\n"
        'Keluarkan HANYA array JSON, mis. [{"block_index": 2, "kind": "reason", "title": "...", "body": "..."}]; '
        "array kosong [] bila tidak ada yang layak.\n\n"
        f"Pertanyaan pengguna: {(user_message or '').strip()[:600]}\n\n"
        "Blok jawaban:\n" + "\n\n".join(shown)
    )


def parse_notes(raw: Optional[str], blocks: list[str]) -> list[dict]:
    """Ambil array catatan tervalidasi. Tidak pernah melempar. `anchor_quote` dihitung server dari blok."""
    if not raw:
        return []
    text = raw.strip()
    fence = re.match(r"^```(?:json)?\s*(.*?)\s*```$", text, re.DOTALL | re.IGNORECASE)
    if fence:
        text = fence.group(1).strip()
    start, end = text.find("["), text.rfind("]")
    if start == -1 or end <= start:
        return []
    try:
        data = json.loads(repair_latex_escapes(text[start : end + 1]))
    except (ValueError, TypeError):
        return []
    if not isinstance(data, list):
        return []
    notes: list[dict] = []
    used: set[int] = set()
    for item in data:
        if not isinstance(item, dict):
            continue
        index = item.get("block_index")
        kind = item.get("kind")
        title = clean_title(str(item.get("title") or ""))
        body = clean_body(str(item.get("body") or ""))
        if isinstance(index, bool) or not isinstance(index, int) or not 0 <= index < len(blocks):
            continue
        if index in used or kind not in KINDS or not _eligible_block(blocks[index]):
            continue
        if not title or len(title) > MAX_TITLE_CHARS:
            continue
        if not MIN_BODY_CHARS <= len(body) <= MAX_BODY_CHARS:
            continue
        if _URL_RE.search(title) or _URL_RE.search(body):
            continue
        quote = anchor_quote(blocks[index])
        if not quote:
            continue
        used.add(index)
        notes.append({
            "id": f"n{len(notes) + 1}",
            "block_index": index,
            "anchor_quote": quote,
            "kind": kind,
            "title": title,
            "body": body,
        })
        if len(notes) >= MAX_NOTES:
            break
    notes.sort(key=lambda note: note["block_index"])
    for position, note in enumerate(notes, start=1):
        note["id"] = f"n{position}"
    return notes


def generate_notes(
    user_message: str,
    assistant_message: str,
    *,
    generate_fn: Optional[Callable[..., str]] = None,
    redact: Optional[Callable[[str], str]] = None,
) -> list[dict]:
    """Panggil LLM kecil (sinkron; jalankan lewat thread). Kembalikan catatan tervalidasi, atau []."""
    try:
        if generate_fn is None:
            from gemini_client import generate as generate_fn  # impor malas: modul tetap murni saat diuji
        if redact is None:
            from secret_redaction import redact_secrets as redact
        # Redaksi sebelum memblok agar anchor_quote berasal dari teks yang sama dengan yang dilihat model.
        clean = strip_calc_markup(redact(assistant_message or ""))
        blocks = split_blocks(clean)
        if not any(_eligible_block(block) for block in blocks):
            return []
        prompt = build_prompt(redact(user_message or ""), blocks)
        from request_context import provider_call_purpose

        with provider_call_purpose("explain_notes"):
            raw = generate_fn(
                contents=[{"role": "user", "text": prompt}],
                model=MODEL,
                temperature=0.3,
                max_output_tokens=2400,  # rumus LaTeX dan penanda penekanan memperpanjang isi kartu
                fallback_models=[],
                raise_on_failure=True,
            )
        return parse_notes(raw, blocks)
    except Exception as exc:  # noqa: BLE001 - best-effort, tidak boleh mengganggu chat
        logger.warning(f"EXPLAIN-NOTES WARNING: {type(exc).__name__}")
        return []


def save_notes(message_id: str, user_id: str, notes: list[dict]) -> bool:
    """Upsert ke `message_explain_notes` (SQLite). False bila gagal (fail-open). `user_id` tidak dipakai (satu pengguna)."""
    if not notes or not message_id:
        return False
    try:
        from store import db  # impor malas: modul tetap murni saat diuji

        db.execute(
            "INSERT INTO message_explain_notes (message_id, notes, created_at) VALUES (?, ?, ?) "
            "ON CONFLICT (message_id) DO UPDATE SET notes = excluded.notes",
            (message_id, db.dumps(notes), db.now_iso()),
        )
        return True
    except Exception as exc:  # noqa: BLE001
        logger.warning(f"EXPLAIN-NOTES SAVE WARNING: {type(exc).__name__}")
        return False
