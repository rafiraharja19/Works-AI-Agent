"""Kebijakan izin tool (Fase 4): tingkat izin, folder yang diizinkan, dan keputusan per kanal.

Aturan (lihat docs/ARCHITECTURE.md bagian 5):

| Tingkat | Desktop / web-remote | Telegram |
|---|---|---|
| ``read``  | otomatis | otomatis |
| ``write`` | konfirmasi | konfirmasi lewat tombol |
| ``exec`` (shell, hapus, kirim) | konfirmasi | konfirmasi lewat tombol, atau dinonaktifkan (``WORKS_TELEGRAM_EXEC``); WhatsApp: konfirmasi per aksi (21.8) |

Skill, plugin, subagent, dan server MCP tidak pernah menambah izin. Jalur file harus berada di dalam folder yang diizinkan
(``allowed_folders``); ``..``, symlink keluar folder, dan akar drive ditolak.
"""

from __future__ import annotations

import contextlib
import contextvars
import os
import re
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Optional

from store import audit

TIER_READ = "read"
TIER_WRITE = "write"
TIER_EXEC = "exec"
TIER_NETWORK = "network"

ACTION_ALLOW = "allow"
ACTION_ASK = "ask"
ACTION_DENY = "deny"


class PermissionDenied(Exception):
    """Tindakan ditolak oleh kebijakan (bukan oleh pengguna)."""


@dataclass(frozen=True)
class Decision:
    action: str
    reason: str = ""


def telegram_exec_enabled() -> bool:
    return (os.getenv("WORKS_TELEGRAM_EXEC") or "").strip().lower() in ("1", "true", "yes", "on")


def decide(tier: str, channel: str = "desktop") -> Decision:
    """Keputusan dasar menurut tingkat izin dan kanal. Pemeriksaan jalur (``resolve_path``) terpisah dan selalu berlaku."""
    if tier == TIER_READ:
        return Decision(ACTION_ALLOW)
    if tier in (TIER_WRITE, TIER_EXEC, TIER_NETWORK):
        if channel == "telegram" and tier == TIER_EXEC and not telegram_exec_enabled():
            return Decision(ACTION_DENY, "Shell commands are turned off for the Telegram channel.")
        if channel == "email" and tier == TIER_EXEC:  # kanal Email (19.8): shell tidak pernah, tanpa pengaturan yang bisa membukanya
            return Decision(ACTION_DENY, "Shell commands are turned off for the email channel.")
        return Decision(ACTION_ASK, "Butuh persetujuan pengguna.")
    return Decision(ACTION_DENY, f"Tingkat izin tidak dikenal: {tier}")


def _is_within(child: str, parent: str) -> bool:
    try:
        return os.path.commonpath([child, parent]) == parent
    except ValueError:  # beda drive
        return False


# Jalur terlindungi (Fase 9.2, docs/design/self-improvement.md bagian 8): tidak dapat DITULIS lewat tool agent walau foldernya diizinkan
# ``readwrite``; membaca tetap boleh. Isinya: kode supervisor dan registry, kebijakan izin dan modul pemutusnya, aturan agen (``agent_context``), kode eksekusi/sandbox, dan audit.
PROTECTED_RELATIVE = ("supervisor", "permissions.py", "executor.py", "local_access.py", "store/audit.py", "store/migrations", "approval_policy.py", "work_mode.py", "bot_policy.py", "tools_local.py", "tools_files.py", "tools_shell.py", "tools_cards.py", "tools_secret_files.py",
                      "tool_registry.py", "plan_mode.py", "auto_mode.py", "smart_approval.py", "job_envelope.py", "cli_engine/permissions.py", "chat_pipeline/helpers.py",
                      "folder_gate.py", "approval_rule_card.py", "agent_context")


def protected_paths() -> list[Path]:
    root = Path(__file__).resolve().parent
    paths = [root / relative for relative in PROTECTED_RELATIVE]
    try:  # folder manifes katalog pemilik (1.9.0) adalah batas kepercayaan persetujuan otomatis: agent tidak boleh menulisnya walau induknya diizinkan
        import catalog_feed

        paths.append(catalog_feed.folder())
    except Exception:  # noqa: BLE001 - DB belum siap: tetap lindungi jalur bawaan
        paths.append(Path.home() / "Works" / "catalog")
    return paths


def _code_parts(candidate: Path) -> tuple[str, ...]:
    """Bagian ``candidate`` di bawah folder kode Works. Foldernya dikenali lewat identitas, jadi ``\\\\?\\``, UNC, dan ejaan lain ikut; di luar folder itu: kosong."""
    if uncontacted(candidate):
        return ()
    root = Path(__file__).resolve().parent
    for folder in candidate.parents:
        try:
            if os.path.samefile(folder, root):
                return tuple(_opened_name(part) for part in candidate.relative_to(folder).parts)
        except OSError:
            continue
    return ()


def _covers(entry: tuple[str, ...], parts: tuple[str, ...]) -> bool:
    """True bila ``parts`` adalah ``entry`` atau bisa membayanginya saat impor: ``FileFinder`` mendahulukan folder paket, lalu ``.pyd``, baru ``.py``;
    ``__pycache__`` dipakai bila kepalanya cocok dengan sumber. ``.pyw``/``.pyc`` di samping sumber baru dipakai bila sumbernya hilang."""
    *folder, name = entry
    depth = len(folder)
    if len(parts) <= depth or parts[:depth] != tuple(folder):
        return False
    head, rest = parts[depth], parts[depth + 1:]
    stem = name.removesuffix(".py")
    if head in (name, stem):
        return True
    if not rest:  # shortcut: akhiran Windows saja; tambah ``.so`` bila Works dikemas untuk OS lain
        return re.fullmatch(rf"{re.escape(stem)}(\.py|\.pyw|\.pyc|(\.cp[^.]*)?\.pyd)", head) is not None
    return head == "__pycache__" and len(rest) == 1 and re.fullmatch(rf"{re.escape(stem)}\..+\.pyc", rest[0]) is not None


def _guarded(parts: tuple[str, ...]) -> bool:
    entries = [Path(relative).parts for relative in PROTECTED_RELATIVE]
    entries += [(*entry[:depth], "__init__.py") for entry in entries for depth in range(1, len(entry))]  # ``__init__`` paket induk jalan lebih dulu
    return any(_covers(entry, parts) for entry in entries)


def is_protected(path: Path | str) -> bool:
    candidate = Path(audit.normalize(str(path)))
    return _guarded(_code_parts(candidate)) or any(_is_within(str(candidate), audit.fixed(str(protected))) for protected in protected_paths())


class OutsideFolder(PermissionDenied):
    """Path sah dan tidak terlarang, tetapi di luar folder yang diizinkan: dispatcher mengubahnya menjadi kartu persetujuan (Fase 16b)."""

    def __init__(self, path: str, access: str, real: Optional[str] = None) -> None:
        super().__init__("Path di luar folder yang diizinkan.")
        self.path = path
        self.access = access
        self.real = real or path  # ejaan asli (huruf besar/kecil) untuk membuat berkas; ``path`` kanonik hanya untuk perbandingan


# --- akses di luar folder yang diizinkan (Fase 16b) -------------------------------------------------------------------
# Folder biasa tetap jalur utama. Di luarnya agent hanya boleh lewat kartu persetujuan: sekali (``grant_once``, selama satu eksekusi) atau
# folder itu untuk percakapan ini sampai aplikasi ditutup (``grant_session``). Jalur terlarang tidak pernah bisa diizinkan.
_once: contextvars.ContextVar[frozenset] = contextvars.ContextVar("outside_once", default=frozenset())
_session_grants: dict[str, dict[str, str]] = {}  # percakapan -> {folder: "read" | "readwrite"} (21.6-1, B-F6)
_grant_lock = threading.Lock()


def _home_relative(*parts: str) -> str:
    return audit.fixed(str(Path.home().joinpath(*parts)))


def forbidden_prefixes() -> list[str]:
    """Jalur yang tidak pernah bisa diakses lewat izin luar folder: sistem dan program, data Works, kunci, profil browser."""
    from store import db

    roots = [
        os.environ.get("SystemRoot") or "C:/Windows",
        os.environ.get("ProgramFiles") or "C:/Program Files",
        os.environ.get("ProgramFiles(x86)") or "C:/Program Files (x86)",
        os.environ.get("ProgramData") or "C:/ProgramData",
    ]
    drives = {os.path.splitdrive(root)[0] or "C:" for root in roots}
    found = [audit.fixed(root) for root in roots]
    for drive in drives:
        found += [audit.fixed(drive + "/$Recycle.Bin"), audit.fixed(drive + "/System Volume Information")]
    found += [
        _home_relative(".ssh"), _home_relative(".aws"), _home_relative(".gnupg"), _home_relative(".azure"), _home_relative(".kube"),
        _home_relative("AppData", "Local", "Google", "Chrome", "User Data"), _home_relative("AppData", "Local", "Microsoft", "Edge", "User Data"),
        _home_relative("AppData", "Local", "BraveSoftware"), _home_relative("AppData", "Roaming", "Mozilla"),
        _home_relative("AppData", "Roaming", "Microsoft", "Credentials"), _home_relative("AppData", "Roaming", "Microsoft", "Protect"),
        _home_relative("AppData", "Local", "Microsoft", "Credentials"),
        audit.fixed(str(db.data_dir())), audit.fixed(str(Path(__file__).resolve().parent)),
    ]
    return found


def forbidden_reason(canonical: str) -> Optional[str]:
    """Alasan jalur terlarang untuk diizinkan di luar folder, atau None. ``canonical`` = hasil ``audit.normalize``."""
    if audit.refused_spelling(canonical):
        return "This path cannot be used: device paths, shares on this computer, and paths that cannot be resolved are blocked. Use a plain path such as C:\\folder."
    for prefix in forbidden_prefixes():
        if _is_within(canonical, prefix):
            return "Jalur ini dilindungi (sistem, program, data Works, kunci, atau profil browser) dan tidak bisa diakses agent, dengan persetujuan apa pun."
    if is_secret_filename(os.path.basename(canonical)):
        return "Berkas yang tampak berisi rahasia (.env, kunci, sertifikat) tidak bisa diakses di luar folder yang diizinkan."
    return None


def outside_enabled() -> bool:
    try:
        from store import app_settings

        return app_settings.outside_access_enabled()
    except Exception:  # noqa: BLE001 - DB tidak boleh menjatuhkan pemeriksaan izin
        return False


@contextlib.contextmanager
def grant_once(paths):
    """Izinkan jalur-jalur ini (dan isinya) selama satu eksekusi yang baru disetujui pengguna lewat kartu."""
    canon = frozenset(audit.normalize(str(item)) for item in paths if item)
    token = _once.set(_once.get() | canon)
    try:
        yield
    finally:
        _once.reset(token)


def grant_session(conversation_id: Optional[str], folder: str, access: str = "read") -> None:
    """Izinkan ``folder`` untuk percakapan ini. ``access`` bawaan ``read`` (aman); ``readwrite`` juga mencakup baca. Izin baca TIDAK membuka tulis."""
    access = "readwrite" if access == "readwrite" else "read"
    key = audit.normalize(folder)
    with _grant_lock:
        grants = _session_grants.setdefault(conversation_id or "", {})
        if grants.get(key) != "readwrite":
            grants[key] = access


def session_grant_access(conversation_id: Optional[str], folder: str) -> Optional[str]:
    with _grant_lock:
        return _session_grants.get(conversation_id or "", {}).get(audit.normalize(folder))


def clear_session_grants() -> int:
    with _grant_lock:
        count = sum(len(v) for v in _session_grants.values())
        _session_grants.clear()
    return count


def session_grants(conversation_id: Optional[str]) -> list[str]:
    with _grant_lock:
        return sorted(_session_grants.get(conversation_id or "", {}))


def _granted(canonical: str, access: str = "read") -> bool:
    import job_envelope
    import run_context

    if any(_is_within(canonical, once) for once in _once.get()):
        return True
    if job_envelope.granted(run_context.current().envelope, canonical, access):  # persetujuan di depan untuk run jadwal (18.5b)
        return True
    with _grant_lock:
        grants = dict(_session_grants.get(run_context.current().conversation_id or "", {}))
    wanted_write = access == "readwrite"
    return any(_is_within(canonical, folder) and (not wanted_write or level == "readwrite") for folder, level in grants.items())


def uncontacted(path: Path | str) -> bool:
    """True bila ``path`` ada di komputer lain yang belum boleh dihubungi: belum disetujui lewat kartu dan bukan di folder yang diizinkan."""
    canonical = audit.normalize(str(path))
    if canonical.startswith(audit._DEVICE_PREFIXES):
        return True  # alias perangkat bisa menuju server (``GLOBALROOT\Device\Mup``): tidak pernah dilihat, ``forbidden_reason`` menolaknya
    if not audit.is_network(canonical) or _granted(canonical):
        return False
    return not any(_is_within(canonical, folder["path"]) for folder in audit.list_folders())


def _in_work_folder(canonical: str, conversation_id: Optional[str] = None) -> bool:
    """True bila ``canonical`` berada di folder kerja percakapan (3.2, K11). Hanya "di dalam"; jalur terlarang/terlindungi diperiksa pemanggil."""
    import run_context
    from store import chat_data

    conversation_id = conversation_id or run_context.current().conversation_id
    if not conversation_id:
        return False
    try:
        folder = chat_data.get_work_folder(conversation_id)
    except Exception:  # noqa: BLE001 - DB tidak boleh menjatuhkan pemeriksaan izin: anggap tidak ada folder kerja
        return False
    return bool(folder) and _is_within(canonical, audit.normalize(folder))


def inside_allowed(path: str, access: str = "read", conversation_id: Optional[str] = None) -> bool:
    """True bila jalur berada di dalam folder izin biasa atau folder kerja percakapan dengan akses cukup dan (untuk tulis) tidak terlindungi. Izin luar folder (``grant_once``/``grant_session``) TIDAK dihitung.

    Folder kerja dihitung "dalam" (3.2) supaya mode Auto tidak bertanya di sana; jalur terlarang tidak pernah dihitung.
    """
    if not isinstance(path, str) or not path.strip() or "\x00" in path:
        return False
    import bot_policy

    policy = bot_policy.active_policy()
    if policy is not None:
        return policy.allows_path(path, access)[0]
    canonical = audit.normalize(path)
    if _in_work_folder(canonical, conversation_id) and forbidden_reason(canonical) is None and not (access == "readwrite" and is_protected(canonical)):
        return True
    for folder in audit.list_folders():
        if not _is_within(canonical, folder["path"]):
            continue
        if access == "readwrite" and (folder["access"] != "readwrite" or is_protected(canonical)):
            continue
        return True
    return False


def _original_case(path: str) -> str:
    """Path absolut dengan symlink diselesaikan TANPA mengecilkan huruf (``audit.normalize`` memakai ``normcase``: nama baru jadi huruf kecil di Windows)."""
    return audit.real_path(path)


def resolve_path(path: str, access: str = "read") -> Path:
    """Path absolut kanonik bila berada di folder yang diizinkan dengan akses cukup; selain itu ``PermissionDenied``.

    Path yang belum ada boleh (untuk menulis), asalkan induk terdekat yang ada berada di dalam folder yang diizinkan.
    Di luar folder: jalur terlarang = ``PermissionDenied``; bila izin luar folder aktif dan sudah disetujui (sekali atau sesi) lolos; selain itu
    ``OutsideFolder`` (dispatcher menanyakannya lewat kartu).
    """
    if not isinstance(path, str) or not path.strip() or "\x00" in path:
        raise PermissionDenied("Path tidak valid.")
    import bot_policy

    policy = bot_policy.active_policy()
    if policy is not None:
        return policy.resolve_path(path, access)
    canonical = audit.normalize(path)
    for folder in audit.list_folders():
        if not _is_within(canonical, folder["path"]):
            continue
        if access == "readwrite" and folder["access"] != "readwrite":
            continue
        if access == "readwrite" and is_protected(canonical):
            raise PermissionDenied("Jalur terlindungi: tidak dapat diubah oleh agent.")
        return Path(_original_case(path))
    if _in_work_folder(canonical):  # folder kerja = dalam (3.2, K11); jalur terlarang dan terlindungi tetap ditolak
        reason = forbidden_reason(canonical)
        if reason:
            raise PermissionDenied(reason)
        if access == "readwrite" and is_protected(canonical):
            raise PermissionDenied("Jalur terlindungi: tidak dapat diubah oleh agent.")
        return Path(_original_case(path))
    if not outside_enabled():
        raise PermissionDenied("Path di luar folder yang diizinkan.")
    reason = forbidden_reason(canonical)
    if reason:
        raise PermissionDenied(reason)
    if access == "readwrite" and is_protected(canonical):
        raise PermissionDenied("Jalur terlindungi: tidak dapat diubah oleh agent.")
    if _granted(canonical, access):
        return Path(_original_case(path))
    raise OutsideFolder(canonical, access, _original_case(path))


SECRET_FILE_PREFIXES = ("id_rsa", "id_ed25519", "credentials", "secrets", "secret")


def _opened_name(name: str) -> str:
    """Nama yang benar-benar dibuka Windows: tanpa aliran data (``:stream``) dan tanpa titik/spasi ekor."""
    return name.split(":")[0].rstrip(". ").lower()


def is_secret_filename(name: str) -> bool:
    """Nama berkas yang tampak berisi rahasia (``.env*``, kunci/sertifikat, ``credentials*``, ``secret*``): tidak dibaca ke model atau dikirim keluar."""
    lowered = _opened_name(name)
    if lowered.startswith("secretar"):  # secretary, secretariat: kata biasa, bukan rahasia
        return False
    return lowered.startswith(".env") or lowered.endswith((".pem", ".key", ".pfx", ".p12")) or lowered.startswith(SECRET_FILE_PREFIXES)


def is_secret_path(path: Path | str) -> bool:
    """``is_secret_filename`` atas nama yang ditulis DAN nama tujuan sebenarnya (symlink, nama pendek 8.3)."""
    text = str(path)
    if is_secret_filename(os.path.basename(text)):
        return True
    try:
        real = audit.real_path(text)  # jalur lokal: sudah realpath; jalur jaringan: olah teks saja
        if uncontacted(real):
            return False  # nama sudah diperiksa; tujuan sebenarnya baru dilihat sesudah disetujui
        if real.startswith("\\\\"):
            real = os.path.realpath(text)
        return is_secret_filename(os.path.basename(real))
    except (OSError, ValueError):
        return False


def is_link_like(path: Path | str) -> bool:
    """Symlink atau junction Windows (``is_symlink`` saja tidak mengenali junction)."""
    return os.path.islink(path) or os.path.isjunction(path)


def stays_inside(path: Path | str, root: Path | str) -> bool:
    """Jalur sebenarnya (setelah symlink/junction diselesaikan) tetap di dalam ``root``. Dipakai saat menelusuri isi folder yang diizinkan."""
    try:
        base = os.path.realpath(root)
        return os.path.commonpath([os.path.realpath(path), base]) == base
    except ValueError:  # beda drive
        return False


def resolve_cwd(path: str) -> Path:
    """Folder kerja untuk shell: harus folder yang ada di dalam folder ``readwrite`` atau folder kerja percakapan.

    ``path`` kosong = folder kerja percakapan giliran ini (3.3); tanpa itu dan tanpa folder izin readwrite: ``PermissionDenied``.
    """
    if not isinstance(path, str) or not path.strip():
        import run_context
        from store import chat_data

        cid = run_context.current().conversation_id
        path = (chat_data.get_work_folder(cid) if cid else None) or ""
        if not path:
            raise PermissionDenied("Pilih folder kerja dulu.")
    resolved = resolve_path(path, "readwrite")
    if not resolved.is_dir():
        raise PermissionDenied("Folder kerja tidak ada.")
    return resolved
