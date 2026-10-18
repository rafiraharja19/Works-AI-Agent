"""Tes penyimpanan lampiran chat (chat_files.py) dengan klien Supabase palsu. Tanpa jaringan.

Jalankan dari Backend/ai: python test_chat_files.py
"""

import os
import tempfile

import chat_files
from chat_files import link_files_to_message, store_chat_files


class _Query:
    def __init__(self, db, table):
        self.db, self.table, self.op, self.payload, self.filters = db, table, "select", None, {}

    def select(self, *_):
        return self

    def insert(self, payload):
        self.op, self.payload = "insert", payload
        return self

    def update(self, payload):
        self.op, self.payload = "update", payload
        return self

    def eq(self, key, value):
        self.filters[key] = value
        return self

    def in_(self, key, values):
        self.filters[key] = values
        return self

    def execute(self):
        if self.op == "insert":
            if self.db.fail_insert:
                raise RuntimeError("insert gagal")
            self.db.rows.append(self.payload)
            return type("R", (), {"data": [self.payload]})()
        if self.op == "update":
            self.db.updates.append((self.payload, self.filters))
            return type("R", (), {"data": []})()
        rows = [r for r in self.db.rows if r.get("user_id") == self.filters.get("user_id")]
        return type("R", (), {"data": rows})()


class _Bucket:
    def __init__(self, db):
        self.db = db

    def upload(self, path, file, file_options):
        self.db.blobs[path] = file

    def remove(self, paths):
        for path in paths:
            self.db.blobs.pop(path, None)


class FakeClient:
    def __init__(self, fail_insert=False, existing_bytes=0):
        self.rows, self.blobs, self.updates, self.fail_insert = [], {}, [], fail_insert
        if existing_bytes:
            self.rows.append({"user_id": "u1", "size": existing_bytes, "status": "stored"})
        self.storage = type("S", (), {"from_": lambda _s, _b: _Bucket(self)})()

    def table(self, name):
        return _Query(self, name)


def _tmp(size: int) -> str:
    handle = tempfile.NamedTemporaryFile(delete=False)
    handle.write(b"x" * size)
    handle.close()
    return handle.name


def _cand(name, size):
    return {"name": name, "mime_type": "application/pdf", "path": _tmp(size)}


def test_stores_small_file():
    client = FakeClient()
    out = store_chat_files("u1", "c1", [_cand("a.pdf", 1000)], client=client)
    assert out[0]["stored"] and out[0]["file_id"] and out[0]["size"] == 1000
    assert len(client.blobs) == 1 and client.rows[0]["storage_path"].startswith("u1/c1/")
    assert client.rows[0]["content_hash"] and client.rows[0]["conversation_id"] == "c1"


def test_skips_over_store_limit():
    client = FakeClient()
    out = store_chat_files("u1", "c1", [_cand("big.pdf", chat_files.store_max_bytes() + 1)], client=client)
    assert out[0]["stored"] is False and out[0]["size"] > 0 and not client.blobs and not client.rows


def test_quota_blocks_when_full():
    client = FakeClient(existing_bytes=chat_files.quota_bytes() - 500)
    out = store_chat_files("u1", "c1", [_cand("a.pdf", 1000)], client=client)
    assert out[0]["stored"] is False and not client.blobs


def test_quota_counts_within_same_message():
    os.environ["CHAT_FILES_QUOTA_MB"] = "0.001"  # ~1048 byte
    try:
        client = FakeClient()
        out = store_chat_files("u1", "c1", [_cand("a", 600), _cand("b", 600)], client=client)
        assert [item["stored"] for item in out] == [True, False]
    finally:
        del os.environ["CHAT_FILES_QUOTA_MB"]


def test_insert_failure_removes_orphan_blob_and_does_not_raise():
    client = FakeClient(fail_insert=True)
    out = store_chat_files("u1", "c1", [_cand("a.pdf", 1000)], client=client)
    assert out[0]["stored"] is False and not client.blobs


def test_missing_file_is_skipped():
    client = FakeClient()
    out = store_chat_files("u1", "c1", [{"name": "x", "mime_type": None, "path": "/tidak/ada"}], client=client)
    assert out[0]["stored"] is False and out[0]["size"] == 0


def test_link_files_updates_only_stored():
    client = FakeClient()
    link_files_to_message([{"file_id": "f1"}, {"name": "tanpa-id"}], "m1", client=client)
    assert client.updates == [({"message_id": "m1"}, {"id": ["f1"]})]
    client.updates.clear()
    link_files_to_message([{"name": "x"}], "m1", client=client)
    assert client.updates == []


def test_retention_env():
    os.environ["CHAT_FILE_RETENTION_DAYS"] = "0"
    try:
        assert int(chat_files._expires_at()[:4]) > 2100  # tanpa kedaluwarsa = jauh di depan
    finally:
        del os.environ["CHAT_FILE_RETENTION_DAYS"]


if __name__ == "__main__":
    tests = [value for name, value in sorted(globals().items()) if name.startswith("test_")]
    for test in tests:
        test()
    print(f"OK: {len(tests)} tes lulus")
