"""Susun: daftar tool dasar dan isi tempelan prompt giliran (31e.5); urutannya di ``agent_context/assembler.py``."""

import account_memory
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
import tool_registry
import tools_open
import tools_plan
import tools_skills
from agent_context import assembler
from agent_context.loader import render
from chat_file_memory import OPEN_FILE_TOOL, format_stored_files_block
from chat_pipeline.sse import _sse
from chat_pipeline.turn.state import TurnDeps, TurnState
from store import db
from tools_ask_user_question import ASK_USER_QUESTION_TOOL
from tools_calculator import CALCULATOR_TOOL
from tools_open import OPEN_TOOL
from agent_context.lookup import FIND_TOOL, USE_TOOL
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
        if folder and assembler.is_lean():
            return render("lean/work-folder", path=folder)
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
    lean = assembler.context_profile() == "lean"
    # 31c.3: daftar tool dasar disusun sebelum prompt supaya tabel "tool untuk tugas" hanya menyebut yang ditawarkan.
    st.base_tools = [
        PERSONAL_REMINDERS_TOOL,
        WEB_SEARCH_TOOL,
        CALCULATOR_TOOL,
    ]
    if lean:
        st.base_tools += [OPEN_TOOL, FIND_TOOL, USE_TOOL]  # 31e.7a/8b/8c1: panduan, katalog, dan tool yang tidak tampil saat perlu
    if not st.incognito:
        st.base_tools.append(ASK_USER_QUESTION_TOOL)
        st.base_tools.extend(st.caps.tools())  # memori, skill, file/shell lokal (persetujuan), server MCP
        if st.stored_files:
            st.base_tools.append(OPEN_FILE_TOOL)
    if st.side_chat_mode and st.side_chat_id and not st.incognito:
        st.base_tools.append(SEND_TO_MAIN_TOOL)  # 34.2 KS-3: hanya side chat bertab; agent hanya mengusulkan

    plugin_tools: set[str] = set()
    if st.chosen_plugins:  # connector plugin pilihan dideklarasikan juga bila katalog malas; disaring Plan dan kebijakan seperti tool lain
        plugin_tools = tools_skills.plugin_tool_names(st.chosen_plugins)
        st.base_tools += tools_skills.plugin_declarations(plugin_tools, st.base_tools)
        run_context.current().outcome[tool_registry.PLUGIN_TOOLS_KEY] = sorted(plugin_tools)

    blocks: dict[str, str] = {}  # urutannya milik ``agent_context/assembler.py``
    if st.policy is not None and st.policy.bot_id:
        blocks["interview"] = await asyncio.to_thread(bot_kickoff.prompt_block, st.policy.bot_id, run_context.current().conversation_id)
    if st.status_conversation_id:
        goal_block = await asyncio.to_thread(goals.begin_turn, st.status_conversation_id)
        goal_frame = await asyncio.to_thread(goals.frame, st.status_conversation_id) if goal_block else None
        if goal_frame:
            yield _sse(goal_frame)  # 14b.B4d: menggantikan polling goal selama giliran berjalan
        blocks["goal"] = goal_block
    if st.plan_active:
        blocks["plan"] = plan_mode.SYSTEM_NOTE
    blocks["environment"] = st.caps.environment_block
    if st.effective_conv_id and st.caps.local_tools:
        blocks["git"] = await asyncio.to_thread(_git_context_line, st.effective_conv_id)
        blocks["work_folder"] = await asyncio.to_thread(_work_folder_line, st.effective_conv_id)
    if st.caps.local_tools:
        # Fase 21 (kepatuhan): aturan eksekusi tetap + perintah per giliran saat pesan berupa konfirmasi/perintah pendek.
        blocks["discipline"] = execution_discipline.instruction(st.message)
    if st.caps.memory_tools and run_context.current_origin() == run_context.ORIGIN_OWNER:
        blocks["learning"] = await asyncio.to_thread(learning.prompt_guidance)  # 21.5 (A7): hanya mode agresif
    blocks["skills"] = st.caps.skills_block
    if st.chosen_skills:
        blocks["chosen_skills"] = tools_skills.chosen_block(st.chosen_skills)
        tools_skills.note_chosen(st.chosen_skills)
    if st.chosen_plugins:
        blocks["chosen_plugins"] = tools_skills.plugins_block(st.chosen_plugins)
        tools_skills.note_plugins(st.chosen_plugins)
    if st.side_chat_mode:
        blocks["side_chat"] = side_chat.SIDE_CHAT_INSTRUCTION
    # Perbaikan diagram di tempat: instruksi hanya untuk giliran ini; pesan user yang disimpan tetap teks asli.
    blocks["repair"] = st.repair_block
    lean_arguments = (
        {"blocks": blocks, "response_language": "" if st.incognito else account_memory.response_language()} if lean else {}
    )
    offered = allowed_tools(st, st.base_tools)
    tool_names = [d.name for tool in offered for d in tool.function_declarations or []]
    if lean:
        tools_open.bind(offered)
        st.shown_names = await asyncio.to_thread(
            tools_open.turn_names, st.message, run_context.current().conversation_id, bool(blocks.get("interview")), db.rows)
        st.shown_names |= plugin_tools
    st.prompt = deps.build_prompt(
        tool_names=tool_names,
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
        **lean_arguments,
    )
    # Prompt modules berasal dari build_prompt, bukan dari tempelan.
    st.calc_tool_mode = (
        calc_model.tool_enabled() and "calc.interactive" in getattr(st.prompt, "prompt_modules", ())
    )
    st.calc_session = calc_tool.CalcSession(compare_hint=calc_tool.wants_comparison(st.message)) if st.calc_tool_mode else None
    if not lean:  # lean sudah menaruh tempelan di dalam prompt, sebelum atau sesudah batas cache
        if st.side_chat_mode and st.calc_tool_mode:
            # Side chat tidak menawarkan tool define_calculation: cegah function call hantu dan token yatim.
            blocks["side_chat_no_calc"] = (
                "Tool define_calculation TIDAK tersedia di Side Chat: abaikan bagian RUMUS INTERAKTIF, tulis rumus dengan "
                "$$...$$ dan angka biasa, jangan memakai token [[calc:..]] atau [[val:..]]."
            )
        st.prompt = dataclasses.replace(st.prompt, system_instruction=assembler.assemble(st.prompt.system_instruction, blocks))
    st.telemetry.record_prompt(st.prompt.system_instruction, st.prompt.contents)
    st.telemetry.record_prompt_modules(getattr(st.prompt, "prompt_modules", ()))
