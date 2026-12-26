"""Keadaan satu giliran chat dan ketergantungan yang diteruskan ke langkahnya (31e.5)."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any


@dataclass
class TurnDeps:
    """Nama yang dibaca dari ``chat_pipeline.stream_response`` saat giliran dipanggil, agar penggantian di tes tetap berlaku."""

    PATIENT_RETRY_WINDOW_SECONDS: Any
    TITLE_WAIT_SECONDS: Any
    _maybe_generate_title: Any
    _message_usage: Any
    _make_agentic_dispatcher: Any
    begin_rollout_request: Any
    capabilities: Any
    classify_message: Any
    engine_turn: Any
    explain_notes: Any
    gated_agentic_stream: Any
    generate_agentic_stream: Any
    generate_summary_text: Any
    learning_turn: Any
    preferences_block_for: Any
    save_pending_tool_call: Any
    schedule_summary_refresh: Any
    set_ai_status: Any
    tree_mode_enabled: Any
    web_search_configured: Any
    generate_image: Any
    upload_ai_generated_image: Any
    schedule_digest: Any
    prepare_file_turn: Any
    AccountMemory: Any
    account_memory_enabled: Any
    advance_active_leaf: Any
    build_context: Any
    build_prompt: Any
    get_active_path: Any
    get_path_to_message: Any
    get_recent_messages: Any
    insert_message: Any
    link_files_to_message: Any
    list_conversation_files: Any
    prefers_brief_for_user: Any
    run_capability_repair: Any
    store_chat_files: Any
    touch_conversation: Any


@dataclass
class TurnState:
    """Parameter giliran, lalu hasil tiap langkah. Langkah mengubahnya di tempat."""

    message: Any
    conversation: Any
    user_name: Any
    file_refs: Any
    file_context: Any
    temporary_file_paths: Any
    incognito: Any
    client_history: Any
    upload_candidates: Any
    protocol_version: Any
    repair_block: Any
    tree_parent_id: Any
    tree_expected_leaf_id: Any
    tree_context_leaf_id: Any
    tree_context_explicit: Any
    tree_operation: Any
    skip_user_persist: Any
    side_chat_mode: Any
    side_chat_id: Any
    active_bot_policy: Any
    auto_continue_attempt: Any
    auto_continue_user_message_id: Any
    auto_continue_task_id: Any
    account_preferences_text: Any = None
    artifacts_list: Any = None
    assistant_message_id: Any = None
    base_tools: Any = None
    bot_prompt_ctx: Any = None
    calc_flow: Any = None
    calc_session: Any = None
    calc_tool_mode: Any = False
    caps: Any = None
    checkpoint_sink: Any = None
    clean_message: Any = None
    context: Any = None
    edit_sources: Any = None
    effective_conv_id: Any = None
    engine_id: Any = None
    engine_usage: Any = None
    error_type: Any = None
    explain_task: Any = None
    file_info: Any = None
    file_resolution: Any = None
    finalizer: Any = None
    history: Any = None
    initial_team_id: Any = None
    memory_used: Any = None
    owner_turn: Any = None
    plan_active: Any = None
    policy: Any = None
    policy_ctx_token: Any = None
    primary_role_model: Any = None
    prompt: Any = None
    response_outline: Any = None
    rollout_cohort: Any = None
    route: Any = None
    rules_applied: Any = None
    save_failed: Any = None
    stages: Any = None
    status_conversation_id: Any = None
    status_settled: Any = False
    stored_files: Any = None
    style_setting: Any = None
    telemetry: Any = None
    terse_text: Any = None
    turn_origin: Any = None
    user_message: Any = None
    v2: Any = None
    paused: Any = False
    account_length: Any = None
    answer_style: Any = None
