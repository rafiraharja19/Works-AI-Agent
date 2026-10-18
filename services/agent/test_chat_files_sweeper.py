"""Tes penyapu lampiran chat (chat_files_sweeper.py) dengan klien palsu. Tanpa jaringan.

Jalankan dari Backend/ai: python test_chat_files_sweeper.py
"""

import os
from datetime import datetime, timedelta, timezone

from chat_files_sweeper import sweep_once


class _Q:
    def __init__(self, db):
        self.db, self.op, self.payload, self.f = db, "select", None, {}

    def select(self, *_):
        return self

    def update(self, payload):
        self.op, self.payload = "update", payload
        return self

    def delete(self):
        self.op = "delete"
        return self

    def eq(self, k, v):
        self.f[k] = v
        return self

    def lt(self, k, v):
        self.f["lt_" + k] = v
        return self

    def limit(self, _):
        return self

    def _match(self, row):
        for k, v in self.f.items():
            if k.startswith("lt_"):
                if not row["expires_at"] < v:
                    return False
            elif row.get(k) != v:
                return False
        return True

    def execute(self):
        rows = [r for r in self.db.rows if self._match(r)]
        if self.op == "update":
            for r in rows:
                r.update(self.payload)
        elif self.op == "delete":
            self.db.rows = [r for r in self.db.rows if r not in rows]
        return type("R", (), {"data": [dict(r) for r in rows]})()


class _B:
    def __init__(self, db):
        self.db = db

    def remove(self, paths):
        if self.db.fail_remove:
            raise RuntimeError("remove gagal")
        for p in paths:
            self.db.removed.append(p)


class _QueueQ:
    """Antrean pembersihan (tabel `storage_cleanup_queue`): select/lt/order/limit/eq/update/delete atas list dict."""

    def __init__(self, db):
        self.db, self.op, self.payload, self.f, self.max_attempts = db, "select", None, {}, None

    def select(self, *_):
        return self

    def lt(self, k, v):
        if k == "attempts":
            self.max_attempts = v
        return self

    def order(self, *_):
        return self

    def limit(self, _):
        return self

    def eq(self, k, v):
        self.f[k] = v
        return self

    def update(self, payload):
        self.op, self.payload = "update", payload
        return self

    def delete(self):
        self.op = "delete"
        return self

    def execute(self):
        rows = [r for r in self.db.queue if all(r.get(k) == v for k, v in self.f.items())]
        if self.max_attempts is not None:
            rows = [r for r in rows if r.get("attempts", 0) < self.max_attempts]
        if self.op == "update":
            for r in rows:
                r.update(self.payload)
        elif self.op == "delete":
            self.db.queue = [r for r in self.db.queue if r not in rows]
        return type("R", (), {"data": [dict(r) for r in rows]})()


class Fake:
    def __init__(self, rows, fail_remove=False, queue=None):
        self.rows, self.removed, self.fail_remove = rows, [], fail_remove
        self.queue = queue if queue is not None else []
        self.storage = type("S", (), {"from_": lambda _s, _b: _B(self)})()

    def table(self, name):
        return _QueueQ(self) if name == "storage_cleanup_queue" else _Q(self)


NOW = datetime(2026, 9, 30, tzinfo=timezone.utc)


def _row(id, status="stored", days=0, path="p"):
    return {"id": id, "status": status, "storage_path": path if path else None,
            "expires_at": (NOW + timedelta(days=days)).isoformat()}


def test_expired_marked_and_blob_removed():
    db = Fake([_row("a", days=-1, path="u/c/a"), _row("b", days=+3, path="u/c/b")])
    counts = sweep_once(client=db, now=NOW)
    assert counts == {"expired": 1, "deleted": 0, "failed": 0} and db.removed == ["u/c/a"]
    a = next(r for r in db.rows if r["id"] == "a")
    assert a["status"] == "expired" and a["storage_path"] is None
    assert next(r for r in db.rows if r["id"] == "b")["status"] == "stored"


def test_deleted_rows_are_removed_completely():
    db = Fake([_row("d", status="deleted", days=+9, path="u/c/d")])
    assert sweep_once(client=db, now=NOW)["deleted"] == 1
    assert db.rows == [] and db.removed == ["u/c/d"]


def test_failed_remove_keeps_row_for_retry():
    db = Fake([_row("a", days=-1, path="u/c/a")], fail_remove=True)
    assert sweep_once(client=db, now=NOW)["failed"] == 1
    assert db.rows[0]["status"] == "stored" and db.rows[0]["storage_path"] == "u/c/a"


def test_retention_off_skips_expiry_but_still_cleans_deleted():
    os.environ["CHAT_FILE_RETENTION_DAYS"] = "0"
    try:
        db = Fake([_row("a", days=-1), _row("d", status="deleted")])
        c = sweep_once(client=db, now=NOW)
        assert c["expired"] == 0 and c["deleted"] == 1
        assert [r["id"] for r in db.rows] == ["a"] and db.rows[0]["status"] == "stored"
    finally:
        del os.environ["CHAT_FILE_RETENTION_DAYS"]


def test_switch_off_does_nothing():
    os.environ["CHAT_FILE_SWEEP_ENABLED"] = "false"
    try:
        db = Fake([_row("a", days=-1), _row("d", status="deleted")])
        assert sweep_once(client=db, now=NOW) == {"expired": 0, "deleted": 0, "failed": 0}
        assert len(db.rows) == 2 and not db.removed
    finally:
        del os.environ["CHAT_FILE_SWEEP_ENABLED"]


def test_idempotent_second_run():
    db = Fake([_row("a", days=-1)])
    sweep_once(client=db, now=NOW)
    assert sweep_once(client=db, now=NOW) == {"expired": 0, "deleted": 0, "failed": 0}


def _queued(id, bucket="chat-uploads", path="u/c/x", attempts=0):
    return {"id": id, "bucket_id": bucket, "storage_path": path, "attempts": attempts}


def test_queue_is_drained_and_blob_removed():
    db = Fake([], queue=[_queued(1, path="u/c/a"), _queued(2, path="u/c/b")])
    counts = sweep_once(client=db, now=NOW)
    assert counts["queued"] == 2 and counts["failed"] == 0
    assert db.removed == ["u/c/a", "u/c/b"] and db.queue == []


def test_queue_failed_remove_increments_attempts_and_keeps_row():
    db = Fake([], fail_remove=True, queue=[_queued(1, path="u/c/a")])
    counts = sweep_once(client=db, now=NOW)
    assert counts["failed"] == 1 and "queued" not in counts
    assert db.queue[0]["attempts"] == 1 and db.queue[0]["last_error"].startswith("RuntimeError")


def test_queue_rows_at_max_attempts_are_skipped():
    db = Fake([], queue=[_queued(1, attempts=10)])
    counts = sweep_once(client=db, now=NOW)
    assert counts == {"expired": 0, "deleted": 0, "failed": 0} and not db.removed and len(db.queue) == 1


def test_queue_unknown_bucket_never_calls_storage():
    db = Fake([], queue=[_queued(1, bucket="avatars", path="u/avatar.png")])
    counts = sweep_once(client=db, now=NOW)
    assert counts["failed"] == 1 and not db.removed
    assert db.queue[0]["attempts"] == 1 and "bucket" in db.queue[0]["last_error"]


def test_deleted_row_path_cleared_before_row_removed():
    seen = []
    db = Fake([_row("d", status="deleted", days=+9, path="u/c/d")])
    original = db.table

    def spy(name):
        q = original(name)
        if name == "chat_files":
            real_update = q.update
            q.update = lambda payload: (seen.append(dict(payload)), real_update(payload))[1]
        return q

    db.table = spy
    sweep_once(client=db, now=NOW)
    assert {"storage_path": None} in seen and db.rows == []


def test_switch_off_also_skips_queue():
    os.environ["CHAT_FILE_SWEEP_ENABLED"] = "false"
    try:
        db = Fake([], queue=[_queued(1)])
        assert sweep_once(client=db, now=NOW) == {"expired": 0, "deleted": 0, "failed": 0}
        assert len(db.queue) == 1 and not db.removed
    finally:
        del os.environ["CHAT_FILE_SWEEP_ENABLED"]


if __name__ == "__main__":
    tests = [v for n, v in sorted(globals().items()) if n.startswith("test_")]
    for t in tests:
        t()
    print(f"OK: {len(tests)} tes lulus")
