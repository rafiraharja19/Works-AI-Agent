"""Fungsi rumus interaktif bergaya spreadsheet (Calc v2, Gerbang 2a-2b): HURUF BESAR agar tidak bentrok dengan id variabel (huruf kecil).

Perilaku IDENTIK dengan `frontend/src/lib/calc/functions.ts`; tabel golden di `test_calc_functions.py` dan `scripts/test-calc.ts` mengunci
keduanya. Argumen: float atau deret (list float). Semua fungsi murni; `ValueError` untuk galat domain (dipetakan ke "error" di UI / None di sini).
Penjumlahan selalu berurutan dari kiri agar hasil sama dengan frontend sampai ke digit terakhir yang wajar.
"""

from __future__ import annotations

import math
from typing import Callable, Union

MAX_FACTORIAL = 170  # 171! melampaui float64
MAX_SERIES = 30

Arg = Union[float, list]


def _scalar(value: Arg, name: str) -> float:
    if isinstance(value, list):
        raise ValueError(f"{name} harus angka tunggal, bukan deret")
    return value


def _plain(value: Arg) -> list:
    """Ratakan deret/matriks bersarang menjadi daftar angka (urutan baris demi baris)."""
    flat: list = []
    for item in value:
        flat.extend(_plain(item) if isinstance(item, list) else [item])
    return flat


def _series(value: Arg, name: str) -> list:
    """Deret untuk fungsi agregat; matriks boleh (diratakan), seperti `series()` di frontend."""
    if not isinstance(value, list) or not value:
        raise ValueError(f"{name} harus deret")
    return _plain(value)


def _vector(value: Arg, name: str) -> list:
    """Vektor datar (AT/DOT/NORM/CROSS); matriks ditolak."""
    if not isinstance(value, list) or not value or any(isinstance(item, list) for item in value):
        raise ValueError(f"{name} harus deret datar")
    return value


def _integer(value: Arg, name: str) -> int:
    number = _scalar(value, name)
    if not math.isfinite(number) or number != int(number):
        raise ValueError(f"{name} harus bilangan bulat")
    return int(number)


def _flatten(args: tuple) -> list[float]:
    flat: list[float] = []
    for arg in args:
        flat.extend(_plain(arg) if isinstance(arg, list) else [arg])
    return flat


def _total(values: list[float]) -> float:
    total = 0.0
    for value in values:
        total += value
    return total


def fact(n: Arg) -> float:
    count = _integer(n, "n")
    if not 0 <= count <= MAX_FACTORIAL:
        raise ValueError("n di luar 0..170")
    return float(math.factorial(count))


def ncr(n: Arg, k: Arg) -> float:
    total, choose = _integer(n, "n"), _integer(k, "k")
    if not 0 <= choose <= total <= MAX_FACTORIAL:
        raise ValueError("butuh 0 <= k <= n <= 170")
    return float(math.comb(total, choose))


def npr(n: Arg, k: Arg) -> float:
    total, choose = _integer(n, "n"), _integer(k, "k")
    if not 0 <= choose <= total <= MAX_FACTORIAL:
        raise ValueError("butuh 0 <= k <= n <= 170")
    return float(math.perm(total, choose))


def _rate(rate: Arg) -> float:
    value = _scalar(rate, "rate")
    if not math.isfinite(value) or value <= -1:
        raise ValueError("rate harus > -1")
    return value


def _npv_at(rate: float, flows: list[float]) -> float:
    return _total([flow / (1 + rate) ** period for period, flow in enumerate(flows)])


def npv(rate: Arg, *cashflows: Arg) -> float:
    """Sum c_t/(1+rate)^t dengan t mulai 0 (c0 = arus kas sekarang, tanpa diskon); argumen skalar dan deret boleh dicampur."""
    base = _rate(rate)
    flows = _flatten(cashflows)
    if not flows:
        raise ValueError("NPV butuh minimal satu arus kas")
    return _npv_at(base, flows)


IRR_GRID_STEPS = 1100  # r = (i - 99) / 100 -> -0,99 .. 10,00
IRR_BISECTIONS = 200


def irr(*cashflows: Arg) -> float:
    """Laju yang membuat NPV = 0: pergantian tanda PERTAMA pada grid lalu bisection (hasil desimal, 0,15 = 15%)."""
    flows = _flatten(cashflows)
    if len(flows) < 2 or not (any(f > 0 for f in flows) and any(f < 0 for f in flows)):
        raise ValueError("IRR butuh arus kas bertanda positif dan negatif")
    previous_rate = (0 - 99) / 100
    previous = _npv_at(previous_rate, flows)
    if previous == 0:
        return previous_rate
    for step in range(1, IRR_GRID_STEPS):
        rate = (step - 99) / 100
        value = _npv_at(rate, flows)
        if value == 0:
            return rate
        if previous * value < 0:
            low, high, f_low = previous_rate, rate, previous
            for _ in range(IRR_BISECTIONS):
                mid = (low + high) / 2
                f_mid = _npv_at(mid, flows)
                if f_mid == 0:
                    return mid
                if f_low * f_mid < 0:
                    high = mid
                else:
                    low, f_low = mid, f_mid
            return (low + high) / 2
        previous_rate, previous = rate, value
    raise ValueError("IRR tidak ditemukan pada rentang -99% .. 1000%")


def pmt(rate: Arg, n: Arg, pv: Arg) -> float:
    """Cicilan per periode (akhir periode), positif untuk pv positif; rate = 0 -> pv/n."""
    base = _rate(rate)
    periods, principal = _scalar(n, "n"), _scalar(pv, "pv")
    if not math.isfinite(periods) or periods <= 0:
        raise ValueError("n harus > 0")
    if base == 0:
        return principal / periods
    return principal * base / (1 - (1 + base) ** -periods)


def fv(rate: Arg, n: Arg, pv: Arg) -> float:
    return _scalar(pv, "pv") * (1 + _rate(rate)) ** _scalar(n, "n")


def pv_(rate: Arg, n: Arg, fv_: Arg) -> float:
    return _scalar(fv_, "fv") / (1 + _rate(rate)) ** _scalar(n, "n")


def sum_(values: Arg) -> float:
    return _total(_series(values, "SUM"))


def mean(values: Arg) -> float:
    series = _series(values, "MEAN")
    return _total(series) / len(series)


def median(values: Arg) -> float:
    series = sorted(_series(values, "MEDIAN"))
    middle = len(series) // 2
    return series[middle] if len(series) % 2 else (series[middle - 1] + series[middle]) / 2


def count(values: Arg) -> float:
    return float(len(_series(values, "COUNT")))


def min_(values: Arg) -> float:
    return min(_series(values, "MIN"))


def max_(values: Arg) -> float:
    return max(_series(values, "MAX"))


def _squares(series: list[float]) -> float:
    center = _total(series) / len(series)
    return _total([(value - center) ** 2 for value in series])


def varp(values: Arg) -> float:
    series = _series(values, "VARP")
    return _squares(series) / len(series)


def var(values: Arg) -> float:
    series = _series(values, "VAR")
    if len(series) < 2:
        raise ValueError("VAR butuh minimal 2 data")
    return _squares(series) / (len(series) - 1)


def stdp(values: Arg) -> float:
    return math.sqrt(varp(values))


def std(values: Arg) -> float:
    return math.sqrt(var(values))


def at(values: Arg, i: Arg) -> float:
    series = _vector(values, "AT")
    index = _integer(i, "i")
    if not 1 <= index <= len(series):
        raise ValueError("indeks di luar deret")
    return series[index - 1]


def dot(a: Arg, b: Arg) -> float:
    first, second = _vector(a, "DOT"), _vector(b, "DOT")
    if len(first) != len(second):
        raise ValueError("panjang deret harus sama")
    return _total([x * y for x, y in zip(first, second)])


def norm(a: Arg) -> float:
    return math.sqrt(_total([x * x for x in _vector(a, "NORM")]))


def cross(a: Arg, b: Arg, i: Arg) -> float:
    first, second = _vector(a, "CROSS"), _vector(b, "CROSS")
    if len(first) != 3 or len(second) != 3:
        raise ValueError("CROSS butuh vektor 3 komponen")
    index = _integer(i, "i")
    if not 1 <= index <= 3:
        raise ValueError("komponen harus 1..3")
    j, k = index % 3, (index + 1) % 3
    return first[j] * second[k] - first[k] * second[j]


# ---- Matriks kecil (sisi <= 4), Calc v2 2c; padanan `functions.ts`. Matriks = list baris (list angka). ----
SINGULAR_TOLERANCE = 1e-12


def _matrix(value: Arg, name: str) -> list:
    if (
        not isinstance(value, list)
        or not value
        or not all(isinstance(row, list) and len(row) == len(value[0]) and row for row in value)
    ):
        raise ValueError(f"{name} harus matriks")
    return value


def _square(value: Arg, name: str) -> list:
    matrix = _matrix(value, name)
    if len(matrix) != len(matrix[0]):
        raise ValueError(f"{name} harus matriks persegi")
    return matrix


def _cell(matrix: list, i: Arg, j: Arg, name: str) -> float:
    row, col = _integer(i, "i"), _integer(j, "j")
    if not (1 <= row <= len(matrix) and 1 <= col <= len(matrix[0])):
        raise ValueError(f"{name}: indeks di luar matriks")
    return matrix[row - 1][col - 1]


def _gauss_jordan(a: list, b: list) -> tuple[float, list]:
    """Eliminasi Gauss pivot parsial pada [A | B]: (determinan A, B hasil reduksi) atau (0, []) bila singular."""
    n = len(a)
    work = [list(row) + list(b[i]) for i, row in enumerate(a)]
    scale = max(max(abs(v) for row in a for v in row), 1e-300)
    det = 1.0
    for col in range(n):
        pivot = col
        for row in range(col + 1, n):
            if abs(work[row][col]) > abs(work[pivot][col]):
                pivot = row
        if abs(work[pivot][col]) <= SINGULAR_TOLERANCE * scale:
            return 0.0, []
        if pivot != col:
            work[pivot], work[col] = work[col], work[pivot]
            det = -det
        det *= work[col][col]
        lead = work[col][col]
        work[col] = [v / lead for v in work[col]]
        for row in range(n):
            if row == col:
                continue
            factor = work[row][col]
            if factor != 0:
                work[row] = [v - factor * work[col][k] for k, v in enumerate(work[row])]
    return det, [row[n:] for row in work]


def _identity(n: int) -> list:
    return [[1.0 if i == j else 0.0 for j in range(n)] for i in range(n)]


def det(value: Arg) -> float:
    matrix = _square(value, "DET")
    return _gauss_jordan(matrix, _identity(len(matrix)))[0]


def trace(value: Arg) -> float:
    matrix = _square(value, "TRACE")
    return _total([row[i] for i, row in enumerate(matrix)])


def mat(value: Arg, i: Arg, j: Arg) -> float:
    return _cell(_matrix(value, "MAT"), i, j, "MAT")


def inv(value: Arg, i: Arg, j: Arg) -> float:
    matrix = _square(value, "INV")
    solved = _gauss_jordan(matrix, _identity(len(matrix)))[1]
    if not solved:
        raise ValueError("matriks singular")
    return _cell(solved, i, j, "INV")


def matmul(a: Arg, b: Arg, i: Arg, j: Arg) -> float:
    left, right = _matrix(a, "MATMUL"), _matrix(b, "MATMUL")
    if len(left[0]) != len(right):
        raise ValueError("kolom A harus sama dengan baris B")
    row, col = _integer(i, "i"), _integer(j, "j")
    if not (1 <= row <= len(left) and 1 <= col <= len(right[0])):
        raise ValueError("MATMUL: indeks di luar hasil")
    return _total([value * right[k][col - 1] for k, value in enumerate(left[row - 1])])


def solve(a: Arg, b: Arg, i: Arg) -> float:
    matrix = _square(a, "SOLVE")
    if isinstance(b, list) and b and isinstance(b[0], list):
        rhs = [row[0] for row in b]
    else:
        rhs = _vector(b, "SOLVE")
    if len(rhs) != len(matrix):
        raise ValueError("panjang b harus sama dengan ukuran A")
    solved = _gauss_jordan(matrix, [[value] for value in rhs])[1]
    if not solved:
        raise ValueError("matriks singular")
    index = _integer(i, "i")
    if not 1 <= index <= len(matrix):
        raise ValueError("indeks di luar solusi")
    return solved[index - 1][0]


FUNCTIONS: dict[str, Callable[..., float]] = {
    "FACT": fact,
    "NCR": ncr,
    "NPR": npr,
    "NPV": npv,
    "IRR": irr,
    "PMT": pmt,
    "FV": fv,
    "PV": pv_,
    "SUM": sum_,
    "MEAN": mean,
    "MEDIAN": median,
    "COUNT": count,
    "MIN": min_,
    "MAX": max_,
    "STD": std,
    "STDP": stdp,
    "VAR": var,
    "VARP": varp,
    "AT": at,
    "DOT": dot,
    "NORM": norm,
    "CROSS": cross,
    "DET": det,
    "TRACE": trace,
    "MAT": mat,
    "INV": inv,
    "MATMUL": matmul,
    "SOLVE": solve,
}
# Kalkulus numerik (DERIV/INTEG) memerlukan akses ke rantai persamaan model, jadi dihitung di `calc_tool` (hook `__calculus__`);
# di sini hanya namanya yang diterima validator.
CALCULUS_FUNCTIONS = frozenset({"DERIV", "INTEG"})
FRONTEND_ONLY_FUNCTIONS = CALCULUS_FUNCTIONS  # nama lama dipertahankan untuk pemanggil/tes yang ada
FUNCTION_NAMES = frozenset(FUNCTIONS) | CALCULUS_FUNCTIONS
