"""Persiapan berkas dan riwayat untuk chat: parser riwayat incognito, berkas sementara, unggah ke Gemini, resolusi referensi berkas (Phase 266)."""

import json
import logging
import os
import re
import tempfile
from types import SimpleNamespace
from gemini_client import client
from fastapi import HTTPException, UploadFile
import untrusted
from schemas import FileContext
from typing import Optional
from url_fetch import fetch_allowed_file

logger = logging.getLogger(__name__)


def parse_history(
    history: str,
) -> list:
    """
    Convert frontend JSON history into a clean Python list.

    Expected frontend format:

    [
        {
            "role": "user",
            "text": "..."
        },
        {
            "role": "model",
            "text": "..."
        }
    ]
    """

    if not history:
        return []

    try:

        parsed = json.loads(history)

    except (json.JSONDecodeError, TypeError):

        logger.warning("gagal mem-parse riwayat percakapan klien")

        return []

    if not isinstance(parsed, list):
        return []

    cleaned_history = []

    for turn in parsed:

        if not isinstance(turn, dict):
            continue

        role = turn.get("role")
        text = turn.get("text", "")

        if role not in ("user", "model"):
            continue

        if not isinstance(text, str):
            continue

        if not text.strip():
            continue

        cleaned_history.append(
            {
                "role": role,
                "text": text.strip(),
            }
        )

    return cleaned_history


def cleanup_temp_file(
    path: Optional[str],
):
    """
    Safely remove temporary file.
    """

    if not path:
        return

    try:

        if os.path.exists(path):
            os.remove(path)

    except Exception as exc:

        logger.warning(f"gagal menghapus berkas sementara: {type(exc).__name__}")


def _safe_temporary_suffix(filename: Optional[str]) -> str:
    """Ambil ekstensi aman tanpa membawa path atau karakter dari nama klien."""
    suffix = os.path.splitext(os.path.basename(filename or ""))[1]
    if len(suffix) > 16 or re.fullmatch(r"[A-Za-z0-9.]*", suffix) is None:
        return ""
    return suffix


def _upload_or_local_ref(path: str, mime_type: Optional[str]):
    """Unggah ke Gemini dan ingat isi berkas kecil untuk provider lain. Bila Gemini tidak bisa dipakai (tanpa kunci, gangguan) dan berkasnya
    bisa dikirim inline, kembalikan rujukan lokal supaya model OpenAI/Anthropic tetap menerima lampiran (21.7-10, AB-04-01)."""
    import hashlib

    from providers.messages import MAX_LOCAL_FILE_BYTES, remember_local_file

    small = os.path.getsize(path) <= MAX_LOCAL_FILE_BYTES
    data = open(path, "rb").read() if small else b""
    try:
        ref = client.files.upload(file=path)
    except Exception:
        base = str(mime_type or "").split(";")[0].strip().lower()
        inline_ok = base.startswith(("image/", "text/")) or base in ("application/pdf", "application/json")
        if not (small and data and inline_ok):
            raise
        ref = SimpleNamespace(uri=f"local://{hashlib.sha256(data).hexdigest()[:32]}", name=None, mime_type=base, state=None)
    remember_local_file(getattr(ref, "uri", None), mime_type, data)
    return ref


def prepare_file_contexts(
    files: Optional[list[UploadFile]] = None,
    file_url: Optional[str] = None,
) -> tuple[list, list[FileContext], list[str]]:
    """Siapkan berkas baru; bersihkan seluruh salinan sementara bila gagal."""
    uploaded_file_refs: list = []
    file_contexts: list[FileContext] = []
    temporary_file_paths: list[str] = []
    web_tagged = False

    try:
        for file in (files or []):
            if file is None or not getattr(file, "filename", None):  # sama dengan validate_uploads: bagian form tanpa nama bukan lampiran (21.7-9, G-09)
                continue
            try:
                temp_file = tempfile.NamedTemporaryFile(
                    delete=False,
                    suffix=_safe_temporary_suffix(file.filename),
                )
                temporary_file_path = temp_file.name
                temporary_file_paths.append(temporary_file_path)
                with temp_file:
                    web_tagged = untrusted.copy_scanning_web_tag(file.file, temp_file) or web_tagged
                uploaded_file_ref = _upload_or_local_ref(temporary_file_path, file.content_type)
            except Exception as exc:
                raise HTTPException(
                    status_code=502,
                    detail="Could not upload the file to the AI service. Please try again.",
                ) from exc

            uploaded_file_refs.append(uploaded_file_ref)
            file_contexts.append(
                FileContext(
                    available=True,
                    name=file.filename,
                    mime_type=file.content_type,
                    instruction=None,
                )
            )
            logger.info("berkas unggahan diteruskan ke Gemini")

        if file_url:
            # HTTPException unduhan dipertahankan; blok luar tetap membersihkan salinan.
            content, content_type, file_name = fetch_allowed_file(file_url)
            try:
                temp_file = tempfile.NamedTemporaryFile(
                    delete=False,
                    suffix=_safe_temporary_suffix(file_name),
                )
                temporary_file_path = temp_file.name
                temporary_file_paths.append(temporary_file_path)
                with temp_file:
                    temp_file.write(content)
                uploaded_file_ref = _upload_or_local_ref(temporary_file_path, content_type)
            except Exception as exc:
                raise HTTPException(
                    status_code=502,
                    detail="Could not upload the file to the AI service. Please try again.",
                ) from exc

            uploaded_file_refs.append(uploaded_file_ref)
            file_contexts.append(
                FileContext(
                    available=True,
                    name=file_name,
                    mime_type=content_type,
                    instruction=None,
                )
            )
            logger.info("berkas dari URL diteruskan ke Gemini")
    except BaseException:
        for path in temporary_file_paths:
            cleanup_temp_file(path)
        raise

    if web_tagged and file_contexts:
        file_contexts[0].web_tagged = True  # 34.9: lampiran bertag `untrusted_web_content` mencemari giliran (dibaca router)
    return (uploaded_file_refs, file_contexts, temporary_file_paths)


def resolve_file_reference(
    file_reference: Optional[str],
):
    """
    Resolve a Gemini Files API URI into a Gemini file object.

    Example:

    https://generativelanguage.googleapis.com/v1beta/files/abc123

    becomes:

    files/abc123
    """

    if not file_reference:
        return None

    try:

        # ----------------------------------------------------
        # Extract Gemini resource name
        # ----------------------------------------------------

        marker = "/v1beta/files/"

        if marker not in file_reference:

            raise ValueError(
                "Format file_reference bukan "
                "Gemini Files API URI."
            )

        file_name = (
            "files/"
            + file_reference.split(marker, 1)[1]
        )

        logger.info(f"menyelesaikan referensi berkas Gemini ({file_name})")

        # ----------------------------------------------------
        # Retrieve file from Gemini
        # ----------------------------------------------------

        resolved_file = client.files.get(
            name=file_name
        )

        if not resolved_file:

            raise RuntimeError(
                "Gemini file tidak ditemukan."
            )

        logger.info(f"referensi berkas Gemini terselesaikan ({resolved_file.name})")

        return resolved_file

    except Exception as exc:

        logger.info(f"gagal menyelesaikan referensi berkas: {type(exc).__name__}")

        return None
