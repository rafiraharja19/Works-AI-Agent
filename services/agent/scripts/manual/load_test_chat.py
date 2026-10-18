"""Uji beban lokal jalur /api/chat/stream dengan layanan eksternal PALSU (Phase 275).

Mengukur overhead kode kita sendiri (event loop, threadpool, jembatan thread SSE) pada N stream bersamaan di SATU proses/worker,
dengan latensi eksternal sintetis: setiap panggilan DB tidur `--db-ms`, token pertama Gemini tiba setelah `--first-token-ms`, lalu
`--chunks` potongan setiap `--chunk-ms`. Tidak memanggil Supabase/Gemini nyata dan TIDAK dijalankan oleh gate offline.

Server uvicorn 1 worker dijalankan sebagai subproses (loopback HTTP nyata, streaming SSE sungguhan), klien async di proses induk.
Batas kesahihan: konstanta latensi sintetis, tanpa memori klien Supabase/Gemini nyata, klien dan server satu mesin. Hasilnya
menunjukkan titik jenuh threadpool/event loop, bukan kapasitas produksi absolut; ukur ulang di staging dengan layanan nyata sebelum menetapkan jumlah worker.

Pemakaian (dari Backend/ai):
    .venv/Scripts/python.exe scripts/manual/load_test_chat.py --levels 1,5,10,20,40,80 --rounds 2
"""

import argparse
import asyncio
import json
import os
import statistics
import sys
import time
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
os.environ.update(
    {
        "SUPABASE_URL": "http://127.0.0.1:9",
        "SUPABASE_SERVICE_ROLE_KEY": "aaaa.bbbb.cccc",
        "GEMINI_API_KEY": "load-test-dummy",
        "TAVILY_API_KEY": "",
        "RETENTION_SWEEP_ENABLED": "false",
        "CHAT_FILE_SWEEP_ENABLED": "false",
        "AI_STATUS_SWEEP_ENABLED": "false",
        "AI_IMAGE_SWEEP_ENABLED": "false",
        "DAILY_TEXT_CALL_LIMIT": "0",
        "BURST_GUARD_SECONDS": "0",
    }
)
with mock.patch("dotenv.load_dotenv", return_value=False), mock.patch("supabase.create_client", return_value=mock.Mock()), mock.patch(
    "google.genai.Client", return_value=mock.Mock()
):
    import httpx
    import auth
    import main
    from schemas import ContextResult, PromptResult, RouteResult
    from test_support_patching import patch_main

MODEL = "gemini-3.1-flash-lite"


class Synthetic:
    def __init__(self, db_ms: float, first_token_ms: float, chunks: int, chunk_ms: float) -> None:
        self.db_s, self.first_s, self.chunks, self.chunk_s = db_ms / 1000, first_token_ms / 1000, chunks, chunk_ms / 1000

    def db(self, value):
        def call(*args, **kwargs):
            time.sleep(self.db_s)
            return value() if callable(value) else value

        return call

    def agentic(self, **kwargs):
        time.sleep(self.first_s)
        for index in range(self.chunks):
            yield f"potongan-{index} "
            time.sleep(self.chunk_s)


class FakeMemory:
    def auto_save(self, *args, **kwargs):
        return []


def passthrough_gate(start, **kwargs):
    yield from start()


def build_patches(s: Synthetic):
    conversation = {"id": "c1", "running_summary": None, "title": "Uji"}
    return [
        patch_main("check_burst_guard", s.db(True)),
        patch_main("check_and_increment", s.db(True)),
        patch_main("get_or_create_conversation", s.db(lambda: dict(conversation))),
        patch_main("set_ai_status", s.db(True)),
        patch_main("prefers_brief_for_user", s.db(False)),
        patch_main("classify_message", mock.Mock(return_value=RouteResult("GENERAL_CHAT", "LOW", False, MODEL))),
        patch_main("get_recent_messages", s.db([])),
        patch_main("build_context", mock.Mock(return_value=ContextResult(recent_history=[]))),
        patch_main("list_conversation_files", s.db([])),
        patch_main("preferences_block_for", s.db("")),
        patch_main("build_prompt", mock.Mock(return_value=PromptResult(system_instruction="Instruksi uji.", contents=[]))),
        patch_main("AccountMemory", FakeMemory),
        patch_main("account_memory_enabled", mock.Mock(return_value=True)),
        patch_main("insert_message", s.db(lambda: {"id": "m", "created_at": "2026-10-08T00:00:00Z"})),
        patch_main("gated_agentic_stream", passthrough_gate),
        patch_main("generate_agentic_stream", s.agentic),
        patch_main("touch_conversation", s.db(None)),
        patch_main("schedule_summary_refresh", mock.Mock(return_value=None)),
        patch_main("_maybe_generate_title", mock.Mock(return_value=None)),
        patch_main("retrieve_for_intent", mock.Mock(return_value=None)),
    ]


async def one_stream(client: httpx.AsyncClient, index: int) -> dict:
    started = time.perf_counter()
    first_token = None
    ok = False
    async with client.stream(
        "POST", "/api/chat/stream", data={"message": "Halo", "conversation_id": "c1", "incognito": "false"}, headers={"X-Load-User": f"user-{index}"}
    ) as response:
        status = response.status_code
        async for line in response.aiter_lines():
            if line.startswith("data:"):
                if first_token is None and '"type": "token"' in line.replace('":"', '": "'):
                    first_token = time.perf_counter() - started
                if '"type": "done"' in line.replace('":"', '": "'):
                    ok = True
    return {"status": status, "ok": ok and status == 200, "ttft": first_token, "total": time.perf_counter() - started}


async def health_probe(stop: asyncio.Event, client: httpx.AsyncClient, samples: list) -> None:
    while not stop.is_set():
        t0 = time.perf_counter()
        await client.get("/health")
        samples.append((time.perf_counter() - t0) * 1000)
        await asyncio.sleep(0.05)


def percentile(values: list[float], p: float) -> float:
    if not values:
        return float("nan")
    ordered = sorted(values)
    return ordered[min(len(ordered) - 1, int(round(p * (len(ordered) - 1))))]


async def run_level(level: int, rounds: int, base_url: str) -> dict:
    results: list[dict] = []
    health: list[float] = []
    limits = httpx.Limits(max_connections=None, max_keepalive_connections=None)
    async with httpx.AsyncClient(base_url=base_url, timeout=120, trust_env=False, limits=limits) as client:
        cpu_before = (await client.get("/__cpu")).json()["cpu"]
        wall_before = time.perf_counter()
        for _ in range(rounds):
            stop = asyncio.Event()
            probe = asyncio.create_task(health_probe(stop, client, health))
            wall = time.perf_counter()
            batch = await asyncio.gather(*(one_stream(client, i) for i in range(level)), return_exceptions=True)
            wall = time.perf_counter() - wall
            stop.set()
            await probe
            for item in batch:
                results.append(item if isinstance(item, dict) else {"status": 0, "ok": False, "ttft": None, "total": wall})
        cpu_after = (await client.get("/__cpu")).json()["cpu"]
        wall_after = time.perf_counter()
    cpu_util = (cpu_after - cpu_before) / max(wall_after - wall_before, 1e-9)
    ttft = [r["ttft"] * 1000 for r in results if r["ttft"] is not None]
    total = [r["total"] * 1000 for r in results]
    return {
        "concurrency": level,
        "streams": len(results),
        "errors": sum(1 for r in results if not r["ok"]),
        "server_cpu_cores": round(cpu_util, 2),
        "ttft_p50_ms": round(percentile(ttft, 0.5)),
        "ttft_p95_ms": round(percentile(ttft, 0.95)),
        "total_p50_ms": round(percentile(total, 0.5)),
        "total_p95_ms": round(percentile(total, 0.95)),
        "health_p50_ms": round(statistics.median(health), 1) if health else None,
        "health_max_ms": round(max(health), 1) if health else None,
    }


def serve(port: int, synthetic: Synthetic, threads: int = 0) -> None:
    """Mode server: pasang pengganti layanan eksternal lalu jalankan uvicorn 1 worker."""
    import uvicorn

    main.app.dependency_overrides[auth.get_current_user] = lambda: {"user_id": "load-user"}
    for patcher in build_patches(synthetic):
        patcher.start()
    mock.patch("response_telemetry.ResponseTelemetry.emit", return_value=None).start()
    mock.patch("follow_up_chips.generate_follow_ups", return_value=[]).start()
    uvicorn.run(limiter_wrapper(main.app, threads), host="127.0.0.1", port=port, log_level="warning", workers=1)


def limiter_wrapper(app, threads: int):
    """Ganti executor bawaan event loop server (dipakai asyncio.to_thread) sekali, sebelum request pertama."""
    state = {"done": threads <= 0}

    async def wrapped(scope, receive, send):
        if scope["type"] == "http" and scope["path"] == "/__cpu":  # waktu CPU proses server (detik) untuk menghitung utilisasi
            body = json.dumps({"cpu": time.process_time()}).encode()
            await send({"type": "http.response.start", "status": 200, "headers": [(b"content-type", b"application/json")]})
            await send({"type": "http.response.body", "body": body})
            return
        if not state["done"]:
            from concurrent.futures import ThreadPoolExecutor

            # asyncio.to_thread memakai executor bawaan event loop (max_workers = min(32, cpu+4)), BUKAN limiter anyio.
            asyncio.get_running_loop().set_default_executor(ThreadPoolExecutor(max_workers=threads))
            state["done"] = True
        await app(scope, receive, send)

    return wrapped


async def wait_until_healthy(base_url: str) -> None:
    async with httpx.AsyncClient(base_url=base_url, trust_env=False) as client:
        for _ in range(120):
            try:
                if (await client.get("/health")).status_code == 200:
                    return
            except httpx.HTTPError:
                pass
            await asyncio.sleep(0.5)
    raise RuntimeError("server uji tidak sehat dalam 60 detik")


async def amain(args: argparse.Namespace) -> list[dict]:
    import subprocess

    base_url = f"http://127.0.0.1:{args.port}"
    command = [
        sys.executable, str(Path(__file__).resolve()), "--serve", "--port", str(args.port),
        "--db-ms", str(args.db_ms), "--first-token-ms", str(args.first_token_ms), "--chunks", str(args.chunks), "--chunk-ms", str(args.chunk_ms),
        "--threads", str(args.threads),
    ]
    server = subprocess.Popen(command, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    rows: list[dict] = []
    try:
        await wait_until_healthy(base_url)
        for level in args.levels:
            row = await run_level(level, args.rounds, base_url)
            rows.append(row)
            print(json.dumps(row, ensure_ascii=False), flush=True)
    finally:
        server.terminate()
        try:
            server.wait(timeout=10)
        except subprocess.TimeoutExpired:
            server.kill()
    return rows


def main_cli() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--levels", type=lambda text: [int(item) for item in text.split(",")], default=[1, 5, 10, 20, 40, 80])
    parser.add_argument("--rounds", type=int, default=2)
    parser.add_argument("--db-ms", type=float, default=40.0, help="latensi sintetis per panggilan DB")
    parser.add_argument("--first-token-ms", type=float, default=800.0)
    parser.add_argument("--chunks", type=int, default=20)
    parser.add_argument("--chunk-ms", type=float, default=50.0)
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--threads", type=int, default=0, help="max_workers executor event loop server uji (0 = pakai executor aplikasi: ASYNC_THREAD_POOL_SIZE, default 64; bandingkan dengan 4/8/24)")
    parser.add_argument("--serve", action="store_true", help="(internal) jalankan sebagai server uji")
    args = parser.parse_args()
    synthetic = Synthetic(args.db_ms, args.first_token_ms, args.chunks, args.chunk_ms)
    if args.serve:
        serve(args.port, synthetic, args.threads)
        return 0
    expected_floor = args.db_ms * 8 + args.first_token_ms
    print(f"# lantai TTFT teoretis tanpa kontensi ~ {expected_floor:.0f} ms (8 panggilan DB berurutan + token pertama)")
    asyncio.run(amain(args))
    return 0


if __name__ == "__main__":
    sys.exit(main_cli())
