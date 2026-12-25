"""Pewarisan kebijakan Global -> Team -> Bot (Fase 35.2, ADR §18.5 & §18.10).

Satu sumber kebenaran untuk menghitung ``EffectiveBotPolicy`` per giliran bot dengan dua invarian keras:

* **Fail-closed:** bila ``bot_id`` diberikan namun bot tidak ada, diarsipkan, ``team_id`` tidak cocok dengan
  ``bots.team_id``, Team tidak ada/diarsipkan, atau ``inherit_global`` bernilai benar, ``resolve()`` melempar
  ``BotPolicyError`` (siap dipetakan ke 403/404) dan **tidak pernah** jatuh kembali ke izin global.
* **Monotonic narrowing:** bot tidak pernah bisa memperluas tools, skills, MCP, folder, mode izin, atau batas
  belanja melampaui batas Team maupun global. ``inherit_global = 0`` (KP-6) wajib: daftar kosong berarti nol akses.

Chat biasa (``bot_id is None``) mengembalikan ``None`` agar jalur kebijakan global Works lama tetap tidak berubah.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable, Mapping, Optional

import run_context
from store import audit, bot_teams, bots, usage_calls
from work_mode import FULL_ACCESS_CHANNELS

WORK_MODE_ORDER: dict[str, int] = {
    "plan": 0,
    "manual": 1,
    "auto": 2,
    "full_access": 3,
}
OWNER_CHAT_TRIGGERS = frozenset({"chat", "owner_chat"})
MCP_META_TOOLS = frozenset({"tool_search", "tool_describe", "dispatch_action"})
SKILL_SCOPED_TOOLS = frozenset({"use_skill", "run_skill_script"})


class BotPolicyError(Exception):
    """Galat kebijakan terstruktur dengan kode dan status HTTP (siap dipetakan ke 400/403/404)."""

    def __init__(self, code: str, message: str, status_code: int = 403) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


@dataclass(frozen=True)
class FieldPolicy:
    """Metadata per-field untuk UI/audit: ``inherited``, ``overridden``, atau ``global_default``."""

    value: Any
    source: str
    team_value: Any
    bot_override: Any = None
    clamped: bool = False
    dropped: tuple[str, ...] = ()

    def to_dict(self) -> dict[str, Any]:
        return {
            "value": self.value,
            "source": self.source,
            "team_value": self.team_value,
            "bot_override": self.bot_override,
            "clamped": self.clamped,
            "dropped": list(self.dropped),
        }


@dataclass(frozen=True)
class FolderGrant:
    """Folder efektif yang boleh diakses bot setelah pemotongan global -> Team -> bot."""

    path: str
    access: str  # "read" | "readwrite"
    raw: str


@dataclass(frozen=True)
class BudgetLayer:
    scope: str  # "global" | "team" | "bot"
    spent_usd: float
    limit_usd: Optional[float]
    exceeded: bool

    def to_dict(self) -> dict[str, Any]:
        return {
            "scope": self.scope,
            "spent_usd": self.spent_usd,
            "limit_usd": self.limit_usd,
            "exceeded": self.exceeded,
        }


@dataclass(frozen=True)
class BudgetCheck:
    exceeded: bool
    reason: Optional[str]
    layers: tuple[BudgetLayer, ...]


@dataclass(frozen=True)
class BossAutonomy:
    """Matriks otonomi oper tugas Boss per mode izin efektif (TB-13, siap Fase 39.5c)."""

    work_mode: str
    mode: str  # "auto_dispatch_full" | "auto_dispatch_guarded" | "approval_per_dispatch"
    auto_dispatch: bool
    require_dispatch_approval: bool
    require_risky_action_approval: bool

    def to_dict(self) -> dict[str, Any]:
        return {
            "work_mode": self.work_mode,
            "mode": self.mode,
            "auto_dispatch": self.auto_dispatch,
            "require_dispatch_approval": self.require_dispatch_approval,
            "require_risky_action_approval": self.require_risky_action_approval,
        }


@dataclass(frozen=True)
class EffectiveBotPolicy:
    """Hasil resolusi kebijakan final untuk satu giliran bot."""

    team_id: str
    bot_id: str
    channel: str
    is_boss: bool
    allowed_tools: frozenset[str]
    allowed_skills: frozenset[str]
    allowed_mcp: frozenset[str]
    folder_grants: tuple[FolderGrant, ...]
    work_mode: str
    engine: str
    model: Optional[str]
    model_fallback_to_routing: bool
    style: str
    global_max_usd_per_month: Optional[float]
    team_max_usd_per_month: Optional[float]
    bot_max_usd_per_month: Optional[float]
    fields: Mapping[str, FieldPolicy]
    inherit_global: bool = False

    @property
    def allowed_folders(self) -> tuple[str, ...]:
        return tuple(grant.path for grant in self.folder_grants)

    @property
    def is_full_access(self) -> bool:
        # Giliran webhook yang dilanjutkan dari kartu berjalan di kanal ``desktop``: taint-nya tetap menutup Full access.
        return self.work_mode == "full_access" and self.channel in FULL_ACCESS_CHANNELS and run_context.tainted_by() != run_context.WEBHOOK_TAINT

    def allows_tool(self, name: str) -> bool:
        # propose_bot_config hanya menulis usulan pending untuk bot ini sendiri (35.6e): tidak bergantung allowlist; ketersediaannya disaring bot_kickoff.available()
        return isinstance(name, str) and (name in self.allowed_tools or name in ("propose_bot_config", "bot_item"))

    def allows_skill(self, name: str) -> bool:
        return isinstance(name, str) and name in self.allowed_skills

    def allows_mcp(self, server_id: Optional[str] = None, declared_name: Optional[str] = None) -> bool:
        if not self.allowed_mcp:
            return False
        if declared_name and declared_name in self.allowed_mcp:
            return True
        if server_id and server_id in self.allowed_mcp:
            return True
        return False

    def allows_declared_tool(self, declared_name: str, *, mcp_server_for_tool: Optional[dict[str, str]] = None) -> bool:
        """Periksa apakah deklarasi tool (bawaan atau MCP) boleh ditawarkan ke model."""
        if not isinstance(declared_name, str) or not declared_name:
            return False
        if declared_name in MCP_META_TOOLS:
            return bool(self.allowed_mcp)
        server_map = mcp_server_for_tool if mcp_server_for_tool is not None else _mcp_tool_server_map()
        if declared_name in server_map:
            return self.allows_mcp(server_id=server_map[declared_name], declared_name=declared_name)
        return self.allows_tool(declared_name)

    def allows_path(self, path: str, access: str = "read") -> tuple[bool, str]:
        """Periksa jalur terhadap ``folder_grants``, traversal, ``forbidden_reason``, dan ``is_protected``."""
        import permissions

        if not isinstance(path, str) or not path.strip() or "\x00" in path:
            return False, "Invalid path."
        if _has_traversal_segment(path):
            return False, "Path traversal segment ('..') is not allowed."
        canonical = audit.normalize(path)
        forbidden = permissions.forbidden_reason(canonical)
        if forbidden:
            return False, forbidden
        if access == "readwrite" and permissions.is_protected(canonical):
            return False, "Protected path: cannot be modified by agent."
        for grant in self.folder_grants:
            if not permissions._is_within(canonical, grant.path):
                continue
            if access == "readwrite" and grant.access != "readwrite":
                continue
            return True, ""
        return False, "Path is outside the bot's allowed folders."

    def resolve_path(self, path: str, access: str = "read") -> Path:
        """Resolusi path ketat khusus bot: tanpa jalan pintas outside-folder/session/grant_once."""
        import permissions

        ok, reason = self.allows_path(path, access)
        if not ok:
            raise permissions.PermissionDenied(reason)
        return Path(os.path.realpath(os.path.abspath(os.path.expanduser(path))))

    def restrictions(self, tool: str, args: dict[str, Any]) -> Any:
        """Blocklist keras dan aturan deny global tetap berlaku mutlak, termasuk saat ``full_access``."""
        import approval_policy

        return approval_policy.restrictions(tool, args)

    def evaluate_tool_approval(self, tool: str, args: dict[str, Any], conversation_id: Optional[str] = None) -> Any:
        """Evaluasi izin tool berefek samping: larangan keras -> whitelist bot -> aturan global."""
        import approval_policy

        restricted = approval_policy.restrictions(tool, args)
        if restricted is not None:
            return restricted
        if tool == "mcp_call":
            server_id = str((args or {}).get("server") or "")
            inner_tool = str((args or {}).get("tool") or "")
            declared = _declared_mcp_name(server_id, inner_tool)
            if not self.allows_mcp(server_id=server_id, declared_name=declared):
                return approval_policy.Verdict("deny", "Denied by bot policy: MCP tool is not allowed.")
        elif not self.allows_tool(tool):
            return approval_policy.Verdict("deny", f"Denied by bot policy: tool '{tool}' is not allowed.")
        return approval_policy.evaluate(tool, args, conversation_id)

    def to_metadata(self) -> dict[str, Any]:
        """Ringkasan serializable untuk UI/API (metadata ``inherited`` vs ``overridden`` + nilai Team)."""
        return {
            "team_id": self.team_id,
            "bot_id": self.bot_id,
            "channel": self.channel,
            "is_boss": self.is_boss,
            "inherit_global": False,
            "work_mode": self.work_mode,
            "engine": self.engine,
            "model": self.model,
            "model_fallback_to_routing": self.model_fallback_to_routing,
            "style": self.style,
            "allowed_tools": sorted(self.allowed_tools),
            "allowed_skills": sorted(self.allowed_skills),
            "allowed_mcp": sorted(self.allowed_mcp),
            "allowed_folders": [{"path": g.path, "access": g.access} for g in self.folder_grants],
            "fields": {key: field.to_dict() for key, field in self.fields.items()},
        }


# --- utilitas internal ---------------------------------------------------------------------------------------------


def active_policy() -> Optional[EffectiveBotPolicy]:
    """Kebijakan bot yang terpasang di ``run_context`` giliran ini, atau ``None`` untuk chat biasa."""
    policy = run_context.current().bot_policy
    return policy if isinstance(policy, EffectiveBotPolicy) else None


def _has_traversal_segment(raw_path: str) -> bool:
    parts = raw_path.replace("\\", "/").split("/")
    return ".." in parts


def _normalize_channel(channel: Optional[str]) -> str:
    raw = channel if channel is not None else run_context.current().channel
    return (raw or "desktop").strip().lower() or "desktop"


def validate_work_mode_change(mode: str, channel: Optional[str] = None) -> str:
    """Tolak eskalasi ``full_access`` dari kanal remote (403) dan tolak mode tak dikenal (400)."""
    if not isinstance(mode, str) or mode not in WORK_MODE_ORDER:
        raise BotPolicyError("invalid_work_mode", f"Unknown work mode: {mode!r}.", status_code=400)
    ch = _normalize_channel(channel)
    if mode == "full_access" and ch != "desktop":
        raise BotPolicyError(
            "remote_full_access_forbidden",
            "full_access cannot be enabled from a remote channel. Use the desktop app.",
            status_code=403,
        )
    return mode


def _clean_positive_limit(value: Any) -> Optional[float]:
    if isinstance(value, (int, float)) and not isinstance(value, bool) and value > 0:
        return float(value)
    return None


def _mcp_tool_server_map() -> dict[str, str]:
    try:
        import mcp_manager

        mapping: dict[str, str] = {}
        for declared in mcp_manager.manager.tool_names():
            if declared in MCP_META_TOOLS:
                continue
            info = mcp_manager.manager.classify(declared)
            if info and info.get("server"):
                mapping[declared] = str(info["server"])
        return mapping
    except Exception:  # noqa: BLE001 - gagal baca MCP gagal tertutup (tanpa peta server)
        return {}


def _declared_mcp_name(server_id: str, tool_name: str) -> Optional[str]:
    if not server_id or not tool_name:
        return None
    try:
        import mcp_manager

        for declared in mcp_manager.manager.tools_of(server_id):
            info = mcp_manager.manager.classify(declared)
            if info and info.get("tool") == tool_name:
                return declared
    except Exception:  # noqa: BLE001
        return None
    return None


def global_enabled_tools() -> frozenset[str]:
    """Himpunan tool yang aktif secara global di instalasi Works saat ini."""
    import subagents
    import tool_registry
    import tools_browser
    import tools_capabilities
    import tools_coding_agent
    import tools_execute_code
    import tools_local
    import tools_memory
    import tools_plugins
    import tools_skills
    import tools_subagent_profiles
    import tools_vault

    enabled: set[str] = {
        "web_search",
        "calculate",
        "ask_user_question",
        "todo",
        "schedule_manage",
        "send_message",
        "request_secret",
        "request_connection",
        "open_file",
        "define_calculation",
        "propose_plan",
        "send_to_main",
        "list_personal_reminders",
        "get_personal_reminder",
        "create_personal_reminder",
        "update_personal_reminder",
        "complete_personal_reminder",
        "delete_personal_reminder",
        *tool_registry.RENDER_TOOL_NAMES,
    }
    if tools_local.local_tools_available():
        enabled |= tools_local.LOCAL_TOOL_NAMES
    if tools_memory.memory_tools_enabled():
        enabled |= tools_memory.MEMORY_TOOL_NAMES
    if tools_skills.skill_tools_enabled():
        enabled |= tools_skills.SKILL_TOOL_NAMES
    if subagents.delegate_tool() is not None:
        enabled.add("delegate")
    if tools_coding_agent.available():
        enabled |= tools_coding_agent.CODING_AGENT_TOOL_NAMES
    if tools_vault.available():
        enabled |= tools_vault.VAULT_TOOL_NAMES
    if tools_execute_code.available():
        enabled |= tools_execute_code.EXECUTE_CODE_TOOL_NAMES
    if tools_plugins.available():
        enabled |= tools_plugins.PLUGINS_TOOL_NAMES
    if tools_subagent_profiles.available():
        enabled |= tools_subagent_profiles.PROPOSE_SUBAGENT_PROFILE_TOOL_NAMES
    if tools_capabilities.available():
        enabled |= tools_capabilities.CAPABILITIES_TOOL_NAMES
    if tools_browser.available():
        enabled |= tools_browser.BROWSER_TOOL_NAMES
    return frozenset(enabled)


def global_enabled_skills() -> frozenset[str]:
    """Nama skill yang aktif, utuh, dan prasyaratnya terpenuhi di Works."""
    try:
        import skills_store

        return frozenset(row["name"] for row in skills_store.model_visible_skills() if row.get("name"))
    except Exception:  # noqa: BLE001 - gagal baca skill gagal tertutup
        return frozenset()


def global_enabled_mcp() -> frozenset[str]:
    """Server ID MCP yang tersambung/aktif serta nama deklarasi tool-nya."""
    try:
        import mcp_manager

        enabled: set[str] = set()
        for row in mcp_manager.manager.status():
            if row.get("connected") and row.get("id"):
                sid = str(row["id"])
                enabled.add(sid)
                enabled.update(mcp_manager.manager.tools_of(sid))
        return frozenset(enabled)
    except Exception:  # noqa: BLE001 - gagal baca MCP gagal tertutup
        return frozenset()


def _model_is_selectable(model_id: str) -> bool:
    import provider_router

    try:
        return bool(provider_router.is_selectable(model_id))
    except Exception:  # noqa: BLE001 - gagal baca registry -> jatuh ke role routing global
        return False


def _narrow_set(
    *,
    global_set: frozenset[str],
    team_values: list[str],
    bot_override: Optional[list[str]],
    mcp_tool_to_server: Optional[dict[str, str]] = None,
) -> tuple[frozenset[str], FieldPolicy]:
    def _allowed_by(entry: str, parent: frozenset[str]) -> bool:
        if entry in parent:
            return True
        if mcp_tool_to_server is not None:
            server_id = mcp_tool_to_server.get(entry)
            if server_id and server_id in parent:
                return True
        return False

    team_clean = [item.strip() for item in team_values if isinstance(item, str) and item.strip()]
    team_dropped: list[str] = []
    team_effective_set: set[str] = set()
    for item in team_clean:
        if _allowed_by(item, global_set):
            team_effective_set.add(item)
        else:
            team_dropped.append(item)
    team_effective = frozenset(team_effective_set)

    if bot_override is None:
        return team_effective, FieldPolicy(
            value=sorted(team_effective),
            source="inherited",
            team_value=sorted(team_effective),
            bot_override=None,
            clamped=bool(team_dropped),
            dropped=tuple(sorted(set(team_dropped))),
        )

    bot_clean = [item.strip() for item in bot_override if isinstance(item, str) and item.strip()]
    bot_dropped: list[str] = list(team_dropped)
    effective_set: set[str] = set()
    for item in bot_clean:
        if _allowed_by(item, team_effective) and _allowed_by(item, global_set):
            effective_set.add(item)
        else:
            bot_dropped.append(item)
    effective = frozenset(effective_set)
    return effective, FieldPolicy(
        value=sorted(effective),
        source="overridden",
        team_value=sorted(team_effective),
        bot_override=list(bot_clean),
        clamped=bool(set(bot_clean) - effective),
        dropped=tuple(sorted(set(bot_dropped))),
    )


def _normalize_global_folders(raw_folders: Iterable[Any]) -> list[FolderGrant]:
    import permissions

    grants: dict[str, FolderGrant] = {}
    for entry in raw_folders:
        if isinstance(entry, Mapping):
            raw_path = str(entry.get("path") or "")
            access = "readwrite" if entry.get("access") == "readwrite" else "read"
        elif isinstance(entry, str):
            raw_path = entry
            access = "readwrite"
        else:
            continue
        if not raw_path.strip() or "\x00" in raw_path or _has_traversal_segment(raw_path):
            continue
        if not os.path.isabs(raw_path):
            continue
        canonical = audit.normalize(raw_path)
        if permissions.forbidden_reason(canonical) is not None or permissions.is_protected(canonical):
            continue
        existing = grants.get(canonical)
        if existing is None or (existing.access != "readwrite" and access == "readwrite"):
            grants[canonical] = FolderGrant(path=canonical, access=access, raw=raw_path)
    return list(grants.values())


def _narrow_folder_entry(raw_path: Any, parents: list[FolderGrant]) -> Optional[FolderGrant]:
    import permissions

    if not isinstance(raw_path, str) or not raw_path.strip() or "\x00" in raw_path:
        return None
    if _has_traversal_segment(raw_path):
        return None
    if not os.path.isabs(raw_path):
        return None
    canonical = audit.normalize(raw_path)
    if permissions.forbidden_reason(canonical) is not None or permissions.is_protected(canonical):
        return None
    best_access: Optional[str] = None
    for parent in parents:
        if not permissions._is_within(canonical, parent.path):
            continue
        if parent.access == "readwrite":
            best_access = "readwrite"
            break
        best_access = "read"
    if best_access is None:
        return None
    return FolderGrant(path=canonical, access=best_access, raw=raw_path)


def _narrow_folders(
    *,
    global_folders: Iterable[Any],
    team_folders: list[str],
    bot_override: Optional[list[str]],
) -> tuple[tuple[FolderGrant, ...], FieldPolicy]:
    global_grants = _normalize_global_folders(global_folders)
    team_grants_map: dict[str, FolderGrant] = {}
    team_dropped: list[str] = []
    for raw in team_folders:
        grant = _narrow_folder_entry(raw, global_grants)
        if grant is None:
            team_dropped.append(str(raw))
        else:
            existing = team_grants_map.get(grant.path)
            if existing is None or (existing.access != "readwrite" and grant.access == "readwrite"):
                team_grants_map[grant.path] = grant
    team_grants = tuple(sorted(team_grants_map.values(), key=lambda g: g.path))
    team_value = [g.path for g in team_grants]

    if bot_override is None:
        return team_grants, FieldPolicy(
            value=team_value,
            source="inherited",
            team_value=team_value,
            bot_override=None,
            clamped=bool(team_dropped),
            dropped=tuple(sorted(set(team_dropped))),
        )

    bot_grants_map: dict[str, FolderGrant] = {}
    bot_dropped: list[str] = list(team_dropped)
    bot_clamped = False
    for raw in bot_override:
        grant = _narrow_folder_entry(raw, list(team_grants))
        if grant is None:
            bot_dropped.append(str(raw))
            bot_clamped = True
        else:
            existing = bot_grants_map.get(grant.path)
            if existing is None or (existing.access != "readwrite" and grant.access == "readwrite"):
                bot_grants_map[grant.path] = grant
    final_grants = tuple(sorted(bot_grants_map.values(), key=lambda g: g.path))
    return final_grants, FieldPolicy(
        value=[g.path for g in final_grants],
        source="overridden",
        team_value=team_value,
        bot_override=list(bot_override),
        clamped=bot_clamped,
        dropped=tuple(sorted(set(bot_dropped))),
    )


def _narrow_work_mode(
    *,
    team_mode: str,
    bot_override: Optional[str],
    channel: str,
    global_work_mode: Optional[str],
    requested_work_mode: Optional[str],
) -> tuple[str, FieldPolicy]:
    import work_mode as work_mode_mod

    if requested_work_mode is not None:
        validate_work_mode_change(requested_work_mode, channel)

    if team_mode not in WORK_MODE_ORDER:
        raise BotPolicyError("invalid_work_mode", f"Unknown team work mode: {team_mode!r}.", status_code=400)
    if bot_override is not None and bot_override not in WORK_MODE_ORDER:
        raise BotPolicyError("invalid_work_mode", f"Unknown bot work mode override: {bot_override!r}.", status_code=400)

    dropped: list[str] = []
    team_effective = team_mode

    # Batas kanal: full_access hanya di kanal pemilik (bukan email/webhook); auto hanya di AUTO_CHANNELS.
    if team_effective == "full_access" and channel not in FULL_ACCESS_CHANNELS:
        dropped.append("team:full_access->manual(remote_channel)")
        team_effective = "manual"
    elif team_effective == "auto" and not work_mode_mod.allowed_for_channel("auto", channel):
        dropped.append(f"team:auto->manual(channel:{channel})")
        team_effective = "manual"

    # Batas global opsional (kecuali full_access eksplisit pemilik; ADR 31d).
    if global_work_mode is not None:
        if global_work_mode not in WORK_MODE_ORDER:
            raise BotPolicyError("invalid_work_mode", f"Unknown global work mode: {global_work_mode!r}.", status_code=400)
        if team_effective != "full_access" and WORK_MODE_ORDER[team_effective] > WORK_MODE_ORDER[global_work_mode]:
            dropped.append(f"team:{team_effective}->{global_work_mode}(global_cap)")
            team_effective = global_work_mode

    if bot_override is None:
        return team_effective, FieldPolicy(
            value=team_effective,
            source="inherited",
            team_value=team_effective,
            bot_override=None,
            clamped=bool(dropped),
            dropped=tuple(dropped),
        )

    bot_clamped = False
    if WORK_MODE_ORDER[bot_override] > WORK_MODE_ORDER[team_effective]:
        effective = team_effective
        bot_clamped = True
        dropped.append(f"bot:{bot_override}->{team_effective}(team_cap)")
    else:
        effective = bot_override

    return effective, FieldPolicy(
        value=effective,
        source="overridden",
        team_value=team_effective,
        bot_override=bot_override,
        clamped=bot_clamped or bool(dropped),
        dropped=tuple(dropped),
    )


def _resolve_budget_field(
    *,
    team_limit: Optional[float],
    bot_override: Optional[float],
) -> FieldPolicy:
    clean_team = _clean_positive_limit(team_limit)
    clean_bot = _clean_positive_limit(bot_override)
    if clean_bot is None:
        return FieldPolicy(
            value=clean_team,
            source="inherited" if clean_team is not None else "global_default",
            team_value=clean_team,
            bot_override=None,
            clamped=False,
        )
    if clean_team is not None and clean_bot > clean_team:
        return FieldPolicy(
            value=clean_team,
            source="overridden",
            team_value=clean_team,
            bot_override=clean_bot,
            clamped=True,
            dropped=(f"bot:{clean_bot}->{clean_team}(team_cap)",),
        )
    return FieldPolicy(
        value=clean_bot,
        source="overridden",
        team_value=clean_team,
        bot_override=clean_bot,
        clamped=False,
    )


def _resolve_simple_field(
    *,
    bot_override: Any,
    team_value: Any,
    global_default: Any,
) -> FieldPolicy:
    if bot_override is not None:
        return FieldPolicy(value=bot_override, source="overridden", team_value=team_value, bot_override=bot_override)
    if team_value is not None:
        return FieldPolicy(value=team_value, source="inherited", team_value=team_value, bot_override=None)
    return FieldPolicy(value=global_default, source="global_default", team_value=None, bot_override=None)


def team_ignored(team: Mapping[str, Any]) -> dict[str, list[str]]:
    """Entri tim yang tak berlaku karena di luar pengaturan global (dipakai Settings)."""
    out: dict[str, list[str]] = {}
    for key, global_set, server_map in (
        ("allowed_tools", global_enabled_tools(), None),
        ("allowed_skills", global_enabled_skills(), None),
        ("allowed_mcp", global_enabled_mcp(), _mcp_tool_server_map()),
    ):
        _, field = _narrow_set(
            global_set=global_set,
            team_values=list(team.get(key) or []),
            bot_override=None,
            mcp_tool_to_server=server_map,
        )
        out[key] = list(field.dropped)
    _, folders = _narrow_folders(
        global_folders=audit.list_folders(),
        team_folders=list(team.get("allowed_folders") or []),
        bot_override=None,
    )
    out["allowed_folders"] = list(folders.dropped)
    return out


# --- API publik ----------------------------------------------------------------------------------------------------


def resolve(
    team_id: Optional[str],
    bot_id: Optional[str],
    channel: Optional[str] = None,
    *,
    global_tools: Optional[Iterable[str]] = None,
    global_skills: Optional[Iterable[str]] = None,
    global_mcp: Optional[Iterable[str]] = None,
    global_folders: Optional[Iterable[Any]] = None,
    global_work_mode: Optional[str] = None,
    global_max_usd_per_month: Optional[float] = None,
    global_engine: str = "works",
    global_model: Optional[str] = None,
    global_style: Optional[str] = None,
    requested_work_mode: Optional[str] = None,
    mcp_tool_to_server: Optional[dict[str, str]] = None,
    model_selectable: Optional[Any] = None,
) -> Optional[EffectiveBotPolicy]:
    """Hitung ``EffectiveBotPolicy`` tunggal untuk bot; kembalikan ``None`` bila ``bot_id is None``."""
    if bot_id is None:
        return None
    if not isinstance(bot_id, str) or not bot_id.strip():
        raise BotPolicyError("bot_not_found", "Bot not found.", status_code=404)

    ch = _normalize_channel(channel)
    bot = bots.get_bot(bot_id)
    if bot is None:
        raise BotPolicyError("bot_not_found", "Bot not found.", status_code=404)
    if bot.get("archived"):
        raise BotPolicyError("bot_archived", "Bot is archived.", status_code=403)
    if bot.get("inherit_global"):
        raise BotPolicyError("inherit_global_forbidden", "Bots cannot inherit all global capabilities.", status_code=403)

    if team_id is not None and team_id != bot["team_id"]:
        raise BotPolicyError("bot_team_mismatch", "Bot does not belong to the requested team.", status_code=403)

    team = bot_teams.get_team(bot["team_id"])
    if team is None:
        raise BotPolicyError("team_not_found", "Team not found.", status_code=404)
    if team.get("archived"):
        raise BotPolicyError("team_archived", "Team is archived.", status_code=403)

    g_tools = frozenset(global_tools) if global_tools is not None else global_enabled_tools()
    g_skills = frozenset(global_skills) if global_skills is not None else global_enabled_skills()
    g_mcp = frozenset(global_mcp) if global_mcp is not None else global_enabled_mcp()
    g_folders = list(global_folders) if global_folders is not None else audit.list_folders()
    server_map = mcp_tool_to_server if mcp_tool_to_server is not None else _mcp_tool_server_map()

    eff_tools, tools_field = _narrow_set(
        global_set=g_tools,
        team_values=list(team.get("allowed_tools") or []),
        bot_override=bot.get("allowed_tools_override"),
    )
    eff_skills, skills_field = _narrow_set(
        global_set=g_skills,
        team_values=list(team.get("allowed_skills") or []),
        bot_override=bot.get("allowed_skills_override"),
    )
    eff_mcp, mcp_field = _narrow_set(
        global_set=g_mcp,
        team_values=list(team.get("allowed_mcp") or []),
        bot_override=bot.get("allowed_mcp_override"),
        mcp_tool_to_server=server_map,
    )
    eff_folders, folders_field = _narrow_folders(
        global_folders=g_folders,
        team_folders=list(team.get("allowed_folders") or []),
        bot_override=bot.get("allowed_folders_override"),
    )
    eff_work_mode, mode_field = _narrow_work_mode(
        team_mode=str(team.get("default_work_mode") or "manual"),
        bot_override=bot.get("work_mode_override"),
        channel=ch,
        global_work_mode=global_work_mode,
        requested_work_mode=requested_work_mode,
    )

    if global_max_usd_per_month is None:
        import budget_guard

        g_limit = budget_guard.limit_usd()
    else:
        g_limit = _clean_positive_limit(global_max_usd_per_month)
    t_limit = _clean_positive_limit(team.get("max_usd_per_month"))
    b_limit = _clean_positive_limit(bot.get("max_usd_per_month_override"))
    budget_field = _resolve_budget_field(team_limit=t_limit, bot_override=b_limit)

    engine_field = _resolve_simple_field(
        bot_override=bot.get("engine_override"),
        team_value=team.get("default_engine"),
        global_default=global_engine,
    )
    # 31c.4: Team "balanced" = ikuti; bawaan global = "Answer length" pemilik.
    team_style = team.get("default_style")
    if global_style is None:
        import response_profile

        global_style = response_profile.resolve_answer_style(account_length=response_profile.account_length())
    style_field = _resolve_simple_field(
        bot_override=bot.get("style_override"),
        team_value=None if team_style == "balanced" else team_style,
        global_default=global_style,
    )
    if style_field.value not in bot_teams.VALID_STYLES:
        raise BotPolicyError("invalid_style", f"Unknown style: {style_field.value!r}.", status_code=400)

    model_candidate = (
        bot.get("model_override")
        if bot.get("model_override") is not None
        else team.get("default_model")
        if team.get("default_model") is not None
        else global_model
    )
    model_source = (
        "overridden"
        if bot.get("model_override") is not None
        else "inherited"
        if team.get("default_model") is not None
        else "global_default"
    )
    checker = model_selectable if model_selectable is not None else _model_is_selectable
    model_fallback = False
    eff_model: Optional[str] = None
    model_dropped: tuple[str, ...] = ()
    if isinstance(model_candidate, str) and model_candidate.strip():
        clean_model = model_candidate.strip()
        if checker(clean_model):
            eff_model = clean_model
        else:
            model_fallback = True
            model_dropped = (clean_model,)
    model_field = FieldPolicy(
        value=eff_model,
        source=model_source,
        team_value=team.get("default_model"),
        bot_override=bot.get("model_override"),
        clamped=model_fallback,
        dropped=model_dropped,
    )

    fields = {
        "allowed_tools": tools_field,
        "allowed_skills": skills_field,
        "allowed_mcp": mcp_field,
        "allowed_folders": folders_field,
        "work_mode": mode_field,
        "max_usd_per_month": budget_field,
        "engine": engine_field,
        "model": model_field,
        "style": style_field,
    }
    return EffectiveBotPolicy(
        team_id=str(team["id"]),
        bot_id=str(bot["id"]),
        channel=ch,
        is_boss=bool(bot.get("is_boss")),
        allowed_tools=eff_tools,
        allowed_skills=eff_skills,
        allowed_mcp=eff_mcp,
        folder_grants=eff_folders,
        work_mode=eff_work_mode,
        engine=str(engine_field.value),
        model=eff_model,
        model_fallback_to_routing=model_fallback,
        style=str(style_field.value),
        global_max_usd_per_month=g_limit,
        team_max_usd_per_month=t_limit,
        bot_max_usd_per_month=b_limit,
        fields=fields,
        inherit_global=False,
    )


def resolve_for_conversation(
    conversation: Optional[Mapping[str, Any]],
    channel: Optional[str] = None,
    **kwargs: Any,
) -> Optional[EffectiveBotPolicy]:
    """Resolusi kebijakan dari baris percakapan; ``bot_id is None`` -> ``None`` (chat biasa)."""
    if not conversation or conversation.get("bot_id") is None:
        return None
    return resolve(conversation.get("team_id"), conversation.get("bot_id"), channel=channel, **kwargs)


def filter_tool_objects(
    tools: Iterable[Any],
    policy: EffectiveBotPolicy,
    *,
    mcp_server_for_tool: Optional[dict[str, str]] = None,
) -> list[Any]:
    """Saring daftar ``Tool`` sesuai ``EffectiveBotPolicy`` (tidak menyisakan deklarasi terlarang)."""
    from providers.tools import Tool

    server_map = mcp_server_for_tool if mcp_server_for_tool is not None else _mcp_tool_server_map()
    kept: list[Any] = []
    for tool in tools:
        declarations = getattr(tool, "function_declarations", None)
        if not declarations:
            continue
        allowed = [
            declaration
            for declaration in declarations
            if policy.allows_declared_tool(declaration.name, mcp_server_for_tool=server_map)
        ]
        if allowed:
            kept.append(tool if len(allowed) == len(declarations) else Tool(function_declarations=allowed))
    return kept


def check_tool_dispatch(
    name: str,
    args: Optional[Mapping[str, Any]],
    policy: EffectiveBotPolicy,
    *,
    mcp_server_for_tool: Optional[dict[str, str]] = None,
) -> Optional[dict[str, Any]]:
    """Kembalikan dict galat ``bot_policy_denied`` bila panggilan melanggar kebijakan bot; selain itu ``None``."""
    args_dict = args if isinstance(args, Mapping) else {}
    if name == "dispatch_action":
        inner = str(args_dict.get("name") or "")
        return check_tool_dispatch(inner, args_dict.get("arguments") if isinstance(args_dict.get("arguments"), Mapping) else {}, policy, mcp_server_for_tool=mcp_server_for_tool)
    if name in ("tool_search", "tool_describe"):
        if not policy.allowed_mcp:
            return {"error": "bot_policy_denied", "message": "MCP access is not allowed for this bot."}
        if name == "tool_describe":
            target = str(args_dict.get("name") or "")
            server_map = mcp_server_for_tool if mcp_server_for_tool is not None else _mcp_tool_server_map()
            if not policy.allows_mcp(server_id=server_map.get(target), declared_name=target):
                return {"error": "bot_policy_denied", "message": f"MCP tool '{target}' is not allowed for this bot."}
        return None

    server_map = mcp_server_for_tool if mcp_server_for_tool is not None else _mcp_tool_server_map()
    if name in server_map:
        if not policy.allows_mcp(server_id=server_map[name], declared_name=name):
            return {"error": "bot_policy_denied", "message": f"MCP tool '{name}' is not allowed for this bot."}
        return None
    if name == "mcp_call":
        server_id = str(args_dict.get("server") or "")
        inner_tool = str(args_dict.get("tool") or "")
        declared = _declared_mcp_name(server_id, inner_tool)
        if not policy.allows_mcp(server_id=server_id, declared_name=declared):
            return {"error": "bot_policy_denied", "message": f"MCP server/tool '{server_id}:{inner_tool}' is not allowed for this bot."}
        return None

    if name == "outside_access":
        return {"error": "bot_policy_denied", "message": "Outside-folder access is not allowed for bots."}

    if not policy.allows_tool(name):
        return {"error": "bot_policy_denied", "message": f"Tool '{name}' is not allowed for this bot."}

    if name in SKILL_SCOPED_TOOLS:
        skill_name = str(args_dict.get("name") or "").strip()
        if not skill_name or not policy.allows_skill(skill_name):
            return {"error": "bot_policy_denied", "message": f"Skill '{skill_name}' is not allowed for this bot."}
    return None


def _month_first_day(now: Optional[datetime] = None) -> str:
    return (now or datetime.now(timezone.utc)).astimezone(timezone.utc).strftime("%Y-%m") + "-01"


def check_budget(
    policy: Optional[EffectiveBotPolicy],
    *,
    trigger: str = "schedule",
    now: Optional[datetime] = None,
    global_spent_usd: Optional[float] = None,
    team_spent_usd: Optional[float] = None,
    bot_spent_usd: Optional[float] = None,
) -> BudgetCheck:
    """Pagar anggaran berlapis (AND): global OR team OR bot melewati batas -> ``budget_exceeded``.

    Chat yang diketik pemilik (``chat``, ``owner_chat``) tidak pernah diblokir di sini (ADR §18.5).
    """
    if trigger in OWNER_CHAT_TRIGGERS:
        return BudgetCheck(exceeded=False, reason=None, layers=())

    first_day = _month_first_day(now)
    import budget_guard

    g_limit = policy.global_max_usd_per_month if policy is not None else budget_guard.limit_usd()
    g_spent = round(float(global_spent_usd if global_spent_usd is not None else usage_calls.month_cost(first_day)), 6)
    layers: list[BudgetLayer] = [
        BudgetLayer("global", g_spent, g_limit, bool(g_limit is not None and g_spent >= g_limit))
    ]

    if policy is not None:
        t_spent = round(
            float(team_spent_usd if team_spent_usd is not None else usage_calls.team_month_cost(policy.team_id, first_day)),
            6,
        )
        t_limit = policy.team_max_usd_per_month
        layers.append(BudgetLayer("team", t_spent, t_limit, bool(t_limit is not None and t_spent >= t_limit)))

        b_spent = round(
            float(bot_spent_usd if bot_spent_usd is not None else usage_calls.bot_month_cost(policy.bot_id, first_day)),
            6,
        )
        b_limit = policy.bot_max_usd_per_month
        layers.append(BudgetLayer("bot", b_spent, b_limit, bool(b_limit is not None and b_spent >= b_limit)))

    exceeded = any(layer.exceeded for layer in layers)
    return BudgetCheck(
        exceeded=exceeded,
        reason=budget_guard.BUDGET_EXCEEDED if exceeded else None,
        layers=tuple(layers),
    )


# --- guard kanonik Boss (ADR §18.6, TB-12 – TB-14, KO-8 / T-2) ------------------------------------------------------


def _record_boss_denial(
    action: str,
    summary: str,
    detail: dict[str, Any],
    *,
    channel: Optional[str] = None,
    conversation_id: Optional[str] = None,
) -> None:
    """Catat penolakan kebijakan Boss ke ``audit_log`` (metadata-only, tanpa isi SOUL/MEMORY/prompt)."""
    audit.record_quietly(
        action,
        "admin",
        "denied",
        summary=summary,
        detail=detail,
        channel=_normalize_channel(channel),
        conversation_id=conversation_id,
        actor="agent",
    )


def assert_boss_can_target(
    caller_bot: Optional[Mapping[str, Any]],
    target_bot: Optional[Mapping[str, Any]],
    *,
    channel: Optional[str] = None,
    conversation_id: Optional[str] = None,
) -> None:
    """Validasi TB-14: target delegasi Boss wajib ``target.team_id == caller.team_id`` DAN ``target.is_boss == 0``."""
    if not isinstance(caller_bot, Mapping) or not caller_bot.get("id") or not caller_bot.get("team_id"):
        raise BotPolicyError("bot_not_found", "Caller bot not found.", status_code=404)
    if not isinstance(target_bot, Mapping) or not target_bot.get("id") or not target_bot.get("team_id"):
        raise BotPolicyError("bot_not_found", "Target bot not found.", status_code=404)
    if caller_bot.get("archived") or target_bot.get("archived"):
        raise BotPolicyError("bot_archived", "Archived bots cannot participate in delegation.", status_code=403)

    caller_team = str(caller_bot["team_id"])
    target_team = str(target_bot["team_id"])
    target_is_boss = bool(target_bot.get("is_boss"))
    caller_is_boss = bool(caller_bot.get("is_boss"))
    same_team = target_team == caller_team

    if same_team and not target_is_boss:
        return

    if not same_team:
        reason = "cross_team"
        message = "Boss cannot target a bot in another team."
    elif str(caller_bot["id"]) == str(target_bot["id"]):
        reason = "self_target"
        message = "Boss cannot delegate to itself."
    else:
        reason = "boss_to_boss"
        message = "Boss cannot target another boss."

    _record_boss_denial(
        "bot_boss:delegation",
        "tolak delegasi boss lintas team atau ke boss",
        {
            "reason": reason,
            "caller_bot_id": str(caller_bot["id"]),
            "caller_team_id": caller_team,
            "caller_is_boss": caller_is_boss,
            "target_bot_id": str(target_bot["id"]),
            "target_team_id": target_team,
            "target_is_boss": target_is_boss,
        },
        channel=channel,
        conversation_id=conversation_id,
    )
    raise BotPolicyError("cross_team_boss_forbidden", message, status_code=403)


def validate_boss_delegation(
    caller_bot_id: str,
    target_bot_id: str,
    *,
    channel: Optional[str] = None,
    conversation_id: Optional[str] = None,
) -> tuple[dict[str, Any], dict[str, Any]]:
    """Muat kedua bot dari store, pastikan aktif beserta Team-nya, lalu jalankan ``assert_boss_can_target``."""
    caller = bots.get_bot(caller_bot_id)
    if caller is None:
        raise BotPolicyError("bot_not_found", "Caller bot not found.", status_code=404)
    target = bots.get_bot(target_bot_id)
    if target is None:
        raise BotPolicyError("bot_not_found", "Target bot not found.", status_code=404)
    if caller.get("archived") or target.get("archived"):
        raise BotPolicyError("bot_archived", "Archived bots cannot participate in delegation.", status_code=403)

    caller_team = bot_teams.get_team(caller["team_id"])
    target_team = bot_teams.get_team(target["team_id"])
    if caller_team is None or target_team is None:
        raise BotPolicyError("team_not_found", "Team not found.", status_code=404)
    if caller_team.get("archived") or target_team.get("archived"):
        raise BotPolicyError("team_archived", "Archived teams cannot participate in delegation.", status_code=403)

    assert_boss_can_target(caller, target, channel=channel, conversation_id=conversation_id)
    return caller, target


def assert_can_decide_approval(
    actor: str = "user",
    *,
    actor_bot: Optional[Mapping[str, Any]] = None,
    policy: Optional[EffectiveBotPolicy] = None,
    approval_id: Optional[str] = None,
    target_bot_id: Optional[str] = None,
    channel: Optional[str] = None,
    conversation_id: Optional[str] = None,
) -> None:
    """Guard KO-8 / T-2: Boss dan bot tidak pernah boleh menyetujui/memutuskan kartu izin anggota atau worker."""
    current_policy = policy if policy is not None else active_policy()
    actor_norm = (actor or "").strip().lower()
    is_owner = actor_norm in ("user", "owner")
    has_bot_context = actor_bot is not None or current_policy is not None
    if is_owner and not has_bot_context:
        return

    is_boss_actor = bool(
        (isinstance(actor_bot, Mapping) and actor_bot.get("is_boss"))
        or (current_policy is not None and current_policy.is_boss)
        or actor_norm == "boss"
    )
    code = "boss_approval_forbidden" if is_boss_actor else "bot_approval_forbidden"
    message = (
        "A team boss cannot approve or decide permission cards."
        if is_boss_actor
        else "Bots cannot approve or decide permission cards."
    )
    actor_bot_id = (
        str(actor_bot["id"])
        if isinstance(actor_bot, Mapping) and actor_bot.get("id")
        else current_policy.bot_id
        if current_policy is not None
        else None
    )
    actor_team_id = (
        str(actor_bot["team_id"])
        if isinstance(actor_bot, Mapping) and actor_bot.get("team_id")
        else current_policy.team_id
        if current_policy is not None
        else None
    )
    _record_boss_denial(
        "bot_boss:approval_decision",
        "tolak keputusan izin oleh boss atau bot",
        {
            "reason": code,
            "actor": actor_norm or "unknown",
            "actor_bot_id": actor_bot_id,
            "actor_team_id": actor_team_id,
            "actor_is_boss": is_boss_actor,
            "approval_id": approval_id,
            "target_bot_id": target_bot_id,
        },
        channel=channel,
        conversation_id=conversation_id,
    )
    raise BotPolicyError(code, message, status_code=403)


def boss_autonomy_mode(effective_policy: Optional[EffectiveBotPolicy]) -> BossAutonomy:
    """Matriks otonomi Boss (TB-13): ``full_access`` (desktop saja) / ``auto`` / ``manual`` / ``plan``.

    Gagal tertutup ke ``approval_per_dispatch`` bila ``effective_policy`` kosong atau ``full_access`` muncul di kanal remote.
    """
    if effective_policy is None:
        return BossAutonomy(
            work_mode="manual",
            mode="approval_per_dispatch",
            auto_dispatch=False,
            require_dispatch_approval=True,
            require_risky_action_approval=True,
        )
    mode = effective_policy.work_mode
    if mode not in WORK_MODE_ORDER:
        raise BotPolicyError("invalid_work_mode", f"Unknown work mode: {mode!r}.", status_code=400)
    if mode == "full_access":
        if effective_policy.is_full_access:
            return BossAutonomy(
                work_mode="full_access",
                mode="auto_dispatch_full",
                auto_dispatch=True,
                require_dispatch_approval=False,
                require_risky_action_approval=False,
            )
        # Kanal remote tidak pernah mendapat otonomi penuh.
        return BossAutonomy(
            work_mode="manual",
            mode="approval_per_dispatch",
            auto_dispatch=False,
            require_dispatch_approval=True,
            require_risky_action_approval=True,
        )
    if mode == "auto":
        return BossAutonomy(
            work_mode="auto",
            mode="auto_dispatch_guarded",
            auto_dispatch=True,
            require_dispatch_approval=False,
            require_risky_action_approval=True,
        )
    return BossAutonomy(
        work_mode=mode,
        mode="approval_per_dispatch",
        auto_dispatch=False,
        require_dispatch_approval=True,
        require_risky_action_approval=True,
    )
