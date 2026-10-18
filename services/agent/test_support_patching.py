"""Helper test: patch sebuah nama di SEMUA modul aplikasi yang memilikinya (bukan hanya `main`).

Latar (Phase 266): `main.py` dipecah menjadi `routers/*` dan `chat_pipeline/*`. Kode yang dipindah memakai nama hasil impor di modulnya
sendiri, jadi `mock.patch.object(main, "nama", ...)` tidak lagi memengaruhinya. `patch_main("nama", ...)` menerapkan SATU objek pengganti
(sehingga hitungan panggilan konsisten) ke `main` dan setiap modul `routers.*` / `chat_pipeline.*` yang sudah dimuat dan memiliki atribut
itu. Dipakai sebagai pengganti `mock.patch.object(main, "nama", ...)`; mendukung `start()/stop()`, `with`, dan `ExitStack.enter_context`.
"""

import sys
from contextlib import ExitStack
from typing import Any
from unittest import mock

_PREFIXES = ("routers.", "chat_pipeline.")


def _application_modules() -> list[Any]:
    modules = [sys.modules["main"]] if "main" in sys.modules else []
    modules += [module for name, module in sorted(sys.modules.items()) if name.startswith(_PREFIXES) and module is not None]
    return modules


class _MultiPatch:
    def __init__(self, name: str, args: tuple[Any, ...], kwargs: dict[str, Any]) -> None:
        self._name = name
        self._replacement = args[0] if args else mock.MagicMock(**kwargs)
        self._extra = kwargs if args else {}
        self._stack: ExitStack | None = None

    def start(self) -> Any:
        stack = ExitStack()
        patched = 0
        for module in _application_modules():
            if hasattr(module, self._name):
                stack.enter_context(mock.patch.object(module, self._name, self._replacement))
                patched += 1
        if not patched:
            stack.close()
            raise AttributeError(f"Tidak ada modul aplikasi yang memiliki atribut {self._name!r}; patch akan hampa.")
        self._stack = stack
        return self._replacement

    def stop(self) -> None:
        if self._stack is not None:
            self._stack.close()
            self._stack = None

    def __enter__(self) -> Any:
        return self.start()

    def __exit__(self, *exc_info: Any) -> None:
        self.stop()


def patch_main(name: str, *args: Any, **kwargs: Any) -> _MultiPatch:
    """Pengganti `mock.patch.object(main, name, [pengganti], **kwargs)` yang berlaku di seluruh modul aplikasi."""
    return _MultiPatch(name, args, kwargs)
