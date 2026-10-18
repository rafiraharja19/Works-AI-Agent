"""Tes ingatan file percakapan (chat_file_memory.py) dengan klien palsu. Tanpa jaringan/API.

Jalankan dari Backend/ai: python test_chat_file_memory.py
"""

import chat_file_memory as memory
from prompt_builder import build_prompt  # noqa: F401  (memastikan signature baru bisa diimpor)


class _Q:
    def __init__(self, db):
        self.db, self.f, self.op, self.payload = db, {}, "select", None

    def select(self, *_):
        return self

    def update(self, payload):
        self.op, self.payload = "update", payload
        return self

    def eq(self, k, v):
        self.f[k] = v
        return self

    def order(self, *_a, **_k):
        return self

    def limit(self, _):
        return self

    def execute(self):
        rows = [r for r in self.db.rows if all(r.get(k) == v for k, v in self.f.items())]
        if self.op == "update":
            for r in rows:
                r.update(self.payload)
        return type("R", (), {"data": [dict(r) for r in rows]})()


class _Bucket:
    def __init__(self, db):
        self.db = db

    def download(self, path):
        return self.db.blobs[path]


class Fake:
    def __init__(self, rows, blobs=None):
        self.rows, self.blobs = rows, blobs or {}
        self.storage = type("S", (), {"from_": lambda _s, _b: _Bucket(self)})()

    def table(self, _):
        return _Q(self)


def _row(**kw):
    base = {"id": "f1", "user_id": "u1", "conversation_id": "c1", "name": "a.pdf", "mime_type": "application/pdf",
            "size": 2048, "status": "stored", "storage_path": "u1/c1/f1", "digest": None,
            "created_at": "2026-09-20T01:00:00+00:00"}
    base.update(kw)
    return base


def test_inline_supported():
    assert memory.inline_supported("application/pdf") and memory.inline_supported("image/png")
    assert memory.inline_supported("text/plain")
    assert not memory.inline_supported("application/vnd.openxmlformats-officedocument.wordprocessingml.document")
    assert not memory.inline_supported(None)


def test_list_filters_user_conversation_and_status():
    db = Fake([_row(), _row(id="f2", user_id="u2"), _row(id="f3", conversation_id="c2"), _row(id="f4", status="expired")])
    assert [r["id"] for r in memory.list_conversation_files("u1", "c1", db=db)] == ["f1"]


def test_format_block():
    assert memory.format_stored_files_block([]) == ""
    text = memory.format_stored_files_block([_row(digest="Daftar nilai\nEAP")])
    assert "id=f1" in text and "a.pdf" in text and "2 KB" in text and "2026-09-20" in text
    assert "Daftar nilai EAP" in text and "\n" not in text
    assert "belum tersedia" in memory.format_stored_files_block([_row()])


def test_prompt_contains_stored_files_section():
    import inspect

    assert "stored_files_text" in inspect.signature(build_prompt).parameters


def test_digest_uses_fallback_model_and_truncates():
    calls = []

    class C:
        class models:
            @staticmethod
            def generate_content(model, contents):
                calls.append(model)
                if model == memory.DIGEST_MODELS[0]:
                    raise RuntimeError("gemma gagal")
                return type("R", (), {"text": "x" * 2000})()

    digest = memory.generate_digest("a.pdf", "application/pdf", b"data", client=C)
    assert calls == memory.DIGEST_MODELS and len(digest) == memory.DIGEST_MAX_CHARS


def test_digest_skipped_for_unsupported_or_empty():
    assert memory.generate_digest("a.docx", "application/msword", b"x") is None
    assert memory.generate_digest("a.pdf", "application/pdf", b"") is None


def test_open_file_returns_answer():
    db = Fake([_row()], blobs={"u1/c1/f1": b"isi"})
    seen = {}

    def answer(models, data, mime, prompt):
        seen.update(models=models, data=data, mime=mime, prompt=prompt)
        return "jawaban"

    out, staged = memory.dispatch_open_file_tool_call("u1", {"file_id": "f1", "question": "apa isinya?"}, db=db, answer=answer)
    assert out == {"file": "a.pdf", "answer": "jawaban"} and staged is None
    assert seen["data"] == b"isi" and seen["mime"] == "application/pdf" and "apa isinya?" in seen["prompt"]


def test_open_file_rejects_other_users_expired_and_bad_args():
    db = Fake([_row(), _row(id="f2", status="expired"), _row(id="f3", mime_type="application/zip")], blobs={"u1/c1/f1": b"x"})
    never = lambda *a: (_ for _ in ()).throw(AssertionError("tidak boleh dipanggil"))  # noqa: E731
    for args, user in [({"file_id": "f1", "question": "q"}, "u2"), ({"file_id": "f2", "question": "q"}, "u1"),
                       ({"file_id": "f3", "question": "q"}, "u1"), ({"file_id": "zzz", "question": "q"}, "u1"),
                       ({"file_id": "f1"}, "u1"), ({}, "u1")]:
        out, _ = memory.dispatch_open_file_tool_call(user, args, db=db, answer=never)
        assert "error" in out and "answer" not in out, (args, user, out)


def test_open_file_model_failure_is_soft():
    db = Fake([_row()], blobs={"u1/c1/f1": b"x"})
    out, _ = memory.dispatch_open_file_tool_call("u1", {"file_id": "f1", "question": "q"}, db=db, answer=lambda *a: None)
    assert "error" in out


def test_schedule_digest_writes_digest(monkeypatch_target=None):
    db = Fake([_row()])
    original = memory.generate_digest
    memory.generate_digest = lambda *a, **k: "ringkasan"
    try:
        memory.schedule_digest("f1", "a.pdf", "application/pdf", b"x", db=db).join(5)
    finally:
        memory.generate_digest = original
    assert db.rows[0]["digest"] == "ringkasan"


if __name__ == "__main__":
    tests = [v for n, v in sorted(globals().items()) if n.startswith("test_")]
    for t in tests:
        t()
    print(f"OK: {len(tests)} tes lulus")
