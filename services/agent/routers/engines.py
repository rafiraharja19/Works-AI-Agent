"""``GET /api/engines`` (37.1): mesin CLI yang dinyalakan. Tanpa jalur biner, tanpa rahasia."""

import asyncio
import logging
import re
from dataclasses import asdict
from typing import Any

from fastapi import APIRouter

from cli_engine.base import AVAILABILITY_REASONS, AgentEngine, Availability
from cli_engine.registry import registry

router = APIRouter()
logger = logging.getLogger(__name__)

DETECT_SECONDS = 10.0
MAX_MODELS = 100
_VERSION = re.compile(r"^[0-9][0-9A-Za-z.+\-]{0,39}$")
_MODEL_ID = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._:\[\]\-/]{0,99}$")


async def _describe(engine: AgentEngine) -> dict[str, Any]:
    try:
        found = await asyncio.wait_for(engine.detect(), DETECT_SECONDS)
    except Exception as exc:  # noqa: BLE001 - satu mesin rusak tidak boleh menggagalkan daftar
        logger.warning("deteksi mesin %s gagal: %s", engine.info.id, type(exc).__name__)
        found = Availability(reason="detection_failed")
    models: list[dict[str, Any]] = []
    if found.installed and found.signed_in and found.reason is None and engine.capabilities.list_models:
        try:
            for model in (await asyncio.wait_for(engine.list_models(), DETECT_SECONDS))[:MAX_MODELS]:
                if _MODEL_ID.match(model.id):  # daftar dari CLI = data tidak tepercaya
                    models.append({"id": model.id, "label": str(model.label)[:100], "efforts": [str(item)[:30] for item in model.efforts[:10]]})
        except Exception as exc:  # noqa: BLE001
            logger.warning("daftar model mesin %s gagal: %s", engine.info.id, type(exc).__name__)
    availability = {
        "installed": bool(found.installed),
        "version": found.version if found.version and _VERSION.match(found.version) else None,
        "signed_in": bool(found.signed_in),
        "reason": found.reason if found.reason in AVAILABILITY_REASONS else None,
    }
    return {**asdict(engine.info), "availability": availability, "capabilities": asdict(engine.capabilities), "models": models}


@router.get("/api/engines")
async def get_engines() -> dict:
    engines = await asyncio.to_thread(registry.enabled)
    return {"engines": await asyncio.gather(*(_describe(engine) for engine in engines))}
