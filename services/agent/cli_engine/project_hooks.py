"""Pemeriksa settings proyek sebelum tool bawaan mesin CLI boleh jalan (37.3, ADR CLI keputusan 16).

CLI memuat hook proyek hanya dari dua berkas di ``<cwd>/.claude``. Daftar izin, bukan daftar larangan: ``env``, ``apiKeyHelper``,
plugin, dan kunci baru juga bisa menjalankan perintah. Apa pun yang tidak bisa dibaca atau diurai adalah temuan.

Berkas petunjuk (``CLAUDE.md``, ``AGENTS.md``, rules) bisa memuat berkas lain lewat ``@`` tanpa hook dan tanpa kartu. Isinya tidak
diperiksa: KEBERADAANNYA saja sudah temuan, dan folder yang dipercaya dimuat CLI sepenuhnya (keputusan pemilik 2026-12-24).

Pemilik boleh mempercayai satu folder untuk satu sidik (jalur folder + berkas settings) (``store.app_settings.trust_folder``); temuan settings hanya bisa
dipercaya bila isinya terbaca utuh.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
from contextlib import suppress
from typing import Any, Optional

FILES = ("settings.json", "settings.local.json")
MAX_BYTES = 1_000_000
MAX_SHOWN_CHARS = 100_000  # per berkas; lebih dari ini dipotong di layar percaya, jadi tidak bisa dipercaya
MASK = "***"
MAX_RULES = 20  # berkas rules yang disebut satu per satu di layar percaya
MAX_LISTED_RULES = 1000  # berkas dan folder rules yang ditelusuri; sesudah ini sisanya tidak dihitung lagi
_COMMAND_LIKE = re.compile(r"[\s|;&<>`]|\$\(")  # spasi putih apa pun, rantai, pengalihan, substitusi
_ALWAYS_SECRET = re.compile(r"HEADERS|COOKIE|BEARER|AUTH", re.IGNORECASE)
_SECRET_NAME = re.compile(r"KEY|TOKEN|SECRET|PASSW|PASSPHRASE|PWD|AUTH|CREDENTIAL|COOKIE|BEARER|HEADERS|_PAT$", re.IGNORECASE)
_USERINFO = re.compile(r"""(?<=://)[^/?#\\\s"']*@""")
_BARE_USERINFO = re.compile(r"""^[^/?#\\\s"'@:]*:[^/?#\\\s"']*@""")  # proxy tanpa skema: ``nama:sandi@host``
_ORIGIN = re.compile(r"^([A-Za-z][A-Za-z0-9+.-]*://)(?:[^/?#\\\s]*@)?((?:\[[0-9A-Fa-f:.]+\]|[^/?#\\\s@:\[]+)(?::\d+)?)(?=[/?#\\]|$)")
INSTRUCTION = "instructions: "  # awalan temuan berkas petunjuk
WRITE_REFUSAL = "the agent may not change .claude settings files, because they can run commands."
# shortcut: pencocokan teks, ``cd .claude`` atau jalur rakitan lolos; penjaga sebenarnya pemeriksaan sebelum tiap alat dan hook ``ConfigChange``.
_TRUSTABLE = re.compile(r"\.claude/settings(\.local)?\.json: (hook|setting) |" + INSTRUCTION)
_IN_COMMAND = re.compile(r"\.claude[. ]*(::\$index_allocation)?/+(\./+)*settings[^/\s;|&<>]*\.json", re.IGNORECASE)


def is_settings_file(path: str) -> bool:
    """``.claude/settings*.json`` dalam ejaan apa pun yang dibuka Windows sebagai berkas itu (titik/spasi di akhir, aliran ``:``)."""
    parts = [part.split(":")[0].rstrip(". ").lower() for part in os.path.normpath(path).replace("\\", "/").split("/")]
    return len(parts) > 1 and parts[-2] == ".claude" and parts[-1].startswith("settings") and parts[-1].endswith(".json")


def in_command(command: str) -> bool:
    return bool(_IN_COMMAND.search(re.sub(r"[\"'`^]", "", command).replace("\\", "/")))


def find(cwd: Optional[str]) -> tuple[list[str], str]:
    """``(temuan, sha256)``. Temuan kosong = bersih. Sidik mengikuti jalur folder dan isi kedua berkas (untuk "percaya per folder")."""
    return inspect(cwd)[:2]


def inspect(cwd: Optional[str]) -> tuple[list[str], str, list[tuple[str, bytes]]]:
    """``find`` plus byte yang dinilai: layar percaya harus menampilkan isi yang sama dengan yang disidik (satu kali baca)."""
    digest = hashlib.sha256()
    findings: list[str] = []
    files: list[tuple[str, bytes]] = []
    if not cwd or not os.path.isdir(cwd):
        return ["no work folder to check"], digest.hexdigest(), files
    digest.update(_canon(cwd).encode("utf-8", "surrogatepass") + b"\0")  # sidik folder lain tidak boleh cocok
    for name in FILES:
        label = f".claude/{name}"
        try:
            with open(os.path.join(cwd, ".claude", name), "rb") as handle:
                raw = handle.read(MAX_BYTES + 1)
        except FileNotFoundError:
            digest.update(f"{name}:absent;".encode())
            continue
        except OSError:
            digest.update(f"{name}:unreadable;".encode())
            findings.append(f"{label}: cannot be read")
            continue
        digest.update(f"{name}:{len(raw)};".encode() + raw)
        files.append((label, raw))
        findings.extend(f"{label}: {reason}" for reason in _reasons(raw))
    if findings:  # ada yang akan dipercaya: semuanya harus bisa dibaca pemilik di layar percaya
        findings += view(files)[3]
    findings += [INSTRUCTION + label for label in instruction_files(cwd)]
    return findings, digest.hexdigest(), files


def trustable(findings: list[str]) -> bool:
    """Ada yang bisa dipercaya: settings yang tak terbaca, terlalu besar, atau bukan objek JSON tidak pernah bisa."""
    return bool(findings) and all(_TRUSTABLE.match(item) for item in findings)


def is_trusted(cwd: str, findings: list[str], sha256: str) -> bool:
    try:
        from store import app_settings, audit

        return trustable(findings) and app_settings.trusted_folders().get(audit.normalize(cwd)) == sha256
    except Exception:  # noqa: BLE001 - DB gagal = belum dipercaya
        return False


def loads_trusted(cwd: Optional[str]) -> bool:
    """CLI memuat petunjuk atau settings proyek karena foldernya dipercaya (folder bersih tidak termasuk)."""
    findings, sha256 = find(cwd)
    return bool(findings) and is_trusted(cwd, findings, sha256)


def blocked(cwd: Optional[str]) -> Optional[str]:
    """Satu-satunya keputusan "tool bawaan tidak boleh jalan di folder ini": alasan, atau ``None``."""
    findings, sha256 = find(cwd)
    if not findings or is_trusted(cwd, findings, sha256):
        return None
    if not trustable(findings):
        what = "the project folder is not safe to load"
    elif all(item.startswith(INSTRUCTION) for item in findings):
        what = "the project instruction files can load other files"
    else:
        what = "the project settings can run commands"
    return f"{what} ({'; '.join(findings[:3])})"


def _entries(folder: str, names: tuple[str, ...]) -> Optional[list[str]]:
    """Nama di ``folder`` yang cocok tanpa beda huruf; ``None`` = folder tidak bisa dibaca."""
    try:
        return sorted(name for name in os.listdir(folder) if name.lower() in names)
    except (FileNotFoundError, NotADirectoryError):
        return []
    except OSError:
        return None


def _canon(path: str) -> str:
    return os.path.normcase(os.path.realpath(path))


def _chain(path: str) -> dict[str, None]:
    """``path`` dan semua induknya, lewat jalur tertulis dan jalur aslinya."""
    folders: dict[str, None] = {}
    for folder in (os.path.abspath(path), os.path.realpath(path)):
        while folder not in folders:
            folders[folder] = None
            folder = os.path.dirname(folder)
    return folders


def instruction_files(cwd: str) -> list[str]:
    """Berkas petunjuk yang akan dimuat CLI dari ``cwd`` dan induknya, relatif ke ``cwd``. Folder tak terbaca = dianggap ada.

    Yang tepat di folder profil pengguna atau di atasnya milik pemilik sendiri: tidak dihitung, kecuali folder kerjanya folder itu.
    """
    profile = os.path.expanduser("~")
    home = _canon(profile)
    owners = {_canon(folder) for folder in _chain(profile)} - {_canon(cwd)}
    folders = [folder for folder in _chain(cwd) if _canon(folder) not in owners]
    found: dict[str, str] = {}

    def add(path: str, suffix: str = "") -> None:
        try:
            label = os.path.relpath(path, cwd).replace("\\", "/")
        except ValueError:  # beda drive
            label = path.replace("\\", "/")
        found.setdefault(_canon(path), (label + suffix).encode("utf-8", "backslashreplace").decode())

    for folder in folders:
        names = _entries(folder, ("claude.md", "claude.local.md", "agents.md", ".claude"))
        if names is None:
            add(folder, "/ (can't be read)")
            continue
        for name in names:
            path = os.path.join(folder, name)
            if name.lower() != ".claude":
                add(path)
                continue
            if _canon(folder) == home:  # ``~/.claude`` memori pemilik: dimuat sumber "user" apa pun putusan di sini
                continue
            inside = _entries(path, ("claude.md", "agents.md", "rules"))
            if inside is None:
                add(path, "/ (can't be read)")
            for item in inside or []:
                add(os.path.join(path, item), "/" if item.lower() == "rules" else "")
    return list(found.values())


def shown_instructions(cwd: str, labels: list[str]) -> list[str]:
    """``labels`` untuk layar percaya: folder ``rules/`` diganti daftar berkas ``.md``-nya (yang dimuat CLI), paling banyak 20."""
    shown: list[str] = []
    for label in labels:
        names: list[str] = []
        cut = False
        walked: set[str] = set()
        if label.lower().endswith(".claude/rules/"):
            top = os.path.join(cwd, label)
            for visited, (folder, subfolders, files) in enumerate(os.walk(top), 1):
                real = _canon(folder)
                if real in walked:  # junction ke folder yang sudah ditelusuri (bisa berputar): jangan diulang
                    subfolders.clear()
                    files = []
                walked.add(real)
                subfolders.sort()
                names += [label + os.path.relpath(os.path.join(folder, name), top).replace("\\", "/")
                          for name in sorted(files) if name.lower().endswith(".md")]
                # junction bisa membuat pohonnya sangat besar: berhenti di sini
                if len(names) > MAX_LISTED_RULES or visited >= MAX_LISTED_RULES:
                    cut = True
                    break
        more = len(names) - MAX_RULES
        shown += [name.encode("utf-8", "backslashreplace").decode() for name in names[:MAX_RULES]] or [label]
        if more > 0:
            shown.append(f"{label} ({'more than ' if cut else ''}{min(more, MAX_LISTED_RULES - MAX_RULES)} more file{'s' if more > 1 else ''})")
        elif cut and names:  # batas folder tercapai sebelum berkasnya habis
            shown.append(f"{label} (not every file is listed)")
    return shown


def _text(value: Any) -> str:
    return value if isinstance(value, str) else json.dumps(value, ensure_ascii=False)


def _is_secret(name: str, value: str) -> bool:
    if name.upper().endswith("TOKENS") and value.isdigit():  # batas jumlah token, bukan token
        return False
    if _ALWAYS_SECRET.search(name):  # header dan cookie memuat spasi: bentuk nilainya tidak membuka token
        return True
    # Nilai yang bisa dijalankan (``eval "$EVAL_KEY"``) harus terbaca pemilik di layar percaya.
    value = value.strip()  # baris baru di ujung token bukan tanda perintah
    if _COMMAND_LIKE.search(value) or "$" in value:
        return False
    return bool(_SECRET_NAME.search(name))


def _env_value(name: str, value: Any) -> str:
    """Nilai yang boleh tampil: rahasia menurut nama disamarkan (URL: tujuannya tetap terlihat), userinfo URL selalu disamarkan."""
    text = _text(value)
    if _is_secret(name, text):
        origin = _ORIGIN.match(text.strip())
        return f"{origin[1]}{origin[2]}/{MASK}" if origin else MASK
    return _BARE_USERINFO.sub(f"{MASK}@", _USERINFO.sub(f"{MASK}@", text))


def _collect_secrets(value: Any, found: set[str]) -> None:
    """Nilai rahasia dari setiap kunci ``env`` di kedalaman mana pun, supaya salinannya di tempat lain ikut disamarkan."""
    for key, item in value.items() if isinstance(value, dict) else enumerate(value) if isinstance(value, list) else ():
        if key == "env" and isinstance(item, dict):
            for name, raw in item.items():
                text = _text(raw)
                userinfo = [match[0][:-1] for pattern in (_USERINFO, _BARE_USERINFO) for match in pattern.finditer(text)]
                found.update(userinfo + [part.partition(":")[2] for part in userinfo] + ([text, text.strip()] if _is_secret(name, text) else []))
        _collect_secrets(item, found)


def _masked(value: Any, secrets: list[str], env: list[dict], label: str, problems: set[str]) -> Any:
    """Salinan untuk layar. Apa pun yang tersembunyi di luar slot ``env`` dicatat: perintah yang tidak tampil utuh tidak bisa dipercaya."""
    if isinstance(value, str):
        text = value
        for secret in secrets:
            text = text.replace(secret, MASK)
        text = _USERINFO.sub(f"{MASK}@", text)
        if text != value:
            problems.add("hides a secret value outside env, so it can't be shown in full")
        return text
    if isinstance(value, list):
        return [_masked(item, secrets, env, label, problems) for item in value]
    if not isinstance(value, dict):
        return value
    out = {}
    for key, item in value.items():
        if key != "env":
            out[_masked(key, secrets, env, label, problems)] = _masked(item, secrets, env, label, problems)
        elif isinstance(item, dict):
            out[key] = {}
            for name, raw in item.items():
                shown = _env_value(name, raw)
                if not _is_secret(name, _text(raw)):
                    shown = _masked(shown, secrets, env, label, problems)
                out[key][name] = shown
                env.append({"file": label, "name": name, "value": shown})
        else:
            problems.add("env is not a set of names and values")
            out[key] = MASK
    return out


def _strings(value: Any):
    """Setiap teks di dalam ``value``; nama kunci tidak ikut."""
    if isinstance(value, str):
        yield value
    for item in value.values() if isinstance(value, dict) else value if isinstance(value, list) else ():
        yield from _strings(item)


def _used_hidden(data: dict, everything: str) -> list[str]:
    """Nama ``env`` yang dirujuk setelan mana pun padahal nilainya disamarkan: yang akan jalan tidak terbaca pemilik.

    shortcut: rujukan dicari sebagai kata (``$X``, ``%x%``, ``printenv X``); nama yang dirakit saat jalan tidak terlihat.
    """
    found: list[str] = []
    for key, item in data.items():
        if key == "env" and isinstance(item, dict):
            found += [name for name, raw in item.items() if _env_value(name, raw) != _text(raw)
                      and re.search(rf"(?<![A-Za-z0-9_]){re.escape(name)}(?![A-Za-z0-9_])", everything, re.IGNORECASE)]
        elif isinstance(item, dict):
            found += _used_hidden(item, everything)
    return found


def _items(label: str, data: dict) -> list[dict]:
    """Satu baris per hal yang bisa jalan: kapan (event hook) dan perintahnya. Bentuk yang tidak dikenal ditampilkan utuh, tidak dibuang."""
    found: list[dict] = []
    for key, value in data.items():
        if key in ("$schema", "env") or (key == "hooks" and value == {}):
            continue
        if key != "hooks" or not isinstance(value, dict):
            found.append({"file": label, "kind": "setting", "name": key, "matcher": None, "command": _text(value)})
            continue
        for event, groups in value.items():
            for group in groups if isinstance(groups, list) else [groups]:
                hooks = group.get("hooks") if isinstance(group, dict) else None
                matcher = _text(group["matcher"]) if isinstance(group, dict) and group.get("matcher") else None
                for hook in hooks if isinstance(hooks, list) and hooks else [group]:
                    if isinstance(hook, dict):  # ``args`` dan lainnya ikut bila ada: yang tampil = yang jalan
                        main = next((hook[name] for name in ("command", "url", "prompt") if name in hook), None)
                        command = _text(main) if main is not None and set(hook) <= {"type", "command", "url", "prompt", "timeout"} else _text(hook)
                    else:
                        command = _text(hook)
                    found.append({"file": label, "kind": "hook", "name": event, "matcher": matcher, "command": command})
    return found


def view(files: list[tuple[str, bytes]]) -> tuple[list[dict], list[dict], list[dict], list[str]]:
    """``(berkas, items, env, temuan)`` untuk layar percaya. Temuan di sini = isinya tidak bisa ditampilkan seluruhnya."""
    parsed: list[tuple[str, Optional[dict]]] = []
    found: set[str] = set()
    for label, raw in files:
        try:
            data = json.loads(raw.decode("utf-8-sig")) if len(raw) <= MAX_BYTES else None
            data = data if isinstance(data, dict) else None
            _collect_secrets(data, found)
        except (ValueError, RecursionError):  # tidak bisa diurai = tidak bisa disamarkan: isinya tidak dikirim
            data = None
        parsed.append((label, data))
    secrets = sorted((item for item in found if len(item) >= 4), key=len, reverse=True)
    everything = "\n"
    with suppress(RecursionError):  # terlalu dalam: ``_masked`` di bawah juga gagal, jadi tidak bisa dipercaya
        everything = "\n".join(text for _, data in parsed if data for text in _strings(data))
    shown: list[dict] = []
    items: list[dict] = []
    env: list[dict] = []
    findings: list[str] = []
    for label, data in parsed:
        problems: set[str] = set()
        text = None
        if data is not None:
            try:
                masked = _masked(data, secrets, env, label, problems)
                # Ditulis ulang dari nilai yang berlaku (kunci ganda: yang terakhir), supaya nilai ``env`` yang tertimpa tidak ikut terkirim.
                text = json.dumps(masked, indent=2, ensure_ascii=False)
                text.encode("utf-8")  # surrogate tunggal tidak bisa dikirim
                items += _items(label, masked)
                problems.update(f"{name[:100]} is used by another setting, but its value holds a secret, so it can't be shown"
                                .encode("utf-8", "backslashreplace").decode() for name in _used_hidden(data, everything))
            except (UnicodeError, RecursionError):
                text = None
                problems.add("contains text that can't be shown")
                env = [item for item in env if item["file"] != label]
        cut = text is not None and len(text) > MAX_SHOWN_CHARS
        if cut:
            problems.add(f"too long to show in full (more than {MAX_SHOWN_CHARS:,} characters)")
        shown.append({"name": label, "content": None if text is None else text[:MAX_SHOWN_CHARS], "truncated": cut, "readable": text is not None})
        findings += [f"{label}: {problem}" for problem in sorted(problems)]
    return shown, items, env, findings


def _reasons(raw: bytes) -> list[str]:
    if len(raw) > MAX_BYTES:
        return ["file is too large to check"]
    try:
        data = json.loads(raw.decode("utf-8-sig"))
    except (ValueError, RecursionError):
        return ["not valid JSON"]
    if not isinstance(data, dict):
        return ["not a JSON object"]
    reasons = []
    for key, value in data.items():
        if key in ("$schema", "permissions") or (key == "hooks" and value == {}):
            continue
        if key == "hooks" and isinstance(value, dict):
            reasons.extend(f"hook {event}"[:120] for event in value)
        else:
            reasons.append(f"setting {key}"[:120])
    return [reason.encode("utf-8", "backslashreplace").decode() for reason in reasons]
