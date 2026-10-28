"""Model kalkulasi rumus interaktif (Phase 304).

Untuk jawaban matematis/sains berlapis, model menulis SATU blok ```calc (JSON: variabel + persamaan) dan memakai token di prosa:
`[[calc:<id_persamaan>]]` (rumus interaktif, satu baris sendiri) dan `[[val:<id_variabel>]]` (angka terikat di kalimat).
Backend TIDAK mengevaluasi (evaluator ada di frontend, mathjs terbatas); modul ini:
  * menyediakan teks prompt + pemicu (`wants_calc`),
  * memvalidasi model (`validate_model`, memakai whitelist `safe_math` yang sama dengan frontend) dan menganalisis jawaban akhir
    untuk telemetri (`analyze`) -- blok tidak valid tetap disaring ulang oleh frontend, yang jatuh ke rumus statis.
Streaming tidak bisa ditulis ulang di tengah jalan, jadi fallback statis menjadi tanggung jawab klien; `AI_CALC_MODEL=off` mematikan prompt.
"""

from __future__ import annotations

import json
import logging
import os
import re
from typing import Any, Optional

import calc_functions
from safe_math import ALLOWED_CONSTANTS, ALLOWED_FUNCTIONS, IDENTIFIER_PATTERN, validate_expression

logger = logging.getLogger(__name__)
FLAG_ENV = "AI_CALC_MODEL"
MAX_VARIABLES = 24
MAX_EQUATIONS = 16
MAX_EXPR_CHARS = 400
MAX_SERIES = 30  # elemen per variabel berderet (Calc v2 2b)
MAX_MATRIX_SIDE = 4  # matriks sampai 4x4 (Calc v2 2c)
MAX_UNITS_PER_VARIABLE = 6
MAX_LATEX_CHARS = 300
MAX_LABEL_CHARS = 60
MAX_FENCE_CHARS = 16000
MAX_SCENARIOS = 4  # skenario tambahan di luar nilai awal (Calc v2 Gerbang 4)
MAX_SCENARIO_CHANGES = 12
MAX_SCENARIO_LABEL_CHARS = 40

_ID_RE = re.compile(r"^[a-z][a-z0-9_]{0,23}$")
_UNIT_RE = re.compile(r"^[^\\`$<>\n]{1,16}$")  # boleh spasi ("kg m/s"); tanpa backslash/backtick/$/tag
_FENCE_RE = re.compile(r"```calc[ \t]*\n(.*?)\n?```", re.DOTALL)
_VAR_REF_RE = re.compile(r"@\{([a-z][a-z0-9_]{0,23})\}")
# [[calc:e1]] atau token grup [[calc:e1,e2,e3]] (satu kartu solusi bertahap di frontend)
_CALC_TOKEN_RE = re.compile(r"\[\[calc:([A-Za-z0-9_]+(?:\s*,\s*[A-Za-z0-9_]+)*)\]\]")


def calc_token_ids(text: str) -> list[str]:
    """Semua id persamaan yang dirujuk token calc (token grup diurai), urut kemunculan, boleh berulang."""
    return [item.strip() for group in _CALC_TOKEN_RE.findall(text or "") for item in group.split(",")]
_VAL_TOKEN_RE = re.compile(r"\[\[val:([A-Za-z0-9_]+)(?:\|[^\]\[\n|]{0,40})?\]\]")  # |teks cadangan opsional
# Perintah KaTeX yang tidak boleh ada di latex dari model (frontend sendiri yang menyuntikkan \htmlData).
_FORBIDDEN_LATEX_RE = re.compile(
    r"\\(?:href|url|input|include|includegraphics|html\w*|def|edef|gdef|xdef|let|newcommand|renewcommand|providecommand|"
    r"read|write|csname|expandafter|catcode)\b",
    re.IGNORECASE,
)
_RESERVED_IDS = ALLOWED_FUNCTIONS | ALLOWED_CONSTANTS

# Pemicu: soal hitungan dengan rumus. Sengaja agak longgar; modul ini kecil (~1,5 KB).
_TRIGGER_RE = re.compile(
    r"\bhitung\w*\b|\brumus\b|\bpersamaan\b|\bberapa\b.*\b(?:kecepatan|jarak|waktu|massa|gaya|energi|daya|tekanan|volume|luas|"
    r"keliling|suhu|arus|tegangan|hambatan|bunga|cicilan|mol|konsentrasi|ph)\b|\bkecepatan\b|\bpercepatan\b|\bgaya\b|"
    r"\benergi\b|\bdaya\b|\btekanan\b|\bhambatan\b|\btegangan\b|\bmol\b|\bmolar\w*\b|\bbunga\b|\bcicilan\b|\bluas\b|"
    r"\bvolume\b|\bkeliling\b|\bkalkulasi\b|\bcalculate\b|\bformula\b|\bequation\b|\d\s*(?:m/s|km/h|kg|joule|watt|newton|volt|ohm|mol)\b|"
    # Keuangan dan matematika terapan (Calc v2): istilah yang sering tanpa kata "hitung".
    r"\bnpv\b|\birr\b|\broi\b|\broe\b|\bcagr\b|\bwacc\b|\bkpr\b|\banuitas\b|\bdepresiasi\b|\bdiskonto\b|\bdiscount\b|\bbreak[- ]?even\b|"
    r"\barus kas\b|\bpayback\b|\bobligasi\b|\bsaham\b|\brasio (?:keuangan|lancar|utang|profitabilitas)\b|\bdupont\b|"
    r"\bsimpangan baku\b|\bvarians\b|\bdiskriminan\b|\bparabola\b|\bproyektil\b|\bfaktorial\b|\bkombinasi\b|\bpermutasi\b",
    re.IGNORECASE,
)

# Arahan wajib di AWAL instruksi (model cenderung mengikuti rencana giliran di depan, bukan bagian tengah yang panjang).
PLAN_DIRECTIVE = (
    "RENCANA GILIRAN INI (wajib dipenuhi): pertanyaan ini berisi perhitungan numerik berumus. Sertakan SATU blok ```calc dan "
    "token [[calc:id]] / [[val:id]] sesuai bagian RUMUS INTERAKTIF di bawah. JANGAN menulis rumus yang sama dengan $$...$$, "
    "dan JANGAN menulis angka hasil hitungan sebagai teks biasa bila sudah ada token [[val:id]]-nya.\n\n"
)

PROMPT_TEXT = """RUMUS INTERAKTIF (calc)
WAJIB untuk jawaban yang berisi perhitungan numerik dengan rumus yang punya variabel (fisika, kimia, matematika terapan,
keuangan, statistik dasar). Rumus konseptual tanpa angka tetap ditulis $$...$$ biasa dan TIDAK memakai token di bawah.
Bila jawaban tidak berisi perhitungan, JANGAN menulis blok ```calc atau token apa pun (tanpa blok contoh/dummy).
1. Tulis SATU blok ```calc berisi JSON (di akhir jawaban atau sebelum pemakaian pertama), tanpa teks lain di dalam blok:
   {"variables":[{"id":"m","symbol":"m","label":"Massa","value":2,"unit":"kg","units":[{"symbol":"g","factor":0.001}]},
                 {"id":"v","symbol":"v","label":"Kecepatan","value":3,"unit":"m/s"},
                 {"id":"ek","symbol":"E_k","label":"Energi kinetik","value":null,"unit":"J"}],
    "equations":[{"id":"e1","target":"ek","expr":"0.5*m*v^2","latex":"@{ek} = \\\\frac{1}{2}\\\\,@{m}\\\\,@{v}^{2}"}]}
2. variables: id huruf kecil/angka/underscore (maks 24, unik, bukan nama fungsi seperti sin/log), symbol = LaTeX simbol, label singkat,
   value = angka awal (null bila hasil hitungan atau diisi pengguna), unit = satuan dasar. units (opsional) = satuan alternatif dengan
   factor ke satuan dasar (nilai_dasar = nilai * factor, boleh offset untuk suhu). Maks 12 variabel, 6 persamaan.
   Konstanta pi dan e ditulis langsung di expr; JANGAN dijadikan variabel atau id (id pi/e/sin/log dll ditolak).
3. equations: target = id variabel hasil (satu persamaan per target); expr = ekspresi aritmetika murni hanya dengan id variabel,
   + - * / ^ ( ), serta fungsi sin cos tan sqrt abs exp log log10 log2 pow min max dan konstanta pi e (tanpa satuan, tanpa '=').
   Persamaan berlapis: target persamaan awal boleh dipakai di expr persamaan berikutnya (tanpa siklus). latex memakai @{id} di setiap
   tempat variabel harus bisa diklik (maks 300 karakter, tanpa perintah href, url, html*, atau def).
4. Di prosa: SETIAP persamaan di blok WAJIB punya baris [[calc:id_persamaan]]-nya sendiri, PERSIS satu baris sendiri di tempat rumus
   ditampilkan (jangan menulis rumus yang sama lagi dengan $$),
   dan [[val:id_variabel]] di dalam kalimat untuk angka yang harus ikut berubah saat pengguna mengganti nilai (mis. "energinya [[val:ek]]").
   Token [[val:id]] sudah menampilkan nilai BESERTA satuannya: JANGAN menulis satuan lagi setelah token (tulis "[[val:ek]]", bukan "[[val:ek]] J").
   Id di dalam token HARUS persis sama dengan id di blok (mis. [[val:v]], BUKAN nama deskriptif seperti [[val:kecepatan_rata_rata]]).
   Angka di kalimat yang bukan hasil rumus tetap ditulis biasa.
5. Nilai awal harus konsisten: hasil awal yang kamu tulis di prosa sama dengan hitungan expr dengan value awal."""


TOOL_FLAG_ENV = "AI_CALC_TOOL"

# Mode tool (default): model mendefinisikan rumus lewat function call `define_calculation` (skema dipaksa, galat dikembalikan agar
# model memperbaiki), bukan menulis blok ```calc bebas. Server menempelkan blok yang sudah valid di akhir jawaban.
TOOL_PLAN_DIRECTIVE = (
    "RENCANA GILIRAN INI (wajib dipenuhi): pertanyaan ini berisi perhitungan numerik berumus. Panggil tool `define_calculation` "
    "SATU KALI sebelum menulis jawaban akhir, lalu pakai token [[calc:id]] / [[val:id|nilai]] persis seperti dibalas tool. JANGAN "
    "menulis blok ```calc sendiri, JANGAN menulis rumus yang sama dengan $$...$$, dan JANGAN menulis angka hasil sebagai teks biasa.\n\n"
)

TOOL_PROMPT_TEXT = """RUMUS INTERAKTIF (calc)
WAJIB untuk jawaban yang berisi perhitungan numerik dengan rumus yang punya variabel (fisika, kimia, matematika terapan,
keuangan, statistik dasar). Rumus konseptual tanpa angka tetap ditulis $$...$$ biasa dan TIDAK memakai token di bawah.
Bila jawaban tidak berisi perhitungan, JANGAN menulis blok ```calc atau token apa pun (tanpa blok contoh/dummy).
1. Panggil tool `define_calculation` SATU KALI (setelah tool `calculate` bila perlu) dengan semua variabel dan persamaan; jangan menulis
   blok ```calc. Bila tool membalas galat, perbaiki argumen lalu panggil ulang sekali; bila gagal lagi, jawab tanpa token. Bila setelah membaca balasan tool kamu perlu persamaan tambahan (total, selisih, rasio untuk tabel),
   boleh SATU panggilan lanjutan yang memuat SEMUA id lama ditambah yang baru.
2. variables: id huruf kecil/angka/underscore (maks 24 karakter, unik, bukan nama fungsi atau konstanta seperti sin/log/pi/e), symbol =
   LaTeX simbol, label singkat, value = angka awal (kosongkan untuk hasil hitungan), unit = satuan dasar (kosongkan bila tanpa satuan).
   units (opsional) = satuan alternatif dengan factor ke satuan dasar (nilai_dasar = nilai * factor; offset untuk suhu). Maks 24 variabel
   dan 16 persamaan. Nilai negatif boleh (mis. arus kas awal -1000000). Persentase: simpan angka persen apa adanya (value 10, unit "%")
   dan bagi 100 di expr (r/100). Uang: unit "Rp" (tampil "Rp 1.234.567"); skala besar lewat units (mis. juta, factor 1000000).
3. equations: target = id variabel hasil (satu persamaan per target); expr = ekspresi aritmetika murni hanya dengan id variabel,
   + - * / ^ ( ), fungsi sin cos tan asin acos atan sqrt abs exp log log10 log2 pow min max floor ceil round dan konstanta pi e (tanpa
   satuan, tanpa '=', maks 400 karakter). Fungsi spreadsheet (HURUF BESAR, rate selalu desimal mis. r/100): NPV(rate, c0, c1, ..., cn)
   dengan c0 = arus kas periode 0 (tanpa diskon, negatif untuk investasi), PMT(rate, n, pv) cicilan per periode, FV(rate, n, pv), PV(rate, n, fv),
   FACT(n), NCR(n, k) kombinasi, NPR(n, k) permutasi, IRR(c0, c1, ...) laju imbal hasil internal (desimal; 0,15 = 15%; tulis IRR(...)*100 dengan unit "%" pada variabel hasilnya). DERET data
   (maks 30 angka; isi `values` sebagai ganti `value`, mis. arus kas per tahun atau data statistik): NPV(rate, deret), IRR(deret),
   SUM, MEAN, MEDIAN, COUNT, MIN, MAX, STD/VAR (sampel, n-1), STDP/VARP (populasi), AT(deret, i) (i mulai 1), DOT(a, b), NORM(a),
   CROSS(a, b, i). Operasi + - * / ^ pada deret berlaku per elemen, mis. SUM((x-MEAN(x))^2). Deret hanya masukan: target persamaan
   harus satu angka. MATRIKS (sisi 1..4): isi `values` baris demi baris + `shape` [baris, kolom]; DET(M), TRACE(M), MAT(M, i, j) (elemen baris i
   kolom j, mulai 1), INV(M, i, j) (elemen invers), MATMUL(A, B, i, j) (elemen hasil A x B), SOLVE(A, b, i) (solusi ke-i dari A x = b,
   b vektor). KALKULUS numerik: definisikan fungsi sebagai variabel HASIL fx (satu persamaan, mis. fx = x^2) lalu DERIV(fx, x) (turunan di
   nilai x saat ini) atau INTEG(fx, x, a, b) (integral x dari a ke b); argumen pertama dan kedua adalah ID variabel (fx hasil, x masukan skalar),
   tidak boleh bersarang. Sudut dalam derajat: kalikan pi/180 di expr. Persamaan berlapis: target persamaan awal boleh
   dipakai persamaan berikutnya (tanpa siklus). latex memakai @{id} di setiap tempat variabel harus bisa diklik (maks 300 karakter).
4. Tool membalas daftar token siap-salin. Di prosa: SETIAP persamaan wajib muncul di TEPAT SATU token [[calc:...]] (jangan mengulang token yang sama di ringkasan
   lalu lagi di rincian) yang berdiri di BARISNYA SENDIRI di
   tempat rumus ditampilkan, TANPA dibungkus $$...$$. Perhitungan yang berurutan (langkah 1 -> 2 -> 3) ditulis dalam SATU token grup
   [[calc:e1,e2,e3]] sehingga tampil sebagai satu kartu solusi bertahap (jangan memecah tiap langkah ke sub-judul atau token terpisah).
   JANGAN menulis baris substitusi angka sendiri (mis. "E = 1/2 . 2 . 3^2 = 9 J"): kartu menampilkannya otomatis dan selalu mutakhir. Angka
   hasil di kalimat ditulis dengan token dari tool, lengkap dengan nilai cadangannya, mis. [[val:ek|9 J]] (salin PERSIS dari balasan tool;
   token sudah memuat satuan, jangan menulis satuan lagi setelahnya). Tulis token [[val:..]] di dalam kalimat biasa, JANGAN di dalam
   rumus $...$ atau $$...$$ (di sana ia hanya teks statis).
   TABEL dan ringkasan di prosa: setiap angka hasil hitungan (cicilan, total, selisih, persentase) HARUS berasal dari variabel hasil di model dan ditulis
   dengan token [[val:id|nilai]], juga di dalam sel tabel markdown. Jangan menghitung angka sendiri di prosa; bila butuh total atau selisih, jadikan
   persamaan di model dulu (mis. total_bayar, selisih), lalu pakai tokennya. Untuk skenario, nilai skenario selain yang aktif ditulis lewat tabel
   perbandingan di kartu, bukan diketik ulang.
5. Nilai awal di prosa harus konsisten dengan hitungan tool (angka dari balasan tool/`calculate` adalah sumber kebenaran).
   TANDA fungsi keuangan: PMT, FV, PV BUKAN gaya Excel: nilainya bertanda SAMA dengan pv (pv positif -> cicilan positif). Jangan menegasi pv
   (tulis PMT(r/100/12, n, pinjaman), bukan PMT(.., -pinjaman)).
6. SKENARIO (opsional, maks 4): bila pengguna membandingkan pilihan (mis. tenor 10 vs 15 tahun, bunga 8% vs 10%), JANGAN membuat variabel
   kembar per pilihan (tenor_1, tenor_2, cicilan_1, cicilan_2). Buat SATU model (variabel nilai awal = pilihan pertama) dan isi `scenarios` di tool:
   [{"id":"s1","label":"Tenor 15 tahun","changes":[{"id":"n","value":180}]}]. changes hanya boleh mengubah variabel MASUKAN skalar (bukan hasil
   dan bukan deret), nilai dalam satuan dasar. Nilai awal variabel tetap skenario dasar; kartu otomatis menampilkan tab dan tabel
   perbandingan. Bila tetap menulis tabel perbandingan di prosa, salin nilai tiap skenario PERSIS dari `scenario_values` pada balasan tool (jangan menghitung ulang, jangan mengganti satuan/format). Pengguna juga bisa mencari nilai masukan
   agar hasil mencapai target lewat tombol di kartu, jadi jangan menghitung balik manual dengan tebak-tebakan."""


def tool_enabled() -> bool:
    return enabled() and (os.getenv(TOOL_FLAG_ENV) or "").strip().casefold() not in {"off", "0", "false", "disabled", "no"}


def enabled() -> bool:
    return (os.getenv(FLAG_ENV) or "").strip().casefold() not in {"off", "0", "false", "disabled", "no"}


def wants_calc(message: str, route: Any = None) -> bool:
    """Apakah giliran ini layak mendapat modul prompt `calc` (pesan bertema hitungan atau rute needs_calculation)."""
    if not enabled():
        return False
    if getattr(route, "needs_calculation", False):
        return True
    return bool(_TRIGGER_RE.search(message or ""))


def extract_fence(text: str) -> Optional[str]:
    """Isi blok ```calc pertama, atau None."""
    match = _FENCE_RE.search(text or "")
    return match.group(1) if match else None


def _number(value: Any) -> Optional[float]:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    number = float(value)
    return number if number == number and abs(number) != float("inf") else None


def _clean_text(value: Any, limit: int) -> str:
    return " ".join(str(value or "").split()).replace("`", "'")[:limit]  # backtick akan merusak pagar ```calc


# Aksara CJK/Hangul/Kana yang kadang menyelip di teks model berbahasa Indonesia (mis. "Ar수 kas"); simbol ilmiah (Δ, μ, °) tetap aman.
_STRAY_SCRIPT_RE = re.compile("[぀-ヿ㐀-䶿一-鿿가-힯]")
# Singkatan keuangan yang ditulis kapital pada label hasil buatan otomatis ("Irr proyek" -> "IRR proyek").
_ACRONYMS = frozenset({"irr", "npv", "roe", "roi", "roa", "wacc", "cagr", "ebit", "ebitda", "pv", "fv", "pmt", "kpr", "ppn", "bep", "eps", "per", "pbv"})


# Singkatan umum pada sufiks id hasil buatan otomatis ("h_max" -> "Maksimum (h)").
_LABEL_WORDS = {"max": "maksimum", "min": "minimum", "tot": "total", "avg": "rata-rata", "awal": "awal", "akhir": "akhir"}


def _clean_label(value: Any, limit: int) -> str:
    return _clean_text(_STRAY_SCRIPT_RE.sub("", str(value or "")), limit)


def _auto_label(variable_id: str) -> str:
    """Label dari id variabel: kata dipisah underscore, huruf pertama kapital, singkatan keuangan dikapitalkan semua."""
    words = [word for word in re.split(r"[_\s]+", variable_id) if word]
    # Id seperti "t_total"/"h_max": huruf tunggal adalah simbol besaran, jadi tampil "Total (t)" / "Maksimum (h)", bukan "T total".
    if len(words) > 1 and len(words[0]) == 1:
        rest = [_LABEL_WORDS.get(word.lower(), word) for word in words[1:]]
        label = " ".join(rest)
        return _clean_text(f"{label[:1].upper()}{label[1:]} ({words[0]})", MAX_LABEL_CHARS)
    shown = [word.upper() if word.lower() in _ACRONYMS else word for word in words]
    if shown and shown[0] == words[0]:
        shown[0] = shown[0].capitalize()
    return _clean_text(" ".join(shown), MAX_LABEL_CHARS)


def _validate_units(raw: Any) -> tuple[Optional[list[dict]], Optional[str]]:
    if raw in (None, []):
        return [], None
    if not isinstance(raw, list) or len(raw) > MAX_UNITS_PER_VARIABLE:
        return None, "units tidak valid"
    units: list[dict] = []
    for item in raw:
        if not isinstance(item, dict) or not isinstance(item.get("symbol"), str) or not _UNIT_RE.match(item["symbol"]):
            return None, "simbol satuan tidak valid"
        factor = _number(item.get("factor"))
        offset = _number(item.get("offset", 0))
        if factor is None or factor <= 0 or offset is None:
            return None, "factor/offset satuan tidak valid"
        units.append({"symbol": item["symbol"], "factor": factor, "offset": offset})
    return units, None


def _validate_series(raw: Any) -> tuple[Optional[list[float]], Optional[str]]:
    """`values` opsional: deret 1..MAX_SERIES angka hingga. Mengembalikan (deret | None, galat)."""
    if raw is None:
        return None, None
    if not isinstance(raw, list) or not 1 <= len(raw) <= MAX_SERIES:
        return None, f"values harus array 1..{MAX_SERIES} angka"
    numbers: list[float] = []
    for item in raw:
        number = _number(item)
        if number is None:
            return None, "values hanya boleh berisi angka"
        numbers.append(number)
    return numbers, None


def _validate_shape(raw: Any, series: Optional[list[float]]) -> tuple[Optional[list[int]], Optional[str]]:
    """`shape` opsional [baris, kolom] (1..MAX_MATRIX_SIDE) untuk matriks; `values` harus tepat baris*kolom."""
    if raw is None:
        return None, None
    if series is None:
        return None, "shape butuh values"
    if (
        not isinstance(raw, list)
        or len(raw) != 2
        or any(isinstance(side, bool) or not isinstance(side, int) or not 1 <= side <= MAX_MATRIX_SIDE for side in raw)
    ):
        return None, f"shape harus [baris, kolom] dengan sisi 1..{MAX_MATRIX_SIDE}"
    if raw[0] * raw[1] != len(series):
        return None, "banyak values harus sama dengan baris*kolom"
    return [raw[0], raw[1]], None


def _has_cycle(depends: dict[str, set[str]]) -> bool:
    state: dict[str, int] = {}

    def visit(node: str) -> bool:
        if state.get(node) == 1:
            return True
        if state.get(node) == 2:
            return False
        state[node] = 1
        if any(visit(child) for child in depends.get(node, ()) if child in depends):
            return True
        state[node] = 2
        return False

    return any(visit(node) for node in depends)


_DOUBLE_BACKSLASH_COMMAND_RE = re.compile(r"\\\\(?=[A-Za-z,;:!])")  # perintah atau spasi tipis (\\, \\; \\: \\!)


def normalize_latex(latex: str) -> str:
    """Model sering meng-escape backslash dua kali (JSON dalam JSON): dua backslash + huruf dijadikan satu perintah LaTeX."""
    return _DOUBLE_BACKSLASH_COMMAND_RE.sub(lambda _match: chr(92), latex)


def _validate_scenarios(raw: Any, variables: dict[str, dict], targets: set[str]) -> tuple[list[dict], list[str]]:
    """Skenario opsional: `{id, label, changes:[{id, value}]}`; `id` perubahan = masukan skalar (bukan hasil/deret), nilai satuan dasar."""
    if raw is None:
        return [], []
    if not isinstance(raw, list) or len(raw) > MAX_SCENARIOS:
        return [], [f"scenarios harus array 0..{MAX_SCENARIOS} objek"]
    scenarios: list[dict] = []
    errors: list[str] = []
    seen: set[str] = set()
    for item in raw:
        if not isinstance(item, dict):
            errors.append("skenario bukan objek")
            continue
        scenario_id = item.get("id")
        if not isinstance(scenario_id, str) or not _ID_RE.match(scenario_id) or scenario_id in seen:
            errors.append(f"id skenario tidak valid atau ganda: {scenario_id!r}")
            continue
        changes_raw = item.get("changes")
        if not isinstance(changes_raw, list) or not 1 <= len(changes_raw) <= MAX_SCENARIO_CHANGES:
            errors.append(f"changes skenario {scenario_id} harus array 1..{MAX_SCENARIO_CHANGES} objek {{id, value}}")
            continue
        changes: list[dict] = []
        problem = None
        for change in changes_raw:
            variable_id = change.get("id") if isinstance(change, dict) else None
            number = _number(change.get("value")) if isinstance(change, dict) else None
            variable = variables.get(variable_id) if isinstance(variable_id, str) else None
            if variable is None or variable_id in targets or "values" in variable:
                problem = f"skenario {scenario_id}: '{variable_id}' harus id variabel MASUKAN skalar (bukan hasil atau deret)"
            elif number is None:
                problem = f"skenario {scenario_id}: value untuk {variable_id} bukan angka"
            elif any(entry["id"] == variable_id for entry in changes):
                problem = f"skenario {scenario_id}: variabel {variable_id} muncul dua kali"
            if problem:
                break
            changes.append({"id": variable_id, "value": number})
        if problem:
            errors.append(problem)
            continue
        seen.add(scenario_id)
        label = _clean_text(item.get("label"), MAX_SCENARIO_LABEL_CHARS) or scenario_id
        scenarios.append({"id": scenario_id, "label": label, "changes": changes})
    return scenarios, errors


_GARBLED_ID_RE = re.compile(r"^([a-z][a-z0-9_]{0,23})[\s,:;`'\"{}\[\]=].*$", re.DOTALL)


def _clean_garbled_id(value: Any) -> Any:
    """Model kecil sesekali mengirim JSON kusut sehingga id berisi sisa objek (mis. "p,label:" atau "d1,label:Diskon"): ambil id valid di depannya."""
    if isinstance(value, str) and not _ID_RE.match(value):
        stripped = value.strip()
        if _ID_RE.match(stripped):
            return stripped
        match = _GARBLED_ID_RE.match(stripped)
        if match:
            return match.group(1)
    return value


MAX_ALIASES = 24
_ALIAS_ID_RE = re.compile(r"^[A-Za-z0-9_]{1,40}$")


def _validate_aliases(raw: Any, variable_ids: set[str]) -> dict[str, str]:
    """`aliases`: id token [[val:..]] yang salah -> id variabel sebenarnya (dibuat server dari teks cadangan). Entri tidak valid dibuang."""
    if not isinstance(raw, dict):
        return {}
    aliases: dict[str, str] = {}
    for key, target in raw.items():
        if isinstance(key, str) and isinstance(target, str) and _ALIAS_ID_RE.match(key) and key not in variable_ids and target in variable_ids:
            aliases[key] = target
        if len(aliases) >= MAX_ALIASES:
            break
    return aliases


def validate_model_all(data: Any) -> tuple[Optional[dict], list[str]]:
    """Validasi + normalisasi dan kumpulkan SEMUA masalah struktur sekaligus (model memperbaikinya dalam satu panggilan ulang).

    Mengembalikan (model, []) bila valid, atau (None, daftar_galat).
    """
    if not isinstance(data, dict):
        return None, ["model bukan objek"]
    raw_variables, raw_equations = data.get("variables"), data.get("equations")
    if not isinstance(raw_variables, list) or not 1 <= len(raw_variables) <= MAX_VARIABLES:
        return None, [f"variables harus array 1..{MAX_VARIABLES} objek"]
    if not isinstance(raw_equations, list) or not 1 <= len(raw_equations) <= MAX_EQUATIONS:
        return None, [f"equations harus array 1..{MAX_EQUATIONS} objek"]

    errors: list[str] = []
    variables: dict[str, dict] = {}
    invalid_ids: set[str] = set()  # id variabel yang ditolak: galat turunannya di persamaan tidak dilaporkan ganda
    for item in raw_variables:
        if not isinstance(item, dict):
            errors.append("variabel bukan objek")
            continue
        var_id = _clean_garbled_id(item.get("id"))
        if not isinstance(var_id, str) or not _ID_RE.match(var_id) or var_id in _RESERVED_IDS or var_id in variables:
            errors.append(
                f"id variabel tidak valid atau ganda: {var_id!r} (harus huruf KECIL/angka/underscore, diawali huruf, maks 24 karakter, "
                "unik, dan bukan nama fungsi atau konstanta seperti sin, log, pi, e)"
            )
            if isinstance(var_id, str):
                invalid_ids.add(var_id.lower())
                invalid_ids.add(var_id)
            continue
        value = item.get("value")
        number = None if value is None else _number(value)
        problem = None
        if value is not None and number is None:
            problem = f"value variabel {var_id} bukan angka"
        unit = item.get("unit")
        if isinstance(unit, str) and not unit.strip():
            unit = None  # model sering mengirim "" untuk besaran tanpa satuan
        if problem is None and unit is not None and (not isinstance(unit, str) or not _UNIT_RE.match(unit)):
            problem = (
                f"unit variabel {var_id} tidak valid ({unit!r}: maks 16 karakter, tanpa backslash, backtick, $, < atau >; "
                "kosongkan bila tanpa satuan, mis. tulis \"derajat\" atau \"deg\")"
            )
        units, error = _validate_units(item.get("units"))
        if problem is None and error:
            problem = f"{var_id}: {error}"
        symbol = _clean_text(item.get("symbol") or var_id, 40)
        if problem is None and _FORBIDDEN_LATEX_RE.search(symbol):
            problem = f"symbol variabel {var_id} tidak aman"
        series, error = _validate_series(item.get("values"))
        if problem is None and error:
            problem = f"{var_id}: {error}"
        shape, error = _validate_shape(item.get("shape"), series)
        if problem is None and error:
            problem = f"{var_id}: {error}"
        if problem is not None:
            errors.append(problem)
            invalid_ids.add(var_id)
            continue
        variable = {
            "id": var_id,
            "symbol": symbol,
            "label": _clean_label(item.get("label"), MAX_LABEL_CHARS),
            "value": None if series is not None else number,
            "unit": unit,
            "units": units,
        }
        if series is not None:
            variable["values"] = series  # deret (Calc v2 2b): hanya sebagai masukan, tidak bisa jadi target
            if shape is not None:
                variable["shape"] = shape  # matriks (2c): values baris-demi-baris
        variables[var_id] = variable

    # Kegagalan paling sering di uji live: model menulis `target` persamaan tetapi lupa mendeklarasikan variabel hasilnya.
    # Variabel hasil tidak punya nilai awal, jadi deklarasinya bisa dibuat otomatis (label dari id, tanpa satuan).
    for item in raw_equations:
        auto_id = item.get("target") if isinstance(item, dict) else None
        if (
            isinstance(auto_id, str)
            and _ID_RE.match(auto_id)
            and auto_id not in _RESERVED_IDS
            and auto_id not in variables
            and auto_id not in invalid_ids
            and len(variables) < MAX_VARIABLES
        ):
            label = _auto_label(auto_id)
            variables[auto_id] = {
                "id": auto_id,
                "symbol": "\\text{" + re.sub(r"[^A-Za-z0-9 ]", "", label) + "}",
                "label": label,
                "value": None,
                "unit": None,
                "units": [],
            }

    equations: list[dict] = []
    targets: set[str] = set()
    equation_ids: set[str] = set()
    depends: dict[str, set[str]] = {}
    for item in raw_equations:
        if not isinstance(item, dict):
            errors.append("persamaan bukan objek")
            continue
        eq_id, target, expr, latex = item.get("id"), item.get("target"), item.get("expr"), item.get("latex")
        if not isinstance(eq_id, str) or not _ID_RE.match(eq_id) or eq_id in equation_ids:
            errors.append(f"id persamaan tidak valid atau ganda: {eq_id!r}")
            continue
        if target in invalid_ids:
            continue  # sudah dilaporkan lewat galat variabelnya
        if target not in variables or target in targets:
            reason = "sudah dipakai persamaan lain (satu persamaan per target)" if target in targets else "belum ada di `variables`"
            errors.append(
                f"target persamaan {eq_id} ({target!r}) {reason}: target HARUS id variabel hasil yang dideklarasikan di `variables` "
                f"(tanpa value) dan unik. Id yang ada: {', '.join(list(variables)[:24])}."
            )
            continue
        if "values" in variables[target]:
            errors.append(f"target persamaan {eq_id} adalah deret; hasil persamaan harus satu angka")
            continue
        if not isinstance(expr, str):
            errors.append(f"expr persamaan {eq_id} bukan teks")
            continue
        reason = validate_expression(expr, set(variables), MAX_EXPR_CHARS, calc_functions.FUNCTION_NAMES)
        if reason:
            errors.append(f"expr persamaan {eq_id}: {reason}")
            continue
        used = {name for name in IDENTIFIER_PATTERN.findall(expr) if name in variables}
        problem = None
        if target in used:
            problem = f"persamaan {eq_id} memakai targetnya sendiri"
        elif not isinstance(latex, str) or not latex.strip() or len(latex) > MAX_LATEX_CHARS:
            problem = f"latex persamaan {eq_id} tidak valid"
        elif _FORBIDDEN_LATEX_RE.search(latex):
            problem = f"latex persamaan {eq_id} memuat perintah terlarang"
        elif any(ref not in variables for ref in _VAR_REF_RE.findall(latex)):
            problem = f"latex persamaan {eq_id} merujuk variabel tidak dikenal"
        if problem is not None:
            errors.append(problem)
            continue
        targets.add(target)
        equation_ids.add(eq_id)
        depends[target] = used
        equations.append({"id": eq_id, "target": target, "expr": expr.strip(), "latex": normalize_latex(latex.strip())})

    if not errors and _has_cycle(depends):
        errors.append("ketergantungan persamaan melingkar")
    scenarios: list[dict] = []
    if not errors:
        # Skenario hanya pelengkap: bentuk yang salah (mis. JSON bersarang yang terpotong dari model kecil) dibuang, bukan menggagalkan
        # seluruh model dan kartunya.
        scenarios, scenario_errors = _validate_scenarios(data.get("scenarios"), variables, targets)
        if scenario_errors:
            logger.info("calc scenarios dibuang: %s", "; ".join(scenario_errors[:3]))
            scenarios = []
    if errors:
        return None, errors
    for target in targets:
        variables[target]["value"] = None  # hasil hitungan dihitung klien; nilai awal dari model diabaikan
    model = {"variables": list(variables.values()), "equations": equations}
    if scenarios:
        model["scenarios"] = scenarios
    aliases = _validate_aliases(data.get("aliases"), set(variables))
    if aliases:
        model["aliases"] = aliases
    return model, []


def validate_model(data: Any) -> tuple[Optional[dict], Optional[str]]:
    """Validasi + normalisasi. Mengembalikan (model, None) atau (None, alasan pertama)."""
    model, errors = validate_model_all(data)
    return (model, None) if model is not None else (None, errors[0])


def analyze(text: str) -> dict:
    """Ringkasan untuk telemetri: status absent/valid/invalid + hitungan token yang tidak punya padanan di model."""
    raw = extract_fence(text)
    calc_tokens = calc_token_ids(text)
    val_tokens = _VAL_TOKEN_RE.findall(text or "")
    if raw is None:
        return {"status": "absent", "orphan_tokens": len(calc_tokens) + len(val_tokens)} if (calc_tokens or val_tokens) else {"status": "absent"}
    if len(raw) > MAX_FENCE_CHARS:
        return {"status": "invalid", "error": "blok terlalu besar"}
    try:
        data = json.loads(raw)
    except (ValueError, TypeError):
        return {"status": "invalid", "error": "JSON tidak valid"}
    model, error = validate_model(data)
    if model is None:
        return {"status": "invalid", "error": error}
    equation_ids = {eq["id"] for eq in model["equations"]}
    variable_ids = {var["id"] for var in model["variables"]} | set(model.get("aliases", {}))
    orphans = sum(1 for token in calc_tokens if token not in equation_ids) + sum(1 for token in val_tokens if token not in variable_ids)
    return {
        "status": "valid",
        "variables": len(model["variables"]),
        "equations": len(model["equations"]),
        "calc_tokens": len(calc_tokens),
        "val_tokens": len(val_tokens),
        "orphan_tokens": orphans,
        # Persamaan yang ada di model tetapi tidak punya token [[calc:id]]: rumusnya tidak tampil interaktif di klien.
        "unused_equations": len(equation_ids - set(calc_tokens)),
    }
