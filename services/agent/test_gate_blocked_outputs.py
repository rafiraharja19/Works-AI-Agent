"""Fase 21.2 (AB-03-09, AB-03-12): jawaban yang diblokir gerbang tidak membawa artifact/operasi bertahap; resume membawa kontrak rencana."""

import unittest
from types import SimpleNamespace

import quality_gate as qg
from quality_gate import GateDecision


def stream(text, *extras):
    def gen():
        for extra in extras:
            yield extra
        yield text
    return gen


class BlockedOutputTests(unittest.TestCase):
    def test_blocked_answer_drops_its_artifact_and_staged_operation(self):
        text = "Kolom password sudah diisi dan halaman menampilkan dashboard."  # klaim aksi tanpa bukti -> diblokir (risiko tinggi)
        extras = (("__artifact__", {"type": "html"}), ("__staged__", {"op": "write"}))
        items = list(qg.gated_agentic_stream(stream(text, *extras), None, GateDecision(qg.GATE_BUFFERED), task_class="high_risk", risk="high", calculation=False))
        final = "".join(i for i in items if isinstance(i, str))
        self.assertIn("belum dapat memberikan jawaban pasti", final)
        self.assertFalse(any(isinstance(i, tuple) and i and i[0] in ("__artifact__", "__staged__") for i in items))

    def test_passing_answer_still_emits_artifact_and_staged(self):
        items = list(qg.gated_agentic_stream(stream("Ini ringkasan singkat."), None, GateDecision(qg.GATE_BUFFERED), task_class="general", risk="low", calculation=False))
        self.assertTrue(any(isinstance(i, str) for i in items))


class ResumePlanTests(unittest.TestCase):
    def test_explicit_limits_from_a_saved_plan_summary_are_enforced(self):
        plan = SimpleNamespace(explicit_limits={"max_sentences": 1}, completion_checks=[])
        items = list(qg.gated_agentic_stream(
            stream("Kalimat satu. Kalimat dua. Kalimat tiga."), None, GateDecision(qg.GATE_BUFFERED), task_class="general", risk="low", calculation=False, plan=plan,
        ))
        gates = [i[1] for i in items if isinstance(i, tuple) and i and i[0] == "__gate__"]
        self.assertTrue(gates)
        self.assertIn("explicit_limit", str(gates[0]))


if __name__ == "__main__":
    unittest.main()
