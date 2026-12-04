"""Kemampuan dinamis satu giliran (Fase 4-7): tool lokal, memori, MCP, skill, dan blok daftar skill untuk prompt.

Semua pembacaan di sini menyentuh DB, jadi pemanggil di event loop WAJIB menjalankan ``gather`` lewat ``asyncio.to_thread`` (kontensi kunci DB
dengan thread penulis dapat menahan event loop).
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Optional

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
    propose_profile: bool = False  # propose_subagent_profile: model utama mengusulkan profil subagen; pemilik yang membuat (20.3 tahap C)
    browser_manage: bool = False  # browser_manage: nyalakan/atur browser Works lewat chat dengan kartu (19.10a)
    vault: bool = False  # vault_list/vault_fill: browser Works menyala dan brankas berisi entri (15.7-b)
    secret_request: bool = False  # request_secret: kartu rahasia (26.3); hanya model utama
    connect_request: bool = False  # request_connection: kartu Connect (26c); hanya model utama
    skills_block: str = ""
    memory_block: str = ""  # memori relevan yang disisipkan otomatis (Fase 6 sisa)
    personal_block: str = ""  # About me + Persona (15.4-e)
    project_block: str = ""  # AGENTS.md / CLAUDE.md dari folder yang dinyalakan (15.4-f)
    environment_block: str = ""  # OS dan jalur folder pengguna bila tool berkas ditawarkan (T16-20)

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
        return extra


def _environment_block(local_tools: bool) -> str:
    if not local_tools:
        return ""
    try:
        import environment_info
        from store import audit

        return environment_info.block([folder["path"] for folder in audit.list_folders()])
    except Exception:  # noqa: BLE001 - blok ini hanya membantu; tidak boleh menggagalkan chat
        return ""


def _aggressive_learning() -> bool:
    try:
        import learning

        return learning.aggressive()
    except Exception:  # noqa: BLE001 - mode belajar tidak boleh menjatuhkan chat
        return False


NONE = Capabilities()


def gather(message: str = "", enabled: bool = True, history_text: str = "") -> Capabilities:
    """``enabled=False`` (incognito/side chat) -> tidak ada kemampuan tambahan."""
    if not enabled:
        return NONE
    skill_tools = tools_skills.skill_tools_enabled()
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
        propose_profile=tools_subagent_profiles.available(),
        capabilities_overview=tools_capabilities.available(),
        browser_manage=tools_browser.available(),
        skills_block=skills_store.prompt_block(message, embedder=_skill_embedder) if skill_tools else "",
        memory_block=agent_memory.recall_block(message, context=history_text, aggressive=_aggressive_learning()) if message else "",
        personal_block=personal.prompt_block(),
        project_block=project_instructions.prompt_block(),
        environment_block=_environment_block(tools_local.main_local_tools_available()),
    )
