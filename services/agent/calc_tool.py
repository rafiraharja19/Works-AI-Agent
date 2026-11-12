"""Tool `define_calculation` + pemulihan model rumus interaktif (Calc v2, Gerbang 1).

Model tidak lagi menulis blok ```calc bebas (uji live: 0 dari 3 prompt menghasilkan blok valid): ia memanggil tool dengan skema
JSON yang dipaksa. `CalcSession.dispatch` memvalidasi dengan `calc_model.validate_model` (aturan yang sama dengan frontend),
mengembalikan galat yang bisa diperbaiki model, dan -- bila valid -- menghitung nilai awal sehingga model menyalin token
`[[val:id|nilai]]` siap pakai (teks cadangan setelah `|` tidak pernah hilang walau UI interaktif tak tersedia).
Server lalu menempelkan blok valid di akhir jawaban (`fence_text`). Bila model tidak memanggil tool tetapi memakai token,
`repair_model` meminta LLM kecil menyusun modelnya dari jawaban (satu kali, best-effort).
"""

from __future__ import annotations

import ast
import json
import logging
import math
import re
from typing import Any, Callable, Optional, Union

from providers.tools import FunctionDeclaration, Tool

import calc_functions
import calc_model

logger = logging.getLogger(__name__)

CALC_TOOL_NAME = "define_calculation"
CALC_TOOL_NAMES = {CALC_TOOL_NAME}
MAX_CALLS = 4
REPAIR_MODEL = "gemini-3.5-flash-lite"
REPAIR_TIMEOUT_SECONDS = 30.0  # dua percobaan

# Satuan mata uang: tampil di DEPAN angka ("Rp 1.234.567"); sama dengan daftar di frontend (lib/calc/format.ts).
CURRENCY_PREFIX_UNITS = frozenset({"Rp", "IDR", "USD", "EUR", "SGD", "MYR", "GBP", "JPY", "AUD"})

_VARIABLE_SCHEMA = {
    "type": "object",
    "properties": {
        "id": {"type": "string", "description": "huruf kecil/angka/underscore, maks 24 karakter, unik; bukan sin/log/pi/e dll."},
        "symbol": {"type": "string", "description": "simbol LaTeX variabel, mis. E_k"},
        "label": {"type": "string", "description": "label singkat, mis. Energi kinetik"},
        "value": {"type": "number", "description": "angka awal; hilangkan untuk variabel hasil hitungan"},
        "unit": {"type": "string", "description": "satuan dasar (mis. kg, m/s, Rp, %); kosongkan bila tanpa satuan"},
        "shape": {
            "type": "array",
            "description": "[baris, kolom] (sisi 1..4) bila `values` adalah MATRIKS yang ditulis baris demi baris, mis. [2,2] untuk 4 angka",
            "items": {"type": "integer"},
        },
        "values": {
            "type": "array",
            "description": "DERET data (maks 30 angka, mis. arus kas per tahun atau data statistik) sebagai ganti `value`; "
            "hanya untuk masukan, dipakai lewat fungsi NPV/IRR/SUM/MEAN/... atau operasi per elemen",
            "items": {"type": "number"},
        },
        "units": {
            "type": "array",
            "description": "satuan alternatif: nilai_dasar = nilai * factor + offset",
            "items": {
                "type": "object",
                "properties": {
                    "symbol": {"type": "string"},
                    "factor": {"type": "number"},
                    "offset": {"type": "number"},
                },
                "required": ["symbol", "factor"],
            },
        },
    },
    "required": ["id", "symbol", "label"],
}

_EQUATION_SCHEMA = {
    "type": "object",
    "properties": {
        "id": {"type": "string", "description": "id persamaan, mis. e1 (dipakai token [[calc:e1]])"},
        "target": {"type": "string", "description": "id variabel hasil; satu persamaan per target"},
        "expr": {
            "type": "string",
            "description": "ekspresi aritmetika murni dengan id variabel, + - * / ^ ( ), fungsi sin cos tan sqrt abs exp log log10 log2 "
            "pow min max floor ceil round, konstanta pi e, fungsi HURUF BESAR NPV IRR PMT FV PV FACT NCR NPR SUM MEAN MEDIAN COUNT MIN MAX "
            "STD STDP VAR VARP AT DOT NORM CROSS; tanpa satuan dan tanpa '='; maks 400 karakter",
        },
        "latex": {
            "type": "string",
            "description": "LaTeX rumus; WAJIB menulis SETIAP variabel sebagai @{id} (bukan simbol langsung), termasuk variabel hasil, "
            "mis. \"@{ek} = \\\\frac{1}{2}\\\\,@{m}\\\\,@{v}^{2}\". Maks 300 karakter",
        },
    },
    "required": ["id", "target", "expr", "latex"],
}

_SCENARIO_SCHEMA = {
    "type": "object",
    "description": "skenario pembanding (opsional, maks 4): nilai masukan yang diganti terhadap nilai awal model",
    "properties": {
        "id": {"type": "string", "description": "id skenario, mis. s1"},
        "label": {"type": "string", "description": "nama pendek, mis. Tenor 15 tahun"},
        "changes": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "id": {"type": "string", "description": "id variabel MASUKAN skalar yang diubah"},
                    "value": {"type": "number", "description": "nilai baru dalam satuan dasar variabel"},
                },
                "required": ["id", "value"],
            },
        },
    },
    "required": ["id", "label", "changes"],
}

CALC_DECL = FunctionDeclaration(
    name=CALC_TOOL_NAME,
    description=(
        "Definisikan rumus interaktif untuk jawaban ini (variabel + persamaan berlapis). Panggil SATU KALI sebelum menulis jawaban "
        "akhir untuk soal hitungan berumus (boleh SATU panggilan lanjutan untuk menambah persamaan tanpa menghilangkan id lama). Balasan tool memuat token [[calc:id]] dan [[val:id|nilai]] yang HARUS disalin persis ke "
        "jawaban. Maks 24 variabel dan 16 persamaan."
    ),
    parameters={
        "type": "object",
        "properties": {
            "variables": {"type": "array", "items": _VARIABLE_SCHEMA},
            "equations": {"type": "array", "items": _EQUATION_SCHEMA},
            "scenarios": {"type": "array", "items": _SCENARIO_SCHEMA},
        },
        "required": ["variables", "equations"],
    },
)
CALC_TOOL = Tool(function_declarations=[CALC_DECL])


# ----------------------------------------------------------------------------------------------------------------------
# Evaluator float untuk nilai awal (padanan mathjs terbatas di frontend; hanya dipakai untuk teks cadangan token).
# ----------------------------------------------------------------------------------------------------------------------

def _round_half_away(value: float) -> float:
    return math.copysign(math.floor(abs(value) + 0.5), value)


_FUNCTIONS: dict[str, Callable[..., float]] = {
    **calc_functions.FUNCTIONS,
    "sin": math.sin, "cos": math.cos, "tan": math.tan, "asin": math.asin, "acos": math.acos, "atan": math.atan,
    "atan2": math.atan2, "sqrt": math.sqrt, "abs": abs, "exp": math.exp, "log": math.log, "log10": math.log10,
    "log2": math.log2, "pow": math.pow, "min": min, "max": max, "floor": math.floor, "ceil": math.ceil,
    "round": _round_half_away, "sign": lambda x: float((x > 0) - (x < 0)), "sinh": math.sinh, "cosh": math.cosh,
    "tanh": math.tanh,
}
_CONSTANTS = {"pi": math.pi, "e": math.e, "tau": math.tau}
_MAX_DEPTH = 40
_CALCULUS_KEY = "__calculus__"
SIMPSON_INTERVALS = 200  # genap; sama dengan frontend (engine.ts)
DERIV_STEP = 1e-3
_MAX_ABS_EXPONENT = 1000


class _EvalError(ValueError):
    pass


Value = Union[float, list]
# Fungsi huruf kecil yang dipetakan elemen-demi-elemen pada deret (sama dengan perilaku mathjs di frontend);
# pow/min/max/atan2 huruf kecil hanya untuk skalar (pakai ^, MIN, MAX untuk deret).
_ELEMENTWISE = {
    "sin", "cos", "tan", "asin", "acos", "atan", "sqrt", "abs", "exp", "log", "log10", "log2", "floor", "ceil", "round",
    "sign", "sinh", "cosh", "tanh",
}


def _zip(left: Value, right: Value, fn: Callable[[float, float], float]) -> Value:
    """Operasi biner elemen-demi-elemen: skalar disiarkan ke deret; dua deret harus sama panjang."""
    if isinstance(left, list) and isinstance(right, list):
        if len(left) != len(right):
            raise _EvalError("panjang deret berbeda")
        return [_zip(a, b, fn) for a, b in zip(left, right)]
    if isinstance(left, list):
        return [_zip(a, right, fn) for a in left]
    if isinstance(right, list):
        return [_zip(left, b, fn) for b in right]
    return fn(left, right)


def _map(value: Value, fn: Callable[[float], float]) -> Value:
    """Terapkan fungsi skalar ke setiap elemen deret/matriks (bersarang)."""
    return [_map(item, fn) for item in value] if isinstance(value, list) else fn(value)


def _power(base: float, exponent: float) -> float:
    if abs(exponent) > _MAX_ABS_EXPONENT:
        raise _EvalError("eksponen di luar batas")
    result = base ** exponent
    if isinstance(result, complex):
        raise _EvalError("hasil kompleks")
    return float(result)


def _eval_node(node: ast.AST, scope: dict[str, Value], depth: int = 0) -> Value:
    if depth > _MAX_DEPTH:
        raise _EvalError("terlalu dalam")
    if isinstance(node, ast.Expression):
        return _eval_node(node.body, scope, depth + 1)
    if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)) and not isinstance(node.value, bool):
        return float(node.value)
    if isinstance(node, ast.Name):
        if node.id in scope:
            return scope[node.id]
        if node.id in _CONSTANTS:
            return _CONSTANTS[node.id]
        raise _EvalError(f"nama tak dikenal: {node.id}")
    if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.UAdd, ast.USub)):
        value = _eval_node(node.operand, scope, depth + 1)
        if isinstance(node.op, ast.UAdd):
            return value
        return _map(value, lambda item: -item)
    if isinstance(node, ast.BinOp):
        left = _eval_node(node.left, scope, depth + 1)
        right = _eval_node(node.right, scope, depth + 1)
        if isinstance(node.op, ast.Add):
            return _zip(left, right, lambda a, b: a + b)
        if isinstance(node.op, ast.Sub):
            return _zip(left, right, lambda a, b: a - b)
        if isinstance(node.op, ast.Mult):
            return _zip(left, right, lambda a, b: a * b)
        if isinstance(node.op, ast.Div):
            return _zip(left, right, lambda a, b: a / b)
        if isinstance(node.op, ast.Mod):
            return _zip(left, right, lambda a, b: a % b)
        if isinstance(node.op, ast.Pow):
            return _zip(left, right, _power)
        raise _EvalError("operator tidak didukung")
    if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in ("DERIV", "INTEG") and not node.keywords:
        hook = scope.get(_CALCULUS_KEY)
        if not callable(hook):
            raise _EvalError("kalkulus numerik tidak tersedia di sini")
        return float(hook(node.func.id, node.args, scope, lambda child: _eval_node(child, scope, depth + 1)))
    if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in _FUNCTIONS and not node.keywords:
        name = node.func.id
        args = [_eval_node(arg, scope, depth + 1) for arg in node.args]
        function = _FUNCTIONS[name]
        if name.isupper():  # fungsi spreadsheet: menerima deret sendiri
            return float(function(*args))
        if any(isinstance(arg, list) for arg in args):
            if name in _ELEMENTWISE and len(args) == 1:
                return _map(args[0], lambda item: float(function(item)))
            raise _EvalError(f"{name} tidak menerima deret")
        return float(function(*args))
    raise _EvalError("konstruksi tidak didukung")


def evaluate_expression(expr: str, scope: dict[str, Value]) -> Optional[float]:
    """Nilai float ekspresi, atau None bila tidak bisa dihitung (domain, nama hilang, deret, di luar batas)."""
    try:
        tree = ast.parse(expr.strip().replace("^", "**"), mode="eval")
        value = _eval_node(tree, scope)
    except (_EvalError, SyntaxError, ValueError, ZeroDivisionError, OverflowError, TypeError):
        return None
    if isinstance(value, list):
        return None
    return value if math.isfinite(value) else None


def _calculus_hook(model: dict, scope: dict[str, Value]):
    """DERIV(fx, x) / INTEG(fx, x, a, b), padanan `calculusHook` di engine.ts: rantai fx dievaluasi ulang dengan x ditimpa; tanpa bersarang."""
    equations = {equation["target"]: equation for equation in model["equations"]}
    scalar_inputs = {var["id"] for var in model["variables"] if var["id"] not in equations and "values" not in var}

    def chain_value(fx_id: str, x_id: str, x: float) -> float:
        local = {key: value for key, value in scope.items() if key != _CALCULUS_KEY}  # tanpa hook: DERIV/INTEG bersarang gagal
        local[x_id] = x
        done: set[str] = set()

        def ensure(target: str) -> None:
            if target in done or target not in equations:
                return
            done.add(target)
            equation = equations[target]
            for name in _IDENTIFIER_RE.findall(equation["expr"]):
                ensure(name)
            value = evaluate_expression(equation["expr"], local)
            if value is None:
                raise _EvalError("fx tidak menghasilkan angka")
            local[target] = value

        ensure(fx_id)
        result = local.get(fx_id)
        if not isinstance(result, float) or not math.isfinite(result):
            raise _EvalError("fx tidak menghasilkan angka")
        return result

    def hook(kind: str, args: list, _scope: dict, evaluate: Callable[[ast.AST], Value]) -> float:
        if len(args) < 2 or not isinstance(args[0], ast.Name) or not isinstance(args[1], ast.Name):
            raise _EvalError(f"{kind}: argumen pertama dan kedua harus id variabel")
        fx_id, x_id = args[0].id, args[1].id
        if fx_id not in equations or x_id not in scalar_inputs:
            raise _EvalError(f"{kind}: fx harus variabel hasil dan x masukan skalar")
        x0 = scope.get(x_id)
        if not isinstance(x0, float):
            raise _EvalError(f"{kind}: x belum terisi")

        def f(x: float) -> float:
            return chain_value(fx_id, x_id, x)

        if kind == "DERIV":
            if len(args) != 2:
                raise _EvalError("DERIV(fx, x) butuh tepat 2 argumen")
            h = DERIV_STEP * max(1.0, abs(x0))

            def central(step: float) -> float:
                return (f(x0 + step) - f(x0 - step)) / (2 * step)

            return (4 * central(h / 2) - central(h)) / 3
        if len(args) != 4:
            raise _EvalError("INTEG(fx, x, a, b) butuh 4 argumen")
        a, b = evaluate(args[2]), evaluate(args[3])
        if isinstance(a, list) or isinstance(b, list):
            raise _EvalError("INTEG: batas harus angka")
        step = (b - a) / SIMPSON_INTERVALS
        total = f(a) + f(b)
        for k in range(1, SIMPSON_INTERVALS):
            total += (4 if k % 2 else 2) * f(a + k * step)
        return total * step / 3

    return hook


def _shape_matrix(flat: list[float], shape: Any) -> Value:
    """Deret bervariabel `shape` [baris, kolom] menjadi list baris (fungsi matriks menerima list baris)."""
    if not (isinstance(shape, list) and len(shape) == 2):
        return flat
    rows, cols = shape
    return [flat[row * cols:(row + 1) * cols] for row in range(rows)]


def initial_values(model: dict) -> dict[str, float]:
    """Nilai awal (satuan dasar) tiap variabel SKALAR yang bisa dihitung; urutan mengikuti ketergantungan."""
    scope: dict[str, Value] = {}
    for var in model["variables"]:
        if isinstance(var.get("values"), list):
            scope[var["id"]] = _shape_matrix([float(item) for item in var["values"]], var.get("shape"))
        elif isinstance(var.get("value"), (int, float)):
            scope[var["id"]] = float(var["value"])
    scope[_CALCULUS_KEY] = _calculus_hook(model, scope)
    pending = list(model["equations"])
    for _ in range(len(pending) + 1):
        progressed = False
        for equation in list(pending):
            result = evaluate_expression(equation["expr"], scope)
            if result is not None:
                scope[equation["target"]] = result
                pending.remove(equation)
                progressed = True
        if not progressed:
            break
    return {key: value for key, value in scope.items() if isinstance(value, float)}


# ----------------------------------------------------------------------------------------------------------------------
# Format angka (SAMA dengan `formatCalcNumber` di frontend/src/lib/calc/format.ts)
# ----------------------------------------------------------------------------------------------------------------------

def format_number(value: float) -> str:
    """>= 6 angka penting dan >= 2 desimal; bagian bulat tidak pernah dibulatkan; ilmiah di luar [1e-4, 1e15); koma desimal."""
    if not math.isfinite(value):
        return "—"
    if value == 0:
        return "0"
    magnitude = abs(value)
    if magnitude >= 1e15 or magnitude < 1e-4:
        mantissa, exponent = f"{value:.5e}".split("e")
        trimmed = f"{float(mantissa):g}".replace(".", ",")
        return f"{trimmed} × 10^{int(exponent)}"
    if magnitude >= 1:
        decimals = max(2, 6 - len(str(int(magnitude))))
    else:
        decimals = -math.floor(math.log10(magnitude)) - 1 + 6
    text = f"{abs(value):.{decimals}f}"
    integer, _, fraction = text.partition(".")
    fraction = fraction.rstrip("0")
    grouped = re.sub(r"\B(?=(\d{3})+(?!\d))", ".", integer)
    body = f"{grouped},{fraction}" if fraction else grouped
    return f"-{body}" if value < 0 and body.strip("0,.") else body


def format_with_unit(value: float, unit: Optional[str]) -> str:
    number = format_number(value)
    if not unit:
        return number
    return f"{unit} {number}" if unit in CURRENCY_PREFIX_UNITS else f"{number} {unit}"


def safe_fallback_text(text: str) -> str:
    """Teks cadangan token: tanpa ] [ | dan baris baru, maks 40 karakter."""
    return re.sub(r"[\[\]|\n\r]", "", text).strip()[:40]


# ----------------------------------------------------------------------------------------------------------------------
# Sesi per permintaan
# ----------------------------------------------------------------------------------------------------------------------

def scenario_value_texts(model: dict) -> dict[str, dict[str, str]]:
    """Teks nilai tiap variabel hasil per skenario (sudah diformat) agar model menyalinnya, bukan menghitung sendiri di prosa."""
    targets = [equation["target"] for equation in model["equations"]]
    unit_of = {var["id"]: var.get("unit") for var in model["variables"]}
    texts: dict[str, dict[str, str]] = {}
    for scenario in model.get("scenarios", []):
        changes = {change["id"]: change["value"] for change in scenario["changes"]}
        variables = [{**var, "value": changes.get(var["id"], var.get("value"))} for var in model["variables"]]
        values = initial_values({**model, "variables": variables})
        texts[scenario["id"]] = {
            target: safe_fallback_text(format_with_unit(values[target], unit_of.get(target))) for target in targets if target in values
        }
    return texts


class CalcSession:
    """Menampung model valid terakhir yang didefinisikan lewat tool dalam satu permintaan chat."""

    def __init__(self, compare_hint: bool = False) -> None:
        self.model: Optional[dict] = None
        self.calls = 0
        self.errors: list[str] = []
        self.compare_hint = compare_hint  # pertanyaan membandingkan pilihan -> model diharapkan memakai `scenarios`
        self.nudged = False
        self.extensions = 0
        self.latex_autofixed = False

    def dispatch(self, name: str, args: dict) -> tuple[dict, Optional[dict]]:
        if name != CALC_TOOL_NAME:
            return {"error": f"Tool tidak dikenal: {name}"}, None
        previous = self.model
        if previous is None:
            return self._define(args)
        # Perluasan: SATU panggilan lanjutan setelah model ditetapkan (mis. menambah persamaan total/selisih untuk tabel). Model baru wajib
        # memuat semua id persamaan dan variabel sebelumnya agar token yang sudah dibalas tetap berlaku; gagal = model lama dipertahankan.
        if self.extensions >= 1:
            return {"status": "ignored", "message": "Model rumus sudah ditetapkan; jangan panggil lagi."}, None
        self.extensions += 1
        self.model = None
        result, extra = self._define(args)
        if result.get("status") == "ok":
            kept_equations = {eq["id"] for eq in previous["equations"]}
            kept_variables = {var["id"] for var in previous["variables"]}
            model = self.model or {"equations": [], "variables": []}
            lost = (kept_equations - {eq["id"] for eq in model["equations"]}) | (kept_variables - {var["id"] for var in model["variables"]})
            if lost:
                self.model = previous
                return {
                    "status": "ignored",
                    "message": f"Perluasan ditolak karena menghilangkan id {sorted(lost)}; model sebelumnya tetap dipakai. Jangan panggil lagi.",
                }, None
            return result, extra
        self.model = previous
        result["message"] = "Perluasan gagal; model sebelumnya tetap dipakai dan token sebelumnya tetap berlaku. Jangan panggil tool ini lagi."
        return result, extra

    def _define(self, args: dict) -> tuple[dict, Optional[dict]]:
        self.calls += 1
        model, structural = calc_model.validate_model_all(args or {})
        if model is None:
            self.errors.extend(structural)
            if self.calls >= MAX_CALLS:
                return {
                    "status": "error",
                    "errors": structural,
                    "message": "Gagal lagi. JANGAN panggil tool ini lagi: tulis jawaban dengan angka biasa tanpa token [[calc:..]]/[[val:..]].",
                }, None
            return {
                "status": "error",
                "errors": structural,
                "message": "Perbaiki SEMUA galat di atas sekaligus lalu panggil define_calculation SEKALI lagi.",
            }, None
        autofix_irr(model)
        if autofix_latex(model):
            self.latex_autofixed = True
        quality_errors = [*model_errors(model), *declared_value_errors(args or {}, model)]
        if quality_errors:
            self.errors.extend(quality_errors)
            return {
                "status": "error",
                "errors": quality_errors,
                "message": (
                    "Perbaiki SEMUA galat di atas sekaligus lalu panggil define_calculation lagi."
                    if self.calls < MAX_CALLS
                    else "Gagal lagi. JANGAN panggil tool ini lagi: tulis jawaban dengan angka biasa tanpa token [[calc:..]]/[[val:..]]."
                ),
            }, None
        if self.compare_hint and not self.nudged and not self.extensions and "scenarios" not in model and self.calls < MAX_CALLS:
            # Satu dorongan: pengguna membandingkan pilihan, tetapi model membuat variabel kembar. Panggilan berikutnya diterima apa adanya.
            self.nudged = True
            return {
                "status": "error",
                "errors": [
                    "Pengguna membandingkan beberapa pilihan. Susun ulang jadi SATU model (variabel nilai awal = pilihan pertama, tanpa variabel "
                    "kembar per pilihan) dan isi `scenarios` untuk pilihan lainnya (changes: id masukan + value satuan dasar), lalu panggil "
                    "define_calculation lagi."
                ],
                "message": "Panggil define_calculation sekali lagi dengan `scenarios`.",
            }, None
        self.model = model
        values = initial_values(model)
        unit_of = {var["id"]: var.get("unit") for var in model["variables"]}
        return {
            "status": "ok",
            "equation_tokens": {eq["id"]: f"[[calc:{eq['id']}]]" for eq in model["equations"]},
            "value_tokens": {
                var_id: f"[[val:{var_id}|{safe_fallback_text(format_with_unit(value, unit_of.get(var_id)))}]]"
                for var_id, value in values.items()
            },
            **({"scenario_values": scenario_value_texts(model)} if model.get("scenarios") else {}),
            "message": (
                "Salin token PERSIS ke jawaban: setiap persamaan di sebuah token [[calc:id]] di barisnya sendiri; langkah berurutan boleh digabung "
                "dalam satu token grup [[calc:e1,e2,e3]] (satu kartu bertahap, tanpa baris substitusi manual), dan "
                "[[val:id|nilai]] untuk setiap angka hasil di kalimat. Token sudah memuat satuan; jangan menulis blok ```calc. "
                "ATURAN ANGKA: setiap angka hasil hitungan di jawaban (juga di sel tabel markdown, ringkasan, dan perbandingan) HARUS berupa token "
                "[[val:id|nilai]] dari daftar ini. Jangan mengetik angka yang tidak ada di daftar (total, selisih, rasio): bila kamu butuh "
                "angka seperti itu, panggil define_calculation SEKALI LAGI dulu dengan persamaan tambahannya, bukan menghitungnya sendiri di prosa."
            ),
        }, None


_LATEX_MARKER_RE = re.compile(r"@\{([a-z][a-z0-9_]{0,23})\}")
_IDENTIFIER_RE = re.compile(r"[A-Za-z_][A-Za-z0-9_]*")


_LATEX_CONSTANTS = {"pi": "\\pi", "e": "e", "tau": "\\tau"}


def _latex_from_expr(equation: dict, variable_ids: set[str]) -> str:
    """Latex bawaan dari expr: id variabel jadi @{id}, fungsi jadi \\operatorname{..}, `*` jadi \\cdot. Dipakai bila model lupa penanda."""
    expr = equation["expr"]
    pieces: list[str] = []
    position = 0
    for match in _IDENTIFIER_RE.finditer(expr):
        pieces.append(expr[position:match.start()].replace("*", " \\cdot "))
        name = match.group(0)
        after = expr[match.end():match.end() + 1]
        if name in variable_ids and after != "(":
            pieces.append("@{" + name + "}")
        elif after == "(":
            pieces.append("\\operatorname{" + name + "}")
        else:
            pieces.append(_LATEX_CONSTANTS.get(name, name))
        position = match.end()
    pieces.append(expr[position:].replace("*", " \\cdot "))
    latex = "@{" + equation["target"] + "} = " + "".join(pieces)
    if len(latex) > calc_model.MAX_LATEX_CHARS:
        deps = [name for name in dict.fromkeys(_IDENTIFIER_RE.findall(expr)) if name in variable_ids]
        latex = "@{" + equation["target"] + "} = f(" + ", ".join("@{" + name + "}" for name in deps) + ")"
    return latex


def autofix_latex(model: dict) -> int:
    """Perbaiki di tempat latex tanpa penanda @{id} (penyebab utama tool ditolak berulang); mengembalikan banyaknya persamaan yang diperbaiki."""
    variable_ids = {variable["id"] for variable in model["variables"]}
    fixed = 0
    for equation in model["equations"]:
        markers = set(_LATEX_MARKER_RE.findall(equation["latex"]))
        uses_variables = bool(variable_ids & set(_IDENTIFIER_RE.findall(equation["expr"])))
        if equation["target"] not in markers or (uses_variables and len(markers) < 2):
            equation["latex"] = _latex_from_expr(equation, variable_ids)
            fixed += 1
    return fixed


def latex_marker_errors(model: dict) -> list[str]:
    """Latex tanpa penanda @{id} membuat rumus tidak interaktif (tidak ada variabel yang bisa diklik)."""
    variable_ids = {variable["id"] for variable in model["variables"]}
    errors: list[str] = []
    for equation in model["equations"]:
        markers = set(_LATEX_MARKER_RE.findall(equation["latex"]))
        uses_variables = bool(variable_ids & set(_IDENTIFIER_RE.findall(equation["expr"])))
        if equation["target"] not in markers or (uses_variables and len(markers) < 2):
            errors.append(
                f"latex persamaan {equation['id']} harus memuat penanda @{{id}} untuk variabel hasil (@{{{equation['target']}}}) "
                "dan setiap variabel masukan yang dipakai expr, mis. \"@{hasil} = \\frac{@{a}}{@{b}}\" "
                "(tulis simbol hanya lewat @{id}, bukan langsung)."
            )
    return errors


def hardcoded_input_errors(model: dict) -> list[str]:
    """Variabel masukan yang tampil di latex tetapi tidak dipakai expr mana pun = angka tetap diketik di expr (uji live: -1000)."""
    used = {name for equation in model["equations"] for name in _IDENTIFIER_RE.findall(equation["expr"])}
    shown = {marker for equation in model["equations"] for marker in _LATEX_MARKER_RE.findall(equation["latex"])}
    targets = {equation["target"] for equation in model["equations"]}
    return [
        f"variabel '{variable['id']}' muncul di latex tetapi tidak dipakai di expr mana pun: jangan mengetik angkanya langsung "
        f"di expr, pakai id '{variable['id']}' agar nilainya bisa diubah pengguna."
        for variable in model["variables"]
        if (variable.get("value") is not None or variable.get("values"))
        and variable["id"] not in targets
        and variable["id"] in shown
        and variable["id"] not in used
    ]


DECLARED_VALUE_TOLERANCE = 0.02  # 2%: pembulatan wajar (272,73 vs 272,7273) lolos


def declared_value_errors(args: dict, model: dict) -> list[str]:
    """Variabel hasil yang dideklarasikan model dengan `value` (nilai awal yang diharapkan) tetapi hasil persamaannya JAUH berbeda.

    Penyebab nyata di produksi: model memakai id yang sama (`r`) untuk dua besaran (jangkauan R dan tingkat diskonto r); server membuang
    nilai awal variabel hasil, sehingga diskonto 0,1 diam-diam diganti 40,8163 dan seluruh PV salah. Selisih besar = salah satu persamaan
    atau id keliru, dan model diminta memperbaikinya."""
    declared: dict[str, float] = {}
    for item in args.get("variables") or []:
        if not isinstance(item, dict):
            continue
        variable_id = calc_model._clean_garbled_id(item.get("id"))
        value = item.get("value")
        if isinstance(variable_id, str) and isinstance(value, (int, float)) and not isinstance(value, bool):
            declared[variable_id] = float(value)
    targets = {equation["target"]: equation for equation in model["equations"]}
    computed = initial_values(model)
    errors: list[str] = []
    for target, expected in declared.items():
        if target not in targets or target not in computed:
            continue
        actual = computed[target]
        if abs(actual - expected) > DECLARED_VALUE_TOLERANCE * max(1.0, abs(expected), abs(actual)):
            equation = targets[target]
            errors.append(
                f"variabel hasil '{target}' dideklarasikan bernilai {format_number(expected)} tetapi persamaan {equation['id']} "
                f"menghitung {format_number(actual)}. Jangan memakai id yang sama untuk dua besaran berbeda (mis. jangkauan R dan "
                "tingkat diskonto r): beri id unik per besaran, hilangkan `value` pada variabel hasil, atau perbaiki expr."
            )
    return errors


def no_input_errors(model: dict) -> list[str]:
    """Model tanpa satu pun variabel masukan (semua angka soal diketik langsung di expr) menghasilkan kartu yang tidak bisa diubah."""
    targets = {equation["target"] for equation in model["equations"]}
    has_input = any(
        (variable.get("value") is not None or variable.get("values")) and variable["id"] not in targets
        for variable in model["variables"]
    )
    if has_input:
        return []
    # Perhitungan murni kecil (NCR(10,3), 7!) boleh tanpa masukan; data soal yang diketik langsung berupa lebih dari dua angka di satu expr.
    literals = re.compile(r"(?<![\w.])\d+(?:\.\d+)?")
    if not any(len(literals.findall(equation["expr"])) > 2 for equation in model["equations"]):
        return []
    return [
        "model tidak punya variabel masukan: setiap angka dari soal (arus kas, tarif, massa, dst.) harus dideklarasikan sebagai variabel "
        "dengan `value` (atau `values` untuk deret) lalu dipakai lewat id-nya di expr, bukan diketik langsung di expr, agar pengguna "
        "bisa mengubahnya."
    ]


def autofix_irr(model: dict) -> int:
    """IRR(...) bernilai desimal: tambahkan `*100` pada expr dan satuan "%" pada variabel hasil (model sering mengulang galat ini sampai
    kehabisan panggilan). Latex ikut diberi `\\times 100` bila perlu agar baris substitusi sesuai hasil. Mengembalikan jumlah perbaikan."""
    variables = {variable["id"]: variable for variable in model["variables"]}
    fixed = 0
    for equation in model["equations"]:
        expr = equation["expr"].strip()
        if not expr.startswith("IRR("):
            continue
        target = variables.get(equation["target"])
        needs_scale = "100" not in expr
        needs_unit = target is not None and target.get("unit") != "%"
        if not (needs_scale or needs_unit):
            continue
        if needs_scale:
            equation["expr"] = f"{expr}*100"
            if len(equation["latex"]) + 14 <= calc_model.MAX_LATEX_CHARS:
                equation["latex"] = f"{equation['latex']} \\times 100"
        if needs_unit:
            target["unit"] = "%"
        fixed += 1
    return fixed


def irr_errors(model: dict) -> list[str]:
    """IRR(...) bernilai desimal (0,25 = 25%). Tanpa *100 dan satuan %, kartu menampilkan 0,248883 yang terbaca sebagai angka biasa."""
    units = {variable["id"]: variable.get("unit") for variable in model["variables"]}
    return [
        f"persamaan {equation['id']}: IRR bernilai desimal (0,25 = 25%); tulis IRR(...)*100 dan beri variabel hasil '{equation['target']}' "
        'unit "%" agar tampil sebagai persen.'
        for equation in model["equations"]
        if equation["expr"].lstrip().startswith("IRR(")
        and ("100" not in equation["expr"] or units.get(equation["target"]) != "%")
    ]


def percent_errors(model: dict) -> list[str]:
    """Variabel berunit "%" menyimpan angka persen (10), jadi expr WAJIB membaginya 100.

    Uji live: NPV salah (-969 vs 232,9) karena expr memakai (1+r) dengan r = 10.
    """
    errors: list[str] = []
    for variable in model["variables"]:
        if variable.get("unit") != "%":
            continue
        var_id = re.escape(variable["id"])
        name = rf"(?<![A-Za-z0-9_]){var_id}(?![A-Za-z0-9_])"
        divided = re.compile(
            rf"{name}\s*/\s*\(?\s*100(?:\.0*)?\s*\)?(?![0-9.])|{name}\s*\*\s*0?\.01(?![0-9])|(?<![0-9.])0?\.01\s*\*\s*{name}"
        )
        for equation in model["equations"]:
            expr = equation["expr"]
            if re.search(name, expr) and not divided.search(expr):
                errors.append(
                    f"variabel '{variable['id']}' berunit % (angka persen, mis. 10 untuk 10%): di expr persamaan {equation['id']} "
                    f"tulis {variable['id']}/100, bukan {variable['id']} langsung (mis. (1+{variable['id']}/100)^n)."
                )
                break
    return errors


_CALCULUS_RE = re.compile(r"\b(DERIV|INTEG)\(\s*([a-z][a-z0-9_]*)\s*,\s*([a-z][a-z0-9_]*)")


def calculus_errors(model: dict) -> list[str]:
    """DERIV(fx, x) / INTEG(fx, x, a, b): fx = variabel HASIL, x = masukan skalar, dan rantai fx tidak boleh memakai DERIV/INTEG lagi."""
    equations = {equation["target"]: equation for equation in model["equations"]}
    inputs = {
        variable["id"] for variable in model["variables"] if variable["id"] not in equations and "values" not in variable
    }
    var_ids = {variable["id"] for variable in model["variables"]}

    def chain_uses_calculus(target: str, seen: set[str]) -> bool:
        equation = equations.get(target)
        if equation is None or target in seen:
            return False
        seen.add(target)
        if re.search(r"\b(?:DERIV|INTEG)\b", equation["expr"]):
            return True
        return any(chain_uses_calculus(name, seen) for name in _IDENTIFIER_RE.findall(equation["expr"]) if name in var_ids)

    errors: list[str] = []
    for equation in model["equations"]:
        matches = _CALCULUS_RE.findall(equation["expr"])
        for kind, fx, x in matches:
            if fx not in equations:
                errors.append(f"{kind}(fx, x) di persamaan {equation['id']}: '{fx}' harus id variabel HASIL (target persamaan lain).")
            elif chain_uses_calculus(fx, set()):
                errors.append(f"{kind} di persamaan {equation['id']}: rantai '{fx}' memakai DERIV/INTEG lagi (tidak boleh bersarang).")
            if x not in inputs:
                errors.append(f"{kind}(fx, x) di persamaan {equation['id']}: '{x}' harus id variabel MASUKAN skalar.")
        for kind in ("DERIV", "INTEG"):
            if re.search(rf"\b{kind}\b", equation["expr"]) and not any(match[0] == kind for match in matches):
                suffix = ", 0, 3" if kind == "INTEG" else ""
                errors.append(f"{kind} di persamaan {equation['id']}: argumen pertama dan kedua harus id variabel, mis. {kind}(fx, x{suffix}).")
    return errors


_SIGN_FUNCTIONS = ("PMT", "FV", "PV")
_SIGN_CALL_RE = re.compile(r"\b(PMT|FV|PV)\(")


def _last_argument(expr: str, open_index: int) -> str:
    """Argumen terakhir (tingkat teratas) dari pemanggilan yang tanda kurung bukanya ada di `open_index`."""
    depth = 0
    start = open_index + 1
    for position in range(open_index, len(expr)):
        char = expr[position]
        if char == "(":
            depth += 1
        elif char == ")":
            depth -= 1
            if depth == 0:
                return expr[start:position].strip()
        elif char == "," and depth == 1:
            start = position + 1
    return expr[start:].strip()


def sign_errors(model: dict) -> list[str]:
    """PMT/FV/PV bertanda SAMA dengan pv (bukan gaya Excel): menegasi argumen terakhir membuat hasil terbalik tanda."""
    errors: list[str] = []
    for equation in model["equations"]:
        expr = equation["expr"]
        for match in _SIGN_CALL_RE.finditer(expr):
            if _last_argument(expr, match.end() - 1).startswith("-"):
                errors.append(
                    f"persamaan {equation['id']}: {match.group(1)} bertanda SAMA dengan argumen terakhirnya (bukan gaya Excel); "
                    "jangan menegasinya (pv positif -> hasil positif). Hapus tanda minus di depan argumen terakhir."
                )
                break
    return errors


def model_errors(model: dict) -> list[str]:
    """SEMUA masalah kualitas model sekaligus, agar model memperbaikinya dalam satu panggilan ulang."""
    return [
        *latex_marker_errors(model),
        *percent_errors(model),
        *no_input_errors(model),
        *irr_errors(model),
        *hardcoded_input_errors(model),
        *calculus_errors(model),
        *sign_errors(model),
    ]


# Pembungkus tunggal (galat pertama atau None) untuk pemanggil/tes lama.
def percent_error(model: dict) -> Optional[str]:
    return next(iter(percent_errors(model)), None)


def fence_text(model: dict) -> str:
    """Blok ```calc yang ditempelkan server di akhir jawaban."""
    return "\n\n```calc\n" + json.dumps(model, ensure_ascii=False, separators=(",", ":")) + "\n```"


# ----------------------------------------------------------------------------------------------------------------------
# Pemulihan: model tidak memanggil tool tetapi memakai token
# ----------------------------------------------------------------------------------------------------------------------

_VAL_IDS_RE = re.compile(r"\[\[val:([A-Za-z0-9_]+)(?:\|[^\]\[\n|]{0,40})?\]\]")


def tokens_in(text: str) -> tuple[list[str], list[str]]:
    """(id persamaan, id variabel) yang dipakai token pada teks, urut kemunculan, unik."""
    calc_ids = list(dict.fromkeys(calc_model.calc_token_ids(text)))
    val_ids = list(dict.fromkeys(_VAL_IDS_RE.findall(text or "")))
    return calc_ids, val_ids


_VAL_WITH_FALLBACK_RE = re.compile(r"\[\[val:([A-Za-z0-9_]+)\|([^\]\[\n|]{1,40})\]\]")


def infer_aliases(model: dict, answer: str) -> dict[str, str]:
    """Token [[val:id|teks]] dengan id yang tidak ada di model (model menulis sinonim, mis. `pinjaman` untuk `p_pokok`): bila teks cadangannya
    sama persis dengan nilai terformat TEPAT SATU variabel, id itu dialiaskan ke variabel tersebut sehingga angkanya tetap hidup di klien."""
    variable_ids = {variable["id"] for variable in model["variables"]}
    unit_of = {variable["id"]: variable.get("unit") for variable in model["variables"]}
    by_text: dict[str, set[str]] = {}
    for variable_id, value in initial_values(model).items():
        for text in (safe_fallback_text(format_with_unit(value, unit_of.get(variable_id))), format_number(value)):
            by_text.setdefault(text, set()).add(variable_id)
    aliases: dict[str, str] = {}
    for token_id, fallback in _VAL_WITH_FALLBACK_RE.findall(answer or ""):
        if token_id in variable_ids or token_id in aliases:
            continue
        candidates = by_text.get(fallback.strip(), set())
        if len(candidates) == 1:
            aliases[token_id] = next(iter(candidates))
    return aliases


def with_aliases(model: dict, answer: str) -> dict:
    """Salinan model dengan `aliases` hasil `infer_aliases` (digabung dengan yang sudah ada); model asli tidak diubah."""
    found = infer_aliases(model, answer)
    if not found:
        return model
    merged = {**model.get("aliases", {}), **found}
    return {**model, "aliases": dict(list(merged.items())[: calc_model.MAX_ALIASES])}


def closing_text(model: dict, answer: str) -> str:
    """Teks yang ditempelkan server di akhir jawaban: blok ```calc, ditambah satu token grup untuk persamaan yang BELUM punya kartu di
    jawaban bila model lupa menyalin token atau menulis id yang salah (mis. [[calc:cicilan_bulanan]]), agar kartu tetap tampil."""
    calc_ids, _val_ids = tokens_in(answer)
    equation_ids = [equation["id"] for equation in model["equations"]]
    shown = set(calc_ids)
    missing = [equation_id for equation_id in equation_ids if equation_id not in shown]
    if missing:  # setiap persamaan wajib punya kartu: yang terlewat (atau id token salah) ditempelkan sebagai satu kartu bertahap
        return "\n\n[[calc:" + ",".join(missing) + "]]" + fence_text(model)
    return fence_text(model)


# AB-03-16: angka saja (tahun, nomor, versi) tidak cukup; butuh operator antar-angka atau kata kerja hitung di dekat angka.
_CALC_CONTEXT_RE = re.compile(
    r"\d[\d.,]*\s*(?:[-+*/x×÷^%=]|persen|kali|dibagi|ditambah|dikurangi)\s*\d"
    r"|(?:hitung\w*|berapa|total\w*|jumlah\w*|rata-rata|cicilan|bunga|diskon|pajak|laba|rugi|selisih|calculate|compute|how much|sum of|average|interest|discount|tax|profit|loss)[^.\n]{0,80}\d"
    r"|\d[^.\n]{0,80}(?:hitung\w*|berapa|total\w*|jumlah\w*|rata-rata|cicilan|bunga|diskon|pajak|laba|rugi|selisih|calculate|compute|how much|sum of|average|interest|discount|tax|profit|loss)",
    re.IGNORECASE,
)


def should_force(message: str, route: Any = None) -> bool:
    """Paksa panggilan define_calculation pertama hanya untuk soal berangka (bukan penjelasan rumus konseptual)."""
    if getattr(route, "needs_calculation", False):
        return True
    return bool(_CALC_CONTEXT_RE.search(message or ""))


def uncovered_tokens(text: str, model: dict) -> tuple[list[str], list[str]]:
    """(id persamaan, id variabel) yang dipakai token jawaban tetapi tidak ada di `model`."""
    calc_ids, val_ids = tokens_in(text)
    equation_ids = {eq["id"] for eq in model["equations"]}
    variable_ids = {var["id"] for var in model["variables"]}
    return [i for i in calc_ids if i not in equation_ids], [i for i in val_ids if i not in variable_ids]


_COMPARE_RE = re.compile(r"\bbandingkan\b|\bdibanding\w*|\bperbandingan\b|\bvs\.?(?=\s|$)|\bversus\b|\bskenario\b", re.IGNORECASE)


def wants_comparison(message: str) -> bool:
    """Pesan membandingkan pilihan (tenor 10 vs 20 tahun, dst.)."""
    return bool(_COMPARE_RE.search(message or ""))


def needs_repair(text: str, session: CalcSession) -> bool:
    """Ada token tetapi model tidak ada/tidak valid, atau model valid dari tool tidak menutup semua token jawaban."""
    calc_ids, val_ids = tokens_in(text)
    if not calc_ids and not val_ids:
        return False
    if session.model is not None:
        return any(uncovered_tokens(text, session.model))
    return calc_model.analyze(text).get("status") != "valid"


REPAIR_ATTEMPTS = 2  # percobaan kedua membawa daftar galat percobaan pertama


def build_repair_prompt(
    user_message: str,
    answer: str,
    *,
    base_model: Optional[dict] = None,
    previous_errors: Optional[list[str]] = None,
) -> str:
    calc_ids, val_ids = tokens_in(answer)
    parts = [
        "Susun model rumus interaktif untuk jawaban berikut. Keluarkan HANYA satu objek JSON "
        '{"variables":[...],"equations":[...]} (opsional "scenarios") tanpa teks lain.\n'
        "Aturan: id huruf kecil/angka/underscore (maks 24); variabel: id, symbol (LaTeX), label, value (angka awal, hilangkan bila hasil), "
        "unit (opsional), units (opsional: symbol, factor, offset), atau `values` (deret maks 30 angka; + `shape` [baris,kolom] untuk matriks) "
        "sebagai ganti value. Persamaan: id, target (id variabel hasil, satu per target), expr (aritmetika murni: + - * / ^ ( ), "
        "sin cos tan asin acos atan sqrt abs exp log log10 log2 pow min max floor ceil round, pi e, serta fungsi HURUF BESAR "
        + " ".join(sorted(calc_functions.FUNCTION_NAMES))
        + "; tanpa satuan dan '='; maks 400 karakter), latex (SETIAP variabel ditulis @{id}; maks 300 karakter). Maks 24 variabel, "
        "16 persamaan. Persen disimpan sebagai angka persen (unit \"%\") dan dibagi 100 di expr. Jangan menulis angka tetap di expr "
        "bila angka itu ada sebagai variabel.\n",
        f"WAJIB: id persamaan HARUS memuat {calc_ids or '(tidak ada)'}; id variabel HARUS memuat {val_ids or '(tidak ada)'} "
        "(id persamaan dan variabel lain boleh ditambah bila perlu). Nilai awal harus cocok dengan angka di jawaban.\n",
    ]
    if base_model is not None:
        parts.append(
            "Model yang sudah ada belum menutup semua id di atas. Pertahankan isinya dan LENGKAPI:\n"
            + json.dumps(base_model, ensure_ascii=False, separators=(",", ":"))[:6000]
            + "\n"
        )
    if previous_errors:
        parts.append("Percobaan sebelumnya ditolak. Perbaiki SEMUA galat ini:\n- " + "\n- ".join(previous_errors[:8]) + "\n")
    parts.append(f"\nPertanyaan pengguna:\n{user_message[:1500]}\n\nJawaban:\n{answer[:9000]}")
    return "".join(parts)


def check_repair_output(raw: str, answer: str) -> tuple[Optional[dict], list[str]]:
    """(model valid yang menutup SEMUA token jawaban, []) atau (None, daftar galat untuk percobaan berikutnya)."""
    match = re.search(r"\{.*\}", raw or "", re.DOTALL)
    if not match:
        return None, ["keluaran bukan objek JSON"]
    try:
        data = json.loads(match.group(0))
    except (ValueError, TypeError):
        return None, ["JSON tidak valid"]
    model, errors = calc_model.validate_model_all(data)
    if model is None:
        return None, errors
    quality = model_errors(model)
    if quality:
        return None, quality
    missing_equations, missing_variables = uncovered_tokens(answer, model)
    coverage = []
    if missing_equations:
        coverage.append(f"id persamaan belum ada: {missing_equations}")
    if missing_variables:
        coverage.append(f"id variabel belum ada: {missing_variables}")
    return (None, coverage) if coverage else (model, [])


def parse_repair_output(raw: str, answer: str) -> Optional[dict]:
    """Model valid yang menutup SEMUA token jawaban, atau None."""
    return check_repair_output(raw, answer)[0]


def repair_model(
    user_message: str,
    answer: str,
    *,
    base_model: Optional[dict] = None,
    generate_fn: Optional[Callable[..., str]] = None,
) -> Optional[dict]:
    """Panggil LLM kecil (sinkron; jalankan lewat thread). Model tervalidasi atau None; tidak pernah melempar.

    Dua percobaan: yang kedua membawa galat validasi percobaan pertama. `base_model` = model dari tool yang belum menutup semua token.
    """
    try:
        if generate_fn is None:
            from gemini_client import generate as generate_fn  # impor malas agar modul tetap murni saat diuji
        from request_context import provider_call_purpose

        errors: list[str] = []
        for _ in range(REPAIR_ATTEMPTS):
            with provider_call_purpose("calc_repair"):
                raw = generate_fn(
                    contents=[{"role": "user", "text": build_repair_prompt(user_message, answer, base_model=base_model, previous_errors=errors)}],
                    model=REPAIR_MODEL,
                    temperature=0.1,
                    max_output_tokens=4000,
                    fallback_models=[],
                    raise_on_failure=True,
                )
            model, errors = check_repair_output(raw, answer)
            if model is not None:
                return model
        return None
    except Exception as exc:  # noqa: BLE001 - best-effort, tidak boleh mengganggu chat
        logger.warning(f"CALC-REPAIR WARNING: {type(exc).__name__}")
        return None
