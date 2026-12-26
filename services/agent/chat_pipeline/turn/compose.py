"""Susun: daftar tool dasar dan prompt giliran (31e.5). Bagian B memindahkannya ke ``agent_context/assembler.py``."""

import asyncio
import bot_kickoff
import bot_policy as bot_policy_mod
import calc_model
import calc_tool
import coding_rules
import dataclasses
import execution_discipline
import goal as goals
import learning
import plan_mode
import run_context
import side_chat
import tools_plan
from chat_file_memory import OPEN_FILE_TOOL, format_stored_files_block
from chat_pipeline.sse import _sse
from chat_pipeline.turn.state import TurnDeps, TurnState
from prompt_builder import build_prompt
from tools_ask_user_question import ASK_USER_QUESTION_TOOL
from tools_calculator import CALCULATOR_TOOL
from tools_reminders import PERSONAL_REMINDERS_TOOL
from tools_side_chat import SEND_TO_MAIN_TOOL
from tools_web_search import WEB_SEARCH_TOOL


def _git_context_line(conversation_id: str) -> str:
    """Baris ``Git: owner/repo @ cabang`` dari folder kerja percakapan (3.5); '' bila tidak ada. Tidak pernah menggagalkan chat."""
    try:
        import worktrees
        from store import chat_data

        folder = chat_data.get_work_folder(conversation_id)
        return worktrees.info_line(worktrees.git_info(folder)) if folder else ""
    except Exception:  # noqa: BLE001 - info git hanya membantu
        return ""


def _work_folder_line(conversation_id: str) -> str:
    """Folder kerja percakapan untuk model agar jalur relatif ("a.txt") tidak ditebak; '' bila tidak ada."""
    try:
        from store import chat_data

        folder = chat_data.get_work_folder(conversation_id)
        return f"Folder kerja percakapan ini: {folder}. Nama berkas tanpa jalur (mis. a.txt) dicari di folder ini, bukan di Downloads atau Home." if folder else ""
    except Exception:  # noqa: BLE001 - info ini hanya membantu
        return ""


def allowed_tools(st: TurnState, tools: list) -> list:
    """Saring tool menurut Plan mode dan kebijakan Bot."""
    if st.plan_active:
        tools = plan_mode.filter_tools(tools, st.effective_conv_id) + [tools_plan.PLAN_TOOL]  # Plan: tool berefek samping tidak ditawarkan; kartu Rencana (18.3)
    return tools if st.policy is None else bot_policy_mod.filter_tool_objects(tools, st.policy)


async def run(st: TurnState, deps: TurnDeps):
    """Bangun ``st.prompt`` beserta semua tempelannya."""
    # 31c.3: daftar tool dasar disusun sebelum prompt supaya tabel "tool untuk tugas" hanya menyebut yang ditawarkan.
    st.base_tools = [
        PERSONAL_REMINDERS_TOOL,
        WEB_SEARCH_TOOL,
        CALCULATOR_TOOL,
    ]
    if not st.incognito:
        st.base_tools.append(ASK_USER_QUESTION_TOOL)
        st.base_tools.extend(st.caps.tools())  # memori, skill, file/shell lokal (persetujuan), server MCP
        if st.stored_files:
            st.base_tools.append(OPEN_FILE_TOOL)
    if st.side_chat_mode and st.side_chat_id and not st.incognito:
        st.base_tools.append(SEND_TO_MAIN_TOOL)  # 34.2 KS-3: hanya side chat bertab; agent hanya mengusulkan

    st.prompt = build_prompt(
        tool_names=[d.name for tool in allowed_tools(st, st.base_tools) for d in tool.function_declarations or []],
        message=st.message,
        route=st.route,
        context=st.context,
        user_name=st.user_name,
        file_context=st.file_context,
        stored_files_text=format_stored_files_block(st.stored_files),
        account_preferences_text=st.account_preferences_text,
        web_search_available=deps.web_search_configured(),
        coding_rules_text=coding_rules.block() if st.rules_applied else "",
        terse_text=st.terse_text,
        answer_style=st.style_setting,
        bot_context=st.bot_prompt_ctx,
        global_memory_text=st.caps.memory_block,
        persona_text=st.caps.persona_block,
        about_text=st.caps.about_block,
        project_text=st.caps.project_block,
    )
    if st.policy is not None and st.policy.bot_id:
        interview = await asyncio.to_thread(bot_kickoff.prompt_block, st.policy.bot_id, run_context.current().conversation_id)
        if interview:
            st.prompt = dataclasses.replace(st.prompt, system_instruction=st.prompt.system_instruction + chr(10) * 2 + interview)
    if st.status_conversation_id:
        goal_block = await asyncio.to_thread(goals.begin_turn, st.status_conversation_id)
        goal_frame = await asyncio.to_thread(goals.frame, st.status_conversation_id) if goal_block else None
        if goal_frame:
            yield _sse(goal_frame)  # 14b.B4d: menggantikan polling goal selama giliran berjalan
        if goal_block:
            st.prompt = dataclasses.replace(st.prompt, system_instruction=st.prompt.system_instruction + chr(10) * 2 + goal_block)
    if st.plan_active:
        st.prompt = dataclasses.replace(st.prompt, system_instruction=st.prompt.system_instruction + chr(10) * 2 + plan_mode.SYSTEM_NOTE)
    if st.caps.environment_block:
        st.prompt = dataclasses.replace(st.prompt, system_instruction=st.prompt.system_instruction + chr(10) * 2 + st.caps.environment_block)
    if st.effective_conv_id and st.caps.local_tools:
        git_line = await asyncio.to_thread(_git_context_line, st.effective_conv_id)
        if git_line:
            st.prompt = dataclasses.replace(st.prompt, system_instruction=st.prompt.system_instruction + chr(10) * 2 + git_line)
        folder_line = await asyncio.to_thread(_work_folder_line, st.effective_conv_id)
        if folder_line:
            st.prompt = dataclasses.replace(st.prompt, system_instruction=st.prompt.system_instruction + chr(10) * 2 + folder_line)
    if st.caps.local_tools:
        # Fase 21 (kepatuhan): aturan eksekusi tetap + perintah per giliran saat pesan berupa konfirmasi/perintah pendek.
        st.prompt = dataclasses.replace(st.prompt, system_instruction=st.prompt.system_instruction + chr(10) * 2 + execution_discipline.instruction(st.message))
    if st.caps.memory_tools and run_context.current_origin() == run_context.ORIGIN_OWNER:
        guidance = await asyncio.to_thread(learning.prompt_guidance)  # 21.5 (A7): hanya mode agresif
        if guidance:
            st.prompt = dataclasses.replace(st.prompt, system_instruction=st.prompt.system_instruction + chr(10) * 2 + guidance)
    if st.caps.skills_block:
        st.prompt = dataclasses.replace(st.prompt, system_instruction=st.prompt.system_instruction + chr(10) * 2 + st.caps.skills_block)
    st.calc_tool_mode = (
        calc_model.tool_enabled() and "calc.interactive" in getattr(st.prompt, "prompt_modules", ())
    )
    st.calc_session = calc_tool.CalcSession(compare_hint=calc_tool.wants_comparison(st.message)) if st.calc_tool_mode else None
    if st.side_chat_mode:
        st.prompt = dataclasses.replace(st.prompt, system_instruction=st.prompt.system_instruction + chr(10) * 2 + side_chat.SIDE_CHAT_INSTRUCTION)
        if calc_model.tool_enabled() and "calc.interactive" in getattr(st.prompt, "prompt_modules", ()):
            # Side chat tidak menawarkan tool define_calculation: cegah function call hantu dan token yatim.
            st.prompt = dataclasses.replace(
                st.prompt,
                system_instruction=st.prompt.system_instruction + chr(10) * 2
                + "Tool define_calculation TIDAK tersedia di Side Chat: abaikan bagian RUMUS INTERAKTIF, tulis rumus dengan "
                "$$...$$ dan angka biasa, jangan memakai token [[calc:..]] atau [[val:..]].",
            )
    if st.repair_block:
        # Perbaikan diagram di tempat: instruksi hanya untuk giliran ini; pesan user yang disimpan tetap teks asli.
        st.prompt = dataclasses.replace(st.prompt, system_instruction=st.prompt.system_instruction + chr(10) * 2 + st.repair_block)
    st.telemetry.record_prompt(st.prompt.system_instruction, st.prompt.contents)
    st.telemetry.record_prompt_modules(getattr(st.prompt, "prompt_modules", ()))
