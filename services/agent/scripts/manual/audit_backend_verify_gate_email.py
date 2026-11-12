"""Verifikasi Fase 4 audit (Fase 21): probe hanya-baca, DB di memori, tanpa jaringan. Pakai: .venv/Scripts/python.exe -I <berkas>."""
import os, sys, tempfile
d = tempfile.mkdtemp()
os.environ.update(WORKS_DATA_DIR=d, WORKS_DB_PATH=":memory:", GEMINI_API_KEY="x", PYTHON_DOTENV_DISABLED="1")
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")))
import quality_gate as q, email_gateway as e
# Gate: jawaban Inggris yang benar
en = "I could not verify current data; this may change, so please check the official site. Consult a professional before acting; verify independently."
print("UNVERIFIED_RE:", bool(q._UNVERIFIED_RE.search(en)), "CHANGE_CAVEAT:", bool(q._CHANGE_CAVEAT_RE.search(en)), "UNCERTAINTY_RE:", bool(q._UNCERTAINTY_RE.search(en)), "FRESHNESS:", bool(q._FRESHNESS_RE.search(en)))
print(q._UNVERIFIED_RE.pattern[:300]); print(q._UNCERTAINTY_RE.pattern[:300])
# Email
def msg(auth):
    return {"payload": {"headers": [{"name": "Authentication-Results", "value": auth}, {"name": "From", "value": "Owner <owner@gmail.com>"}]}}
real = "mx.google.com; dkim=fail header.i=@gmail.com; spf=fail smtp.mailfrom=attacker@evil.com; dmarc=fail (p=NONE) header.from=gmail.com"
forged = "mx.google.com; dkim=neutral; spf=fail smtp.mailfrom=dkim=pass.dmarc=pass@evil.com; dmarc=fail (p=NONE) header.from=gmail.com"
for n, a in (("real-fail", real), ("forged-envelope", forged)):
    try: print(n, e.authenticated(msg(a), "owner@gmail.com"))
    except Exception as ex: print(n, "ERR", repr(ex))
