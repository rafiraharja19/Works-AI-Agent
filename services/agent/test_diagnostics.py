"""Fase 32.4: pemeriksaan Health checks (ok, warn, fail, batas waktu) dan isolasi antarpemeriksaan. Tanpa jaringan: fungsi pemeriksaan dipalsukan lewat data nyata di SQLite."""

import asyncio
import json
import threading
import unittest
from types import SimpleNamespace
from unittest import mock

import diagnostics


class RunnerTests(unittest.TestCase):
    def test_timeout_does_not_hold_others(self) -> None:
        release = threading.Event()

        def stuck(_s):
            release.wait(5)
            return diagnostics.OK, "late", {}

        checks = [("slow", stuck, 0.1), ("fast", lambda _s: (diagnostics.OK, "fine", {"n": 1}), 1.0), ("boom", lambda _s: 1 / 0, 1.0)]
        try:
            out = asyncio.run(diagnostics.run_all(None, checks))
        finally:
            release.set()
        by = {r["id"]: r for r in out}
        self.assertEqual((by["slow"]["status"], by["slow"]["code"]), ("warn", "timeout"))
        self.assertEqual((by["fast"]["status"], by["fast"]["code"], by["fast"]["data"]), ("ok", "fine", {"n": 1}))
        self.assertEqual((by["boom"]["status"], by["boom"]["code"], by["boom"]["data"]), ("warn", "error", {}))

    def test_all_checks_have_own_timeout_and_unique_id(self) -> None:
        ids = [c[0] for c in diagnostics.CHECKS]
        self.assertEqual(len(ids), len(set(ids)))
        self.assertTrue(all(c[2] > 0 for c in diagnostics.CHECKS))


class CheckTests(unittest.TestCase):
    def test_docker(self) -> None:
        with mock.patch("shutil.which", return_value=None):
            self.assertEqual(diagnostics.docker(None)[:2], ("warn", "not_installed"))
        with mock.patch("shutil.which", return_value="docker"), mock.patch("executor.docker_available", return_value=False):
            self.assertEqual(diagnostics.docker(None)[:2], ("warn", "not_running"))
        with mock.patch("shutil.which", return_value="docker"), mock.patch("executor.docker_available", return_value=True):
            self.assertEqual(diagnostics.docker(None)[:2], ("ok", "available"))

    def test_disk_space(self) -> None:
        for free, want in ((10 * 1024**3, "ok"), (1024**3, "warn"), (1024**2, "fail")):
            with mock.patch("shutil.disk_usage", return_value=SimpleNamespace(free=free)):
                self.assertEqual(diagnostics.disk_space(None)[0], want)

    def test_backup_age(self) -> None:
        from datetime import datetime, timedelta, timezone

        def at(days):
            return (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()

        with mock.patch("routers.backups.list_backups", return_value=[]):
            self.assertEqual(diagnostics.backup_age(None)[:2], ("warn", "none"))
        with mock.patch("routers.backups.list_backups", return_value=[{"created_at": at(1)}]):
            self.assertEqual(diagnostics.backup_age(None)[:2], ("ok", "recent"))
        with mock.patch("routers.backups.list_backups", return_value=[{"created_at": at(30)}, {"created_at": at(20)}]):
            self.assertEqual(diagnostics.backup_age(None)[:2], ("warn", "stale"))

    def test_db_quick_check(self) -> None:
        self.assertEqual(diagnostics.db_quick_check(None)[:2], ("ok", "ok"))

    def test_mcp_pins(self) -> None:
        with mock.patch("store.mcp.list_servers", return_value=[{"id": "a", "reapproval": 0}]):
            self.assertEqual(diagnostics.mcp_pins(None)[:2], ("ok", "all_ok"))
        with mock.patch("store.mcp.list_servers", return_value=[{"id": "a", "reapproval": 1}]):
            self.assertEqual(diagnostics.mcp_pins(None)[:2], ("fail", "reapproval_needed"))

    def test_role_routes(self) -> None:
        provs = [{"id": "p1", "enabled": True}, {"id": "p2", "enabled": False}]
        models = [{"model_id": "m1", "provider_id": "p1"}, {"model_id": "m2", "provider_id": "p2"}]
        for roles, want in (({"a": ["m1"]}, "ok"), ({"a": ["m1", "m2"]}, "warn"), ({"a": ["m2"]}, "fail")):
            with mock.patch("provider_admin.list_providers", return_value=provs), mock.patch("provider_admin.list_models", return_value=models), mock.patch("provider_admin.list_roles", return_value=roles):
                self.assertEqual(diagnostics.role_routes(None)[0], want)

    def test_provider_keys_probe_and_no_secret(self) -> None:
        row = {"id": "p1", "kind": "anthropic", "enabled": True, "has_key": True, "base_url": None, "api_key_ref": "k"}
        for probed, want in (({"ok": True, "status": "ok", "key": "sk-SECRET"}, "ok"), ({"ok": False, "status": "key_rejected", "detail": "sk-SECRET"}, "fail"), ({"ok": False, "status": "http_error"}, "warn")):
            with mock.patch("provider_admin.list_providers", return_value=[row]), mock.patch("provider_admin.probe", return_value=probed):
                status, code, data = diagnostics.provider_keys(None)
            self.assertEqual(status, want)
            self.assertNotIn("SECRET", json.dumps(data))
        with mock.patch("provider_admin.list_providers", return_value=[{**row, "has_key": False}]):
            self.assertEqual(diagnostics.provider_keys(None)[:2], ("fail", "key_problem"))

    def test_tailscale(self) -> None:
        state = SimpleNamespace(remote_listener=SimpleNamespace(port=4242))
        with mock.patch("store.remote.get_settings", return_value={"remote_enabled": False}):
            self.assertEqual(diagnostics.tailscale_serve(state)[:2], ("ok", "remote_off"))
        on = {"remote_enabled": True}
        done = lambda out, rc=0: SimpleNamespace(stdout=out, returncode=rc)  # noqa: E731
        with mock.patch("store.remote.get_settings", return_value=on):
            with mock.patch("shutil.which", return_value=None):
                self.assertEqual(diagnostics.tailscale_serve(state)[:2], ("fail", "not_installed"))
            with mock.patch("shutil.which", return_value="ts"):
                with mock.patch("subprocess.run", return_value=done('{"Web":{"x":{"Proxy":"http://127.0.0.1:4242"}}}')):
                    self.assertEqual(diagnostics.tailscale_serve(state)[:2], ("ok", "serving"))
                with mock.patch("subprocess.run", return_value=done("{}")):
                    self.assertEqual(diagnostics.tailscale_serve(state)[:2], ("warn", "not_serving"))
                with mock.patch("subprocess.run", return_value=done("", 1)):
                    self.assertEqual(diagnostics.tailscale_serve(state)[:2], ("warn", "not_ready"))

    def test_channels(self) -> None:
        svc = lambda **k: SimpleNamespace(status=lambda: k)  # noqa: E731
        state = SimpleNamespace(telegram_service=svc(running=True, error=None), whatsapp_service=svc(running=False, error="x"))
        with mock.patch("store.remote.get_settings", return_value={"telegram_enabled": True}), mock.patch("store.whatsapp.get_settings", return_value={"whatsapp_enabled": False}):
            self.assertEqual(diagnostics.channels(state)[:2], ("ok", "all_ok"))
        with mock.patch("store.remote.get_settings", return_value={"telegram_enabled": True}), mock.patch("store.whatsapp.get_settings", return_value={"whatsapp_enabled": True}):
            self.assertEqual(diagnostics.channels(state)[:2], ("fail", "channel_down"))
        with mock.patch("store.remote.get_settings", return_value={"telegram_enabled": False}), mock.patch("store.whatsapp.get_settings", return_value={"whatsapp_enabled": False}):
            self.assertEqual(diagnostics.channels(state)[:2], ("ok", "none"))


class RouteTests(unittest.TestCase):
    def test_route_returns_all_checks_without_remote_allowlist(self) -> None:
        import remote_access
        from routers import health

        with mock.patch.object(diagnostics, "CHECKS", [("x", lambda _s: (diagnostics.OK, "fine", {}), 1.0)]):
            out = asyncio.run(health.get_diagnostics(SimpleNamespace(app=SimpleNamespace(state=None))))
        self.assertEqual(out, {"checks": [{"id": "x", "status": "ok", "code": "fine", "data": {}}]})
        self.assertFalse(remote_access.is_allowed("GET", "/api/diagnostics"))


if __name__ == "__main__":
    unittest.main()
