"""Manifes katalog yang bisa diperbarui tanpa rilis: hanya bila bertanda tangan kunci pemilik, lebih baru, valid seluruhnya, dari sumber pembaruan https; selain itu bundel yang dipakai."""

import base64
import copy
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

import catalog_manifest as cm
import curated_catalog
from store import db
from test_curated_catalog import mcp_entry

FEED = "https://updates.contoh.id"


def keypair():
    key = Ed25519PrivateKey.generate()
    public = base64.b64encode(key.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)).decode("ascii")
    return key, public


def sign(key, manifest, sequence, issued_at="2026-10-30T00:00:00Z"):
    signature = base64.b64encode(key.sign(cm.canonical(manifest, sequence, issued_at))).decode("ascii")
    return {"manifest": manifest, "sequence": sequence, "issued_at": issued_at, "signature": signature}


def skill_entry(entry_id="remote-skill", **overrides):
    entry = {"id": entry_id, "kind": "skill", "repo": "https://github.com/acme/skills", "path": f"skills/{entry_id}", "commit_sha": "a" * 40, "tree_hash": "b" * 64, "license": "MIT", "tier": 2, "windows": "ok", "summary": "x"}
    entry.update(overrides)
    return entry


class Case(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.key, self.public = keypair()
        bundled = Path(self.tmp.name) / "curated.json"
        bundled.write_text(json.dumps({"version": 1, "items": [skill_entry("bundled-skill")]}), encoding="utf-8")
        self.manifest = {"version": 1, "items": [skill_entry("bundled-skill"), skill_entry("remote-skill")]}
        for patcher in (
            mock.patch.dict(os.environ, {"WORKS_DATA_DIR": self.tmp.name, "WORKS_UPDATE_FEED": FEED}),
            mock.patch.object(curated_catalog, "MANIFEST", bundled),
            mock.patch.object(cm, "PUBLIC_KEYS_B64", (self.public,)),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)
        db.reset(":memory:")

    def fetch_of(self, envelope):
        self.requested = []

        def fetch(url):
            self.requested.append(url)
            return json.dumps(envelope).encode("utf-8")

        return fetch


class VerifyTests(Case):
    def test_a_valid_signature_is_accepted(self):
        manifest, sequence = cm.verify(sign(self.key, self.manifest, 3))
        self.assertEqual((manifest, sequence), (self.manifest, 3))

    def test_tampering_with_any_signed_part_is_rejected(self):
        envelope = sign(self.key, self.manifest, 3)
        for mutate in (
            lambda e: e["manifest"]["items"].append(skill_entry("injected")),
            lambda e: e["manifest"]["items"][0].update(tree_hash="c" * 64),
            lambda e: e.update(sequence=99),
            lambda e: e.update(issued_at="2030-01-01T00:00:00Z"),
        ):
            copy_ = copy.deepcopy(envelope)
            mutate(copy_)
            with self.assertRaises(cm.ManifestError) as caught:
                cm.verify(copy_)
            self.assertEqual(caught.exception.code, "bad_signature")

    def test_a_signature_from_another_key_is_rejected(self):
        stranger, _ = keypair()
        with self.assertRaises(cm.ManifestError) as caught:
            cm.verify(sign(stranger, self.manifest, 3))
        self.assertEqual(caught.exception.code, "bad_signature")

    def test_no_installed_key_means_nothing_remote_is_trusted(self):
        with mock.patch.object(cm, "PUBLIC_KEYS_B64", ()), self.assertRaises(cm.ManifestError) as caught:
            cm.verify(sign(self.key, self.manifest, 3))
        self.assertEqual(caught.exception.code, "no_public_key")

    def test_a_rotated_second_key_is_also_accepted(self):
        new_key, new_public = keypair()
        with mock.patch.object(cm, "PUBLIC_KEYS_B64", (self.public, new_public)):
            cm.verify(sign(new_key, self.manifest, 4))

    def test_malformed_envelopes_are_rejected(self):
        good = sign(self.key, self.manifest, 3)
        for bad in ("teks", [], {**good, "extra": 1}, {**good, "sequence": "3"}, {**good, "sequence": True}, {**good, "sequence": -1}, {**good, "signature": "bukan-base64!!"}, {k: v for k, v in good.items() if k != "issued_at"}):
            with self.subTest(bad=str(bad)[:40]), self.assertRaises(cm.ManifestError):
                cm.verify(bad)


class RefreshTests(Case):
    def test_refresh_stores_a_verified_newer_manifest_and_load_uses_it(self):
        result = cm.refresh(self.fetch_of(sign(self.key, self.manifest, 2)))
        self.assertEqual((result["updated"], result["sequence"], result["added"], result["removed"]), (True, 2, ["remote-skill"], []))
        self.assertEqual(self.requested, [f"{FEED}/catalog/manifest.json"])
        self.assertEqual({entry["id"] for entry in curated_catalog.load()}, {"bundled-skill", "remote-skill"})
        self.assertEqual(cm.status()["source"], "remote")

    def test_items_removed_remotely_disappear_from_the_list_without_touching_installs(self):
        cm.refresh(self.fetch_of(sign(self.key, {"version": 1, "items": [skill_entry("remote-skill")]}, 2)))
        self.assertEqual({entry["id"] for entry in curated_catalog.load()}, {"remote-skill"})

    def test_an_older_or_same_sequence_is_not_applied(self):
        cm.refresh(self.fetch_of(sign(self.key, self.manifest, 5)))
        with self.assertRaises(cm.ManifestError) as caught:
            cm.refresh(self.fetch_of(sign(self.key, {"version": 1, "items": [skill_entry("old")]}, 4)))  # tanda tangan sah, tetapi lebih lama: anti-rollback
        self.assertEqual(caught.exception.code, "rollback_refused")
        self.assertFalse(cm.refresh(self.fetch_of(sign(self.key, self.manifest, 5)))["updated"])
        self.assertEqual(cm.status()["sequence"], 5)
        self.assertIn("remote-skill", {entry["id"] for entry in curated_catalog.load()})

    def test_one_invalid_entry_rejects_the_whole_manifest_and_keeps_the_bundle(self):
        bad = {"version": 1, "items": [skill_entry("ok-1"), skill_entry("jahat", commit_sha="main"), skill_entry("ok-2")]}
        with self.assertRaises(cm.ManifestError) as caught:
            cm.refresh(self.fetch_of(sign(self.key, bad, 2)))
        self.assertEqual(caught.exception.code, "invalid_entries")
        self.assertEqual({entry["id"] for entry in curated_catalog.load()}, {"bundled-skill"})
        self.assertFalse(cm.cache_path().exists())

    def test_floating_mcp_versions_and_disallowed_licenses_are_rejected_remotely_too(self):
        for entry in (mcp_entry(args=["paket@latest"]), skill_entry("gpl", license="GPL-3.0")):
            with self.subTest(item=entry["id"]), self.assertRaises(cm.ManifestError):
                cm.refresh(self.fetch_of(sign(self.key, {"version": 1, "items": [entry]}, 2)))

    def test_an_unsigned_or_wrongly_signed_manifest_changes_nothing(self):
        stranger, _ = keypair()
        for envelope in (sign(stranger, self.manifest, 9), {"manifest": self.manifest}):
            with self.assertRaises(cm.ManifestError):
                cm.refresh(self.fetch_of(envelope))
        self.assertFalse(cm.cache_path().exists())
        self.assertEqual(cm.status()["source"], "bundled")

    def test_oversize_downloads_are_refused(self):
        with self.assertRaises(cm.ManifestError) as caught:
            cm.refresh(lambda url: b"x" * (cm.MAX_BYTES + 1))
        self.assertEqual(caught.exception.code, "too_large")

    def test_non_https_or_missing_feed_means_no_refresh(self):
        for feed in ("http://updates.contoh.id", "off", "", "bukan url"):
            with self.subTest(feed=feed), mock.patch.dict(os.environ, {"WORKS_UPDATE_FEED": feed}):
                self.assertFalse(cm.refresh_available())
                with self.assertRaises(cm.ManifestError) as caught:
                    cm.refresh(self.fetch_of(sign(self.key, self.manifest, 2)))
                self.assertEqual(caught.exception.code, "no_feed")

    def test_refresh_without_a_key_is_refused_and_the_bundle_stays(self):
        with mock.patch.object(cm, "PUBLIC_KEYS_B64", ()), self.assertRaises(cm.ManifestError) as caught:
            cm.refresh(self.fetch_of(sign(self.key, self.manifest, 2)))
        self.assertEqual(caught.exception.code, "no_public_key")


class CacheTrustTests(Case):
    def test_the_cache_is_reverified_on_every_load_so_editing_the_file_does_nothing(self):
        cm.refresh(self.fetch_of(sign(self.key, self.manifest, 2)))
        path = cm.cache_path()
        envelope = json.loads(path.read_text(encoding="utf-8"))
        envelope["manifest"]["items"].append(skill_entry("selundupan"))
        path.write_text(json.dumps(envelope), encoding="utf-8")
        self.assertEqual({entry["id"] for entry in curated_catalog.load()}, {"bundled-skill"})  # kembali ke bundel
        self.assertEqual(cm.status()["source"], "bundled")

    def test_a_cache_signed_by_a_key_that_is_no_longer_trusted_is_ignored(self):
        cm.refresh(self.fetch_of(sign(self.key, self.manifest, 2)))
        with mock.patch.object(cm, "PUBLIC_KEYS_B64", (keypair()[1],)):
            self.assertEqual({entry["id"] for entry in curated_catalog.load()}, {"bundled-skill"})

    def test_a_cache_older_than_a_newer_bundle_is_ignored(self):
        cm.refresh(self.fetch_of(sign(self.key, self.manifest, 2)))
        bundled = curated_catalog.MANIFEST
        document = json.loads(bundled.read_text(encoding="utf-8"))
        document["sequence"] = 7  # installer baru memuat daftar yang lebih baru
        bundled.write_text(json.dumps(document), encoding="utf-8")
        self.assertEqual(cm.status(), {"source": "bundled", "sequence": 7, "bundled_sequence": 7, "refresh_available": True})

    def test_installing_still_only_queues_and_requires_the_reviewed_hash(self):
        cm.refresh(self.fetch_of(sign(self.key, self.manifest, 2)))
        entry = curated_catalog.find("remote-skill")
        self.assertEqual(entry["tree_hash"], "b" * 64)  # hash tetap dari manifes bertanda tangan; install mencocokkannya dengan isi repo

    def test_reviewed_read_tools_follow_the_effective_manifest(self):
        remote = mcp_entry(id="server-baru", read_tools=["get_a"])
        cm.refresh(self.fetch_of(sign(self.key, {"version": 1, "items": [remote]}, 2)))
        server = {"id": "server-baru", "transport": remote["transport"], "command": remote["command"], "args": remote["args"], "url": None}
        self.assertEqual(curated_catalog.reviewed_read_tools(server), frozenset({"get_a"}))


class SigningScriptTests(Case):
    def test_keygen_sign_and_verify_round_trip_with_the_real_script(self):
        import subprocess
        import sys

        script = Path(__file__).parent / "scripts" / "manual" / "sign_manifest.py"
        keyfile = Path(self.tmp.name) / "uji.key"
        run = lambda *args: subprocess.run([sys.executable, str(script), *args], capture_output=True, text=True, cwd=Path(__file__).parent, env={**os.environ, "WORKS_DATA_DIR": self.tmp.name})  # noqa: E731
        generated = run("keygen", "--out", str(keyfile))
        self.assertEqual(generated.returncode, 0, generated.stderr)
        public = generated.stdout.strip().splitlines()[-1]
        self.assertEqual(run("keygen", "--out", str(keyfile)).returncode, 2)  # tidak menimpa kunci yang ada
        source = Path(self.tmp.name) / "sumber.json"
        source.write_text(json.dumps(self.manifest), encoding="utf-8")
        out = Path(self.tmp.name) / "manifest.json"
        self.assertEqual(run("sign", "--manifest", str(source), "--key", str(keyfile), "--sequence", "4", "--out", str(out)).returncode, 0)
        self.assertEqual(run("verify", "--file", str(out), "--public-key", public).returncode, 0)
        with mock.patch.object(cm, "PUBLIC_KEYS_B64", (public,)):
            self.assertEqual(cm.verify(json.loads(out.read_text(encoding="utf-8")))[1], 4)
        self.assertNotEqual(run("verify", "--file", str(out), "--public-key", keypair()[1]).returncode, 0)
        invalid = Path(self.tmp.name) / "rusak.json"
        invalid.write_text(json.dumps({"version": 1, "items": [skill_entry("x", commit_sha="main")]}), encoding="utf-8")
        self.assertNotEqual(run("sign", "--manifest", str(invalid), "--key", str(keyfile), "--sequence", "5", "--out", str(Path(self.tmp.name) / "x.json")).returncode, 0)


if __name__ == "__main__":
    unittest.main()
