"""Runner gaya jawaban LIVE lewat pipeline produksi; jangan dijalankan di Phase 215.

Auth, kuota, RAG dan tool data dipalsukan; incognito dan sentinel Supabase
mencegah akses database/storage. Router, planner, prompt, model, calculator,
web search dan quality gate tetap produksi. Impor aplikasi dilakukan malas
sehingga parser, resume dan fungsi pembantu dapat dites tanpa jaringan.

--retries N berarti N pengulangan sesudah panggilan awal, khusus galat
429/503/high demand. Indeks turn di keluaran mulai dari 1. History memakai
role user/model sesuai kontrak endpoint; model adalah jawaban assistant.
"""

from __future__ import annotations

import argparse
import contextlib
import importlib
import io
import json
import math
import os
import re
import sys
import time
from pathlib import Path
from types import ModuleType
from typing import Any, Iterator
from unittest import mock

AI_DIR: Path = Path(__file__).resolve().parents[1]
CASES_PATH: Path = Path(__file__).with_name("style_cases.jsonl")
USER: dict[str, str] = {
    "user_id": "00000000-0000-0000-0000-000000000215",
    "email": "style-eval@example.test",
}
TRANSIENT: re.Pattern[str] = re.compile(r"\b(?:429|503)\b|high\s+demand", re.I)
GATE_KEYS: tuple[str, ...] = (
    "level", "outcome", "repaired", "verification", "first_failed", "final_failed",
)
if str(AI_DIR) not in sys.path:
    sys.path.insert(0, str(AI_DIR))


class DeniedDatabase:
    """Gagal sebelum akses jaringan jika jalur DB yang belum dipalsukan terjangkau."""

    def __getattr__(self, name: str) -> Any:
        raise RuntimeError(f"Akses Supabase diblokir oleh style_bench: {name}")


def database_tool_stub(*args: Any, **kwargs: Any) -> tuple[dict[str, Any], None]:
    """Hasil tool jujur: tidak menyediakan atau mengubah data Works nyata."""
    return {
        "error": "Data Works tidak tersedia dalam evaluasi terisolasi ini.",
        "evaluation_fixture": True,
    }, None


def deny_persistence(*args: Any, **kwargs: Any) -> Any:
    """Tolak persistensi tak terduga, termasuk pause tool dan upload gambar."""
    raise RuntimeError("Persistensi diblokir oleh style_bench (auth/DB fixture).")


def parse_sse(text: str) -> list[dict[str, Any]]:
    """Baca payload SSE; komentar dan payload non-JSON tidak dianggap frame."""
    frames: list[dict[str, Any]] = []
    for event in re.split(r"\r?\n\r?\n", text):
        data: str = "\n".join(
            line[5:].lstrip() for line in event.splitlines() if line.startswith("data:")
        )
        if not data:
            continue
        try:
            payload: Any = json.loads(data)
        except json.JSONDecodeError:
            continue
        if isinstance(payload, dict):
            frames.append(payload)
    return frames


def parse_telemetry(log: str) -> dict[str, Any]:
    """Ambil telemetry request terakhir tanpa menyimpan log mentah."""
    telemetry: dict[str, Any] = {}
    for line in log.splitlines():
        marker: str = "[response_telemetry] "
        if marker not in line:
            continue
        try:
            payload: Any = json.loads(line.split(marker, 1)[1])
        except json.JSONDecodeError:
            continue
        if isinstance(payload, dict):
            telemetry = payload
    return telemetry


def parse_response(status_code: int, text: str, log: str = "") -> dict[str, Any]:
    """Jawaban hanya dari done final; token parsial/teks sebelum repair diabaikan."""
    frames: list[dict[str, Any]] = parse_sse(text)
    telemetry: dict[str, Any] = parse_telemetry(log)
    done_index: int = next(
        (i for i in range(len(frames) - 1, -1, -1)
         if frames[i].get("type") in {"done", "response_done"}), -1,
    )
    done: dict[str, Any] = frames[done_index] if done_index >= 0 else {}
    # Frame error sesudah done adalah kegagalan tail, bukan jawaban final gagal.
    errors: list[str] = [
        str(frame.get("message") or "Galat stream")
        for frame in (frames[:done_index] if done_index >= 0 else frames)
        if frame.get("type") in {"error", "response_error"}
    ]
    error: str | None = None
    if status_code >= 400:
        error = f"HTTP {status_code}: {text[:400]}"
    elif errors:
        error = "; ".join(errors)
    elif done_index < 0:
        error = "Stream berakhir tanpa frame done; jawaban parsial tidak dievaluasi."
    elif not isinstance(done.get("message"), str) or not done["message"].strip():
        error = "Frame done tidak memuat teks jawaban final."
    answer: str = str(done.get("message") or "") if not error else ""
    artifacts: list[dict[str, Any]] = []
    if not error:
        artifact_batches: list[Any] = [
            frame.get("artifacts") for frame in frames[:done_index]
            if frame.get("type") == "artifacts"
        ]
        artifact_batches.append(done.get("artifacts"))
        for batch in artifact_batches:
            if not isinstance(batch, list):
                continue
            for artifact in batch:
                if not isinstance(artifact, dict):
                    continue
                metadata = {"type": artifact.get("type"), "title": artifact.get("title")}
                if metadata not in artifacts:
                    artifacts.append(metadata)
    tools: Any = (telemetry.get("tool_calls") or {}).get("names") or []
    gate: Any = telemetry.get("quality_gate") or done.get("gate") or {}
    transient: bool = bool(error and (
        status_code in {429, 503} or TRANSIENT.search(error) or TRANSIENT.search(log)
    ))
    return {
        "answer": answer,
        "artifacts": artifacts,
        "tools": [str(name) for name in tools],
        "gate": {key: gate[key] for key in GATE_KEYS if key in gate},
        "error": error,
        "prompt_version": done.get("prompt_version"),
        "prompt_hash": done.get("prompt_hash"),
        "http_status": status_code,
        "transient": transient,
    }


def load_cases(path: Path = CASES_PATH) -> list[dict[str, Any]]:
    """Baca kasus JSONL tanpa mengimpor aplikasi produksi."""
    cases: list[dict[str, Any]] = []
    for line_number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        if not line.strip():
            continue
        try:
            case: Any = json.loads(line)
        except json.JSONDecodeError as exc:
            raise ValueError(f"JSON kasus tidak valid pada {path}:{line_number}") from exc
        if not isinstance(case, dict):
            raise ValueError(f"Objek kasus diperlukan pada {path}:{line_number}")
        cases.append(case)
    return cases


def load_resume(path: Path) -> dict[tuple[str, int], dict[str, Any]]:
    """Cache semua turn yang sudah tercatat, termasuk galat; JSON rusak ditolak."""
    cached: dict[tuple[str, int], dict[str, Any]] = {}
    if not path.exists():
        return cached
    for line_number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        if not line.strip():
            continue
        try:
            record: Any = json.loads(line)
            key: tuple[str, int] = (record["case_id"], record["turn"])
            if (not isinstance(record, dict) or not isinstance(key[0], str)
                    or type(key[1]) is not int or key[1] < 1):
                raise ValueError("Kunci resume tidak valid")
        except (json.JSONDecodeError, KeyError, TypeError, ValueError) as exc:
            raise ValueError(f"Resume tidak valid pada {path}:{line_number}") from exc
        if key in cached:
            raise ValueError(f"Kunci resume ganda pada {path}:{line_number}: {key}")
        cached[key] = record
    return cached


def append_history(history: list[dict[str, str]], message: str, record: dict[str, Any]) -> bool:
    """Tambahkan pasangan lengkap; hasil gagal/kosong tidak menjadi history palsu."""
    answer: Any = record.get("answer")
    if record.get("error") or not isinstance(answer, str) or not answer.strip():
        return False
    history.extend([{"role": "user", "text": message}, {"role": "model", "text": answer}])
    return True


def validate_resume(
    cases: list[dict[str, Any]], cached: dict[tuple[str, int], dict[str, Any]],
) -> None:
    """Cache harus berupa prefix utuh; jangan campur jawaban lama dengan awal baru."""
    for case in cases:
        indices: list[int] = sorted(turn for case_id, turn in cached if case_id == case["id"])
        if indices and (indices != list(range(1, indices[-1] + 1))
                        or indices[-1] > len(case["turns"])):
            raise ValueError(f"Cache resume bukan prefix turn utuh: {case['id']}")
        for turn in indices:
            record: dict[str, Any] = cached[(case["id"], turn)]
            if any(record.get(field) != value for field, value in (
                ("message", case["turns"][turn - 1]), ("pol", case["pol"]), ("split", case["split"]),
            )):
                raise ValueError(f"Cache resume berbeda dengan kasus saat ini: {(case['id'], turn)}")


def select_cases(cases: list[dict[str, Any]], args: argparse.Namespace) -> list[dict[str, Any]]:
    selected: list[dict[str, Any]] = [
        case for case in cases
        if (args.split == "all" or case["split"] == args.split)
        and (not args.pol or case["pol"] in args.pol)
        and (not args.case_id or case["id"] in args.case_id)
    ]
    return selected[:args.limit] if args.limit is not None else selected


@contextlib.contextmanager
def isolated_client() -> Iterator[Any]:
    """TestClient aplikasi asli dengan semua akses DB/storage dipalsukan/diblokir."""
    denied: DeniedDatabase = DeniedDatabase()
    with contextlib.ExitStack() as stack:
        # Config tetap memerlukan field DB saat import; tidak perlu credential DB nyata.
        stack.enter_context(mock.patch.dict(os.environ, {
            "SUPABASE_URL": "https://style-eval.invalid",
            "SUPABASE_SERVICE_ROLE_KEY": "style-eval-fixture",
            "AI_RESPONSE_TELEMETRY_ENABLED": "true",
        }))
        stack.enter_context(mock.patch("supabase.create_client", return_value=denied))
        application: ModuleType = importlib.import_module("main")
        schemas: ModuleType = importlib.import_module("schemas")
        testclient: ModuleType = importlib.import_module("fastapi.testclient")
        # Tangani juga modul yang telah diimpor sebelum harness, termasuk alias klien.
        for module in list(sys.modules.values()):
            source: str | None = getattr(module, "__file__", None)
            if not source or not Path(source).resolve().is_relative_to(AI_DIR):
                continue
            for attribute in ("supabase", "supabase_auth"):
                if attribute in vars(module):
                    stack.enter_context(mock.patch.object(module, attribute, denied))

        def empty_rag(*args: Any, **kwargs: Any) -> Any:
            return schemas.RAGResult(source=None, data=[], found=False)

        def allow_quota(*args: Any, **kwargs: Any) -> bool:
            return True

        def no_status(*args: Any, **kwargs: Any) -> bool:
            return False

        def no_files(*args: Any, **kwargs: Any) -> list[Any]:
            return []

        patches: dict[str, Any] = {
            "check_and_increment": allow_quota,
            "check_burst_guard": allow_quota,
            "retrieve_for_intent": empty_rag,
            "dispatch_tool_call": database_tool_stub,
            "dispatch_room_tool_call": database_tool_stub,
            "dispatch_open_file_tool_call": database_tool_stub,
            "set_ai_status": no_status,
            "list_conversation_files": no_files,
        }
        for attribute in (
            "get_owned_message", "get_or_create_conversation", "get_recent_messages",
            "insert_message", "save_conversation_summary", "set_conversation_title",
            "touch_conversation", "save_pending_tool_call", "claim_pending_tool_call",
            "store_chat_files", "link_files_to_message",
            "schedule_digest", "schedule_summary_refresh", "_maybe_generate_title",
            "upload_ai_generated_image",
        ):
            patches[attribute] = deny_persistence
        for attribute, replacement in patches.items():
            stack.enter_context(mock.patch.object(application, attribute, replacement))

        overrides: dict[Any, Any] = application.app.dependency_overrides
        dependency: Any = application.get_current_user
        previous: Any = overrides.get(dependency)
        had_previous: bool = dependency in overrides
        overrides[dependency] = lambda: dict(USER)

        def restore_auth() -> None:
            if had_previous:
                overrides[dependency] = previous
            else:
                overrides.pop(dependency, None)

        stack.callback(restore_auth)
        # Tanpa lifespan: tidak memulai sweeper/background task DB aplikasi.
        client: Any = testclient.TestClient(application.app)
        stack.callback(client.close)
        yield client


def call_turn(client: Any, message: str, history: list[dict[str, str]]) -> dict[str, Any]:
    """Panggil endpoint produksi; stdout/stderr ditangkap untuk telemetry/retry saja."""
    buffer: io.StringIO = io.StringIO()
    with contextlib.redirect_stdout(buffer), contextlib.redirect_stderr(buffer):
        response: Any = client.post(
            "/api/chat/stream",
            data={"message": message, "incognito": "true",
                  "history": json.dumps(history, ensure_ascii=False)},
            headers={"X-Response-Protocol": "2"},
        )
    return parse_response(response.status_code, response.text, buffer.getvalue())


def run_with_retries(
    client: Any, message: str, history: list[dict[str, str]], *, retries: int, sleep: float,
) -> dict[str, Any]:
    """Retry infrastruktur transien saja; history tidak diubah sebelum hasil sukses."""
    started: float = time.perf_counter()
    result: dict[str, Any] = {}
    for attempt in range(retries + 1):
        try:
            result = call_turn(client, message, history)
        except Exception as exc:
            error: str = f"{type(exc).__name__}: {exc}"
            # Jangan menulis credential yang mungkin terikut pesan pengecualian SDK.
            for key in ("GEMINI_API_KEY", "TAVILY_API_KEY", "SUPABASE_SERVICE_ROLE_KEY"):
                secret: str = os.getenv(key) or ""
                if secret:
                    error = error.replace(secret, "[REDACTED]")
            result = {"answer": "", "tools": [], "gate": {}, "error": error[:600],
                      "prompt_version": None, "prompt_hash": None,
                      "transient": bool(TRANSIENT.search(error))}
        if not result.get("error") or not result.get("transient") or attempt == retries:
            break
        time.sleep(min(60.0, max(sleep, 2.0 ** (attempt + 1))))
    result.pop("transient", None)
    result["elapsed_s"] = round(time.perf_counter() - started, 3)
    result["attempts"] = attempt + 1
    return result


def write_record(path: Path, record: dict[str, Any]) -> None:
    """Satu append per turn; flush otomatis saat handle ditutup."""
    with path.open("a", encoding="utf-8", newline="\n") as handle:
        handle.write(json.dumps(record, ensure_ascii=False) + "\n")


def run_cases(
    client: Any, cases: list[dict[str, Any]], out: Path,
    cached: dict[tuple[str, int], dict[str, Any]], *, sleep: float, retries: int,
    canary: str = "off",
) -> int:
    """Jalankan/filter kasus; pulihkan history resume dari turn sukses sebelumnya."""
    validate_resume(cases, cached)
    metrics: ModuleType = importlib.import_module("evaluation.style_metrics")
    failures: int = 0
    called: bool = False
    for case in cases:
        history: list[dict[str, str]] = []
        history_ok: bool = True
        for turn, message in enumerate(case["turns"], 1):
            key: tuple[str, int] = (case["id"], turn)
            if key in cached:
                old: dict[str, Any] = cached[key]
                valid_answer: bool = (
                    not old.get("error") and isinstance(old.get("answer"), str)
                    and bool(old["answer"].strip())
                )
                history_ok = history_ok and append_history(history, message, old)
                failures += int(not valid_answer)
                continue
            if history_ok:
                if called and sleep:
                    time.sleep(sleep)
                with mock.patch.dict(os.environ, {"AI_CANARY_MODE": canary}):
                    result: dict[str, Any] = run_with_retries(
                        client, message, history, retries=retries, sleep=sleep,
                    )
                called = True
            else:
                result = {
                    "answer": "", "tools": [], "gate": {}, "elapsed_s": 0.0,
                    "error": "Giliran tidak dipanggil: jawaban final giliran sebelumnya gagal/tidak tersedia.",
                    "prompt_version": None, "prompt_hash": None, "attempts": 0,
                }
            record: dict[str, Any] = {
                "case_id": case["id"], "turn": turn, "pol": case["pol"],
                "split": case["split"], "message": message, "canary": canary, **result,
                "metrics": metrics.summarize(result["answer"], message),
            }
            write_record(out, record)
            cached[key] = record
            history_ok = history_ok and append_history(history, message, record)
            failures += int(bool(record.get("error")))
            status: str = "ERROR" if record.get("error") else "selesai"
            print(f"{case['id']} turn={turn}: {status}, {record['elapsed_s']}s", flush=True)
    return failures


def build_parser() -> argparse.ArgumentParser:
    parser: argparse.ArgumentParser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--split", choices=("dev", "holdout", "all"), default="dev")
    parser.add_argument("--pol", action="append", choices=[f"POL-{n:02d}" for n in range(1, 25)])
    parser.add_argument("--case-id", action="append")
    parser.add_argument("--limit", type=int, help="Jumlah kasus, bukan jumlah turn")
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--resume", action="store_true")
    parser.add_argument("--sleep", type=float, default=2.0)
    parser.add_argument("--retries", type=int, default=3)
    parser.add_argument("--canary", choices=("off", "all"), default="off")
    return parser


def main_cli(argv: list[str] | None = None) -> int:
    parser: argparse.ArgumentParser = build_parser()
    args: argparse.Namespace = parser.parse_args(argv)
    if (not math.isfinite(args.sleep) or args.sleep < 0 or args.retries < 0
            or (args.limit is not None and args.limit < 0)):
        parser.error("--sleep, --retries dan --limit harus nonnegatif")
    if args.out.exists() and not args.resume:
        parser.error("File --out sudah ada; gunakan --resume atau nama file baru")
    cases: list[dict[str, Any]] = select_cases(load_cases(), args)
    cached: dict[tuple[str, int], dict[str, Any]] = load_resume(args.out) if args.resume else {}
    validate_resume(cases, cached)
    if not cases:
        print("Tidak ada kasus sesuai filter; pipeline tidak dipanggil.")
        return 0
    args.out.parent.mkdir(parents=True, exist_ok=True)
    with isolated_client() as client:
        failures: int = run_cases(
            client, cases, args.out, cached, sleep=args.sleep, retries=args.retries,
            canary=args.canary,
        )
    return 1 if failures else 0


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    raise SystemExit(main_cli())
