"""Format tugas dan laporan antar agen (31e.12): susun, periksa. Teks formatnya untuk agen ada di ``rules/protocols/``."""

from __future__ import annotations

import re
from typing import Any, Mapping, Optional

TEXT_FIELDS = ("goal", "done_when", "evidence")
LIST_FIELDS = ("constraints", "materials")
TASK_FIELDS = ("goal", "constraints", "materials", "done_when", "evidence")
MAX_LOCATION_CHARS = 500  # lebih panjang atau berbaris-baris = isi yang disalin, bukan lokasi
REPORT_SECTIONS = ("RESULT", "DONE", "FOUND", "REMAINING", "EVIDENCE")
_HEADING = re.compile(rf"^[ \t#>*-]*({'|'.join(REPORT_SECTIONS)})[ \t*]*(?::|$)", re.IGNORECASE | re.MULTILINE)


class TaskError(ValueError):
    """Tugas tidak lengkap atau salah bentuk; pesannya ditujukan ke model supaya bisa diperbaiki."""


def render_task(task: Mapping[str, Any]) -> str:
    """Periksa lalu susun teks tugas yang diterima agen."""
    wrong = [f for f in TEXT_FIELDS if not (isinstance(task.get(f), str) and task[f].strip())]
    wrong += [f for f in LIST_FIELDS if not (isinstance(task.get(f), list) and all(isinstance(v, str) and v.strip() for v in task[f]))]
    if wrong:
        raise TaskError(
            f"incomplete task, fix: {', '.join(f for f in TASK_FIELDS if f in wrong)}. "
            "goal, done_when and evidence are non-empty text; constraints and materials are lists of text ([] if none)."
        )
    if any("\n" in item.strip() or len(item) > MAX_LOCATION_CHARS for item in task["materials"]):
        raise TaskError(f"materials must be locations (path, link, id; one line, at most {MAX_LOCATION_CHARS} characters), not copied content.")

    def lines(field: str) -> str:
        return "\n".join(f"- {item.strip()}" for item in task[field]) or "- none"

    return (
        f"Goal: {task['goal'].strip()}\nConstraints:\n{lines('constraints')}\nMaterials (open them yourself):\n{lines('materials')}\n"
        f"Done when: {task['done_when'].strip()}\nEvidence required: {task['evidence'].strip()}"
    )


def goal_of(text: str) -> str:
    """Tujuan dari teks tugas tersusun, untuk judul; teks lain (baris lama) dikembalikan utuh."""
    return text.partition("\nConstraints:\n")[0].removeprefix("Goal: ")


def check_report(text: Optional[str]) -> Optional[str]:
    """None bila kelima bagian ada dan terisi; selain itu penjelasan singkat. Tidak menebak atau mengubah isi."""
    if not (text or "").strip():
        return "empty report"
    found = list(_HEADING.finditer(text))
    filled = {
        match.group(1).upper()
        for match, end in zip(found, [m.start() for m in found[1:]] + [len(text)])
        if text[match.end() : end].strip(" \t\r\n*")
    }
    missing = [name for name in REPORT_SECTIONS if name not in filled]
    return f"missing or empty sections: {', '.join(missing)}" if missing else None
