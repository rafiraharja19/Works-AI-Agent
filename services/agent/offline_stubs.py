"""Penutup jaringan untuk tes offline (R: Fase 31.10a). Tes yang menyentuh jalur produksi dengan pemanggil jaringan bawaan
memasang stub ini di ``setUp``; ``run_offline_tests.py`` menggagalkan suite bila ada upaya keluar yang lolos."""
from __future__ import annotations

import unittest
from unittest import mock

import httpx


def block(case: unittest.TestCase, *seams: str) -> None:
    """Pasang stub offline untuk ``osv`` (cek advisori), ``embed`` (embedding Gemini), ``revoke`` (pencabutan token Google), ``generate`` (panggilan model pasca-stream)."""
    patches: list[mock._patch] = []  # type: ignore[name-defined]
    for seam in seams:
        if seam == "osv":
            import osv_check

            patches.append(mock.patch.object(osv_check, "default_transport", side_effect=OSError("offline test")))
        elif seam == "embed":
            import gemini_client

            patches.append(mock.patch.object(gemini_client, "embed_texts", side_effect=RuntimeError("offline test")))
        elif seam == "generate":  # perbaikan kapabilitas pasca-stream memanggil model; galat -> hasil kosong
            import gemini_client

            for name in ("generate", "generate_forced_tool_calls"):
                patches.append(mock.patch.object(gemini_client, name, side_effect=RuntimeError("offline test")))
        elif seam == "revoke":
            import google_oauth

            offline = httpx.MockTransport(lambda request: httpx.Response(200))

            class _OfflineHttpx:  # httpx milik google_oauth saja; httpx global (TestClient) tak disentuh
                def __getattr__(self, name):
                    return getattr(httpx, name)

                @staticmethod
                def Client(*args, **kwargs):  # noqa: N802
                    return httpx.Client(*args, **{**kwargs, "transport": kwargs.get("transport") or offline})

            patches.append(mock.patch.object(google_oauth, "httpx", _OfflineHttpx()))
        else:
            raise ValueError(seam)
    for patch in patches:
        patch.start()
        case.addCleanup(patch.stop)
