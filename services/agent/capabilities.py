"""Kemampuan dinamis satu giliran (Fase 4-7): tool lokal, memori, MCP, skill, dan blok daftar skill untuk prompt.

Semua pembacaan di sini menyentuh DB, jadi pemanggil di event loop WAJIB menjalankan ``gather`` lewat ``asyncio.to_thread`` (kontensi kunci DB
dengan thread penulis dapat menahan event loop).
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Optional, Sequence

import agent_memory
import personal
import project_instructions
import mcp_manager
import subagents
import skills_store
import tools_coding_agent
import tools_execute_code
import tools_browser
import tools_capabilities
import tools_connect
import tools_plugins
import bot_kickoff
import tools_bot_items
import tools_subagent_profiles
import tools_vault
import tools_local
import tools_memory
import tools_schedule
import tools_secret
import tools_send
import tools_skills
import tools_todo
from providers.tools import Tool

logger = logging.getLogger(__name__)


def _skill_embedder(texts: list[str]) -> list[list[float]]:
    """Embedding yang sama dengan memori; dibungkus agar patch `agent_memory._default_embedder` di test ikut berlaku."""
    return agent_memory._default_embedder(texts)


@dataclass(frozen=True)
class Capabilities:
    local_tools: bool = False
    memory_tools: bool = False
    skill_tools: bool = False
    mcp_tool: Optional[Tool] = None
    delegate_tool: Optional[Tool] = None
    todo: bool = False  # tool daftar tugas + kartu progres (15.5-a)
    schedule: bool = False  # tool kelola jadwal (15.5-c)
    send: bool = False  # tool send_message ke rute percakapan (15.6-c)
    coding_agent: bool = False  # tool coding_agent: hanya bila sakelar External agents menyala (15.12-d)
    execute_code: bool = False  # tool execute_code: hanya bila sakelar Developer menyala dan Docker siap (15.8-c)
    capabilities_overview: bool = False  # capabilities_overview: gambaran kemampuan untuk menjawab 'apa yang kamu butuhkan?' (selalu untuk model utama)
    plugins: bool = False  # plugins_list: hanya bila ada plugin terpasang (15.8-f)
    propose_bot: bool = False  # propose_bot_config: bot mengusulkan setelannya sendiri; pemilik yang menyetujui (35.6e)
    propose_new_bot: bool = False  # propose_bot: kartu Create untuk Bot baru; hanya pemilik yang membuat (35.8c)
    bot_items: bool = False  # bot_item: item papan Bot sendiri (35.5b)
    propose_profile: bool = False  # propose_subagent_profile: model utama mengusulkan profil subagen; pemilik yang membuat (20.3 tahap C)
    browser_manage: bool = False  # browser_manage: nyalakan/atur browser Works lewat chat dengan kartu (19.10a)
    vault: bool = False  # vault_list/vault_fill: browser Works menyala dan brankas berisi entri (15.7-b)
    secret_request: bool = False  # request_secret: kartu rahasia (26.3); hanya model utama
    connect_request: bool = False  # request_connection: kartu Connect (26c); hanya model utama
    skills_block: str = ""
    memory_block: str = ""  # memori relevan yang disisipkan otomatis (Fase 6 sisa)
    persona_block: str = ""  # Persona pemilik (15.4-e)
    about_block: str = ""  # About me (15.4-e)
    project_block: str = ""  # AGENTS.md / CLAUDE.md dari folder yang dinyalakan (15.4-f)
    environment_block: str = ""  # OS dan jalur folder pengguna bila tool berkas ditawarkan (T16-20)
    bot_policy: Optional[object] = None  # EffectiveBotPolicy aktif (Fase 35.2); None = chat biasa

    @property
    def personal_block(self) -> str:
        return "\n\n".join(filter(None, (self.persona_block, self.about_block)))

    def tools(self) -> list[Tool]:
        """Tool tambahan menurut urutan tetap."""
        extra: list[Tool] = []
        if self.memory_tools:
            extra.append(tools_memory.MEMORY_TOOL)
        if self.skill_tools:
            extra.append(tools_skills.SKILL_TOOL)
        if self.delegate_tool is not None:
            extra.append(self.delegate_tool)  # Fase 5: subagent paralel
        if self.todo:
            extra.append(tools_todo.TODO_TOOL)
        if self.schedule:
            extra.append(tools_schedule.SCHEDULE_TOOL)
        if self.send:
            extra.append(tools_send.SEND_TOOL)
        if self.secret_request:
            extra.append(tools_secret.SECRET_TOOL)
        if self.connect_request:
            extra.append(tools_connect.CONNECT_TOOL)
        if self.coding_agent:
            extra.append(tools_coding_agent.CODING_AGENT_TOOL)
        if self.vault:
            extra.append(tools_vault.VAULT_TOOL)
        if self.execute_code:
            extra.append(tools_execute_code.EXECUTE_CODE_TOOL)
        if self.plugins:
            extra.append(tools_plugins.PLUGINS_TOOL)
        if self.propose_bot:
            extra.append(bot_kickoff.PROPOSE_BOT_CONFIG_TOOL)
        if self.propose_new_bot:
            extra.append(bot_kickoff.PROPOSE_BOT_TOOL)
        if self.bot_items:
            extra.append(tools_bot_items.BOT_ITEM_TOOL)
        if self.propose_profile:
            extra.append(tools_subagent_profiles.PROPOSE_SUBAGENT_PROFILE_TOOL)
        if self.capabilities_overview:
            extra.append(tools_capabilities.CAPABILITIES_TOOL)
        if self.browser_manage:
            extra.append(tools_browser.BROWSER_TOOL)
        if self.local_tools:
            extra.append(tools_local.LOCAL_TOOL)
        if self.mcp_tool is not None:
            extra.append(self.mcp_tool)
        if self.bot_policy is not None:
            import bot_policy as bot_policy_mod

            return bot_policy_mod.filter_tool_objects(extra, self.bot_policy)  # type: ignore[arg-type]
        return extra


def _environment_block(local_tools: bool, allowed_folders: Optional[tuple[str, ...]] = None) -> str:
    if not local_tools:
        return ""
    try:
        import environment_info
        from store import audit

        folders = list(allowed_folders) if allowed_folders is not None else [folder["path"] for folder in audit.list_folders()]
        return environment_info.block(folders)
    except Exception:  # noqa: BLE001 - blok ini hanya membantu; tidak boleh menggagalkan chat
        return ""


def _aggressive_learning() -> bool:
    try:
        import learning

        return learning.aggressive()
    except Exception:  # noqa: BLE001 - mode belajar tidak boleh menjatuhkan chat
        return False


NONE = Capabilities()


def memory_text(message: str, history_text: str, *, team_id: Optional[str] = None, bot_id: Optional[str] = None) -> str:
    """Profil singkat (selalu) lalu ingatan yang relevan dengan pesan; yang sudah di profil tidak diulang (31e.9c)."""
    profile, shown = "", frozenset()
    if agent_memory.autoinject_enabled():
        try:
            profile, shown = agent_memory.profile(team_id, bot_id, touch=bool(message))
        except Exception as exc:  # noqa: BLE001 - memori tidak boleh menggagalkan jawaban
            logger.warning("profil singkat dilewati: %s", type(exc).__name__)
    recall = agent_memory.recall_block(
        message, context=history_text, aggressive=_aggressive_learning(), team_id=team_id, bot_id=bot_id, enforce_scope=True, exclude=shown
    ) if message else ""
    return "\n\n".join(filter(None, (profile, recall)))


def gather(message: str = "", enabled: bool = True, history_text: str = "", *, bot_policy: Optional[object] = None, models: Sequence[str] = ()) -> Capabilities:
    """``enabled=False`` (incognito/side chat) -> tidak ada kemampuan tambahan."""
    if not enabled:
        return NONE
    import bot_policy as bot_policy_mod

    policy = bot_policy if isinstance(bot_policy, bot_policy_mod.EffectiveBotPolicy) else bot_policy_mod.active_policy()
    skill_tools = tools_skills.skill_tools_enabled()
    if policy is None:
        return Capabilities(
            local_tools=tools_local.main_local_tools_available(),
            memory_tools=tools_memory.memory_tools_enabled(),
            skill_tools=skill_tools,
            mcp_tool=mcp_manager.manager.tool(),
            delegate_tool=subagents.delegate_tool(),
            todo=True,
            schedule=True,
            send=True,
            secret_request=True,
            connect_request=True,
            coding_agent=tools_coding_agent.available(),
            vault=tools_vault.available(),
            execute_code=tools_execute_code.available(),
            plugins=tools_plugins.available(),
            propose_bot=bot_kickoff.available(),
            propose_new_bot=bot_kickoff.new_bot_available(),
            bot_items=tools_bot_items.available(),
            propose_profile=tools_subagent_profiles.available(),
            capabilities_overview=tools_capabilities.available(),
            browser_manage=tools_browser.available(),
            skills_block=skills_store.prompt_block(message, embedder=_skill_embedder) if skill_tools else "",
            memory_block=memory_text(message, history_text),
            persona_block=personal.persona_block(),
            about_block=personal.about_block(),
            project_block=project_instructions.prompt_block(models),
            environment_block=_environment_block(tools_local.main_local_tools_available()),
        )

    # KP-6 (inherit_global = 0): bot hanya menerima irisan global ∩ Team ∩ bot.
    local_on = (
        bool(policy.allowed_folders)
        and any(policy.allows_tool(name) for name in tools_local.LOCAL_TOOL_NAMES)
        and tools_local.local_tools_available()
    )
    memory_on = tools_memory.memory_tools_enabled() and any(policy.allows_tool(name) for name in tools_memory.MEMORY_TOOL_NAMES)
    skill_on = skill_tools and any(policy.allows_tool(name) for name in tools_skills.SKILL_TOOL_NAMES)
    allowed_skills = policy.allowed_skills if skill_on else frozenset()
    delegate_on = policy.allows_tool("delegate")
    return Capabilities(
        local_tools=local_on,
        memory_tools=memory_on,
        skill_tools=skill_on,
        mcp_tool=mcp_manager.manager.tool(allowed_mcp=policy.allowed_mcp),
        delegate_tool=subagents.delegate_tool() if delegate_on else None,
        todo=policy.allows_tool("todo"),
        schedule=policy.allows_tool("schedule_manage"),
        send=policy.allows_tool("send_message"),
        secret_request=policy.allows_tool("request_secret"),
        connect_request=policy.allows_tool("request_connection"),
        coding_agent=tools_coding_agent.available() and any(policy.allows_tool(n) for n in tools_coding_agent.CODING_AGENT_TOOL_NAMES),
        vault=tools_vault.available() and any(policy.allows_tool(n) for n in tools_vault.VAULT_TOOL_NAMES),
        execute_code=tools_execute_code.available() and any(policy.allows_tool(n) for n in tools_execute_code.EXECUTE_CODE_TOOL_NAMES),
        plugins=tools_plugins.available() and any(policy.allows_tool(n) for n in tools_plugins.PLUGINS_TOOL_NAMES),
        propose_bot=bot_kickoff.available(),
        propose_new_bot=bot_kickoff.new_bot_available(),
            bot_items=tools_bot_items.available(),
        propose_profile=tools_subagent_profiles.available() and any(policy.allows_tool(n) for n in tools_subagent_profiles.PROPOSE_SUBAGENT_PROFILE_TOOL_NAMES),
        capabilities_overview=tools_capabilities.available() and any(policy.allows_tool(n) for n in tools_capabilities.CAPABILITIES_TOOL_NAMES),
        browser_manage=tools_browser.available() and any(policy.allows_tool(n) for n in tools_browser.BROWSER_TOOL_NAMES),
        skills_block=skills_store.prompt_block(message, embedder=_skill_embedder, allowed_names=allowed_skills) if allowed_skills else "",
        memory_block=memory_text(message, history_text, team_id=policy.team_id, bot_id=policy.bot_id),
        persona_block=personal.persona_block(),
        about_block=personal.about_block(),
        project_block=project_instructions.prompt_block(models),
        environment_block=_environment_block(local_on, allowed_folders=policy.allowed_folders),
        bot_policy=policy,
    )
