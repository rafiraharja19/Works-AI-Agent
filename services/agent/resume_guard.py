"""Validasi murni state jeda sebelum melanjutkan ask_user_question."""

from copy import deepcopy
from typing import Any

import model_registry
import approval_policy
import provider_admin
import provider_router
import tool_registry


def _valid_approval(approval: Any) -> bool:
    """Jeda persetujuan tool lokal: tool yang tertunda, argumennya, dan slot hasil (None) yang diisi saat resume."""
    if not isinstance(approval, dict) or (approval.get("tool") not in approval_policy.APPROVAL_TOOLS and approval.get("tool") not in tool_registry.marked("input_card")):  # keduanya bukan kartu izin (26.3, 26c.1)
        return False
    results, slot = approval.get("results"), approval.get("slot")
    return (
        isinstance(approval.get("args"), dict)
        and isinstance(results, list)
        and isinstance(slot, int)
        and not isinstance(slot, bool)
        and 0 <= slot < len(results)
        and results[slot] is None
    )


def _validate_state(
    state: Any,
    *,
    allowed_tool_names: frozenset[str],
    invalid_message: str,
    allow_approval: bool = True,
    strict_partial_text: bool = False,
) -> dict:
    if not isinstance(state, dict) or state.get("tool_name") not in allowed_tool_names:
        raise ValueError(invalid_message)

    contents = state.get("contents")
    if not isinstance(contents, list) or not contents or not all(
        isinstance(item, dict) for item in contents
    ):
        raise ValueError(invalid_message)

    model = state.get("model")
    if not isinstance(model, str) or not (model in model_registry.MODELS or provider_router.is_registered_model(model)):
        raise ValueError(invalid_message)

    fallback_model = state.get("fallback_model")
    if fallback_model is not None and (
        not isinstance(fallback_model, str) or not (fallback_model in model_registry.MODELS or provider_router.is_registered_model(fallback_model))
    ):
        raise ValueError(invalid_message)

    fallback_models = state.get("fallback_models")
    if fallback_models is not None and (
        not isinstance(fallback_models, list)
        or len(fallback_models) > provider_admin.MAX_ROLE_MODELS
        or not all(
            isinstance(item, str) and (item in model_registry.MODELS or provider_router.is_registered_model(item))
            for item in fallback_models
        )
    ):
        raise ValueError(invalid_message)

    if not isinstance(state.get("system_instruction"), str):
        raise ValueError(invalid_message)

    max_output_tokens = state.get("max_output_tokens")
    if max_output_tokens is not None and (
        not isinstance(max_output_tokens, int)
        or isinstance(max_output_tokens, bool)
        or not 1 <= max_output_tokens <= max(model_registry.OUTPUT_BUDGET_TOKENS.values())
    ):
        raise ValueError(invalid_message)

    ask_round = state.get("ask_round", 0)
    if not isinstance(ask_round, int) or isinstance(ask_round, bool) or ask_round < 0:
        raise ValueError(invalid_message)

    quality_gate = state.get("quality_gate")
    if quality_gate is not None and not isinstance(quality_gate, dict):
        raise ValueError(invalid_message)

    for tree_key in ("tree_parent_id", "tree_expected_leaf_id"):
        value = state.get(tree_key)
        if value is not None and (not isinstance(value, str) or not value):
            raise ValueError(invalid_message)

    tainted_by = state.get("tainted_by")
    if tainted_by is not None and (
        not isinstance(tainted_by, str) or not tainted_by.strip() or len(tainted_by) > 80
    ):
        raise ValueError(invalid_message)

    if state.get("context_profile") not in (None, "lean", "classic"):
        raise ValueError(invalid_message)

    approval = state.get("approval")
    if approval is not None and (not allow_approval or not _valid_approval(approval)):
        raise ValueError(invalid_message)

    earlier_artifacts = state.get("earlier_artifacts")
    if earlier_artifacts is not None and not (
        isinstance(earlier_artifacts, list) and len(earlier_artifacts) <= 50 and all(isinstance(item, dict) for item in earlier_artifacts)
    ):
        raise ValueError(invalid_message)

    model_switches = state.get("model_switches")
    if model_switches is not None:
        from response_telemetry import MAX_MODEL_SWITCHES, MODEL_SWITCH_REASONS

        if not (
            isinstance(model_switches, list)
            and len(model_switches) <= MAX_MODEL_SWITCHES
            and all(
                isinstance(item, dict)
                and isinstance(item.get("from_model"), str)
                and bool(item.get("from_model"))
                and isinstance(item.get("to_model"), str)
                and bool(item.get("to_model"))
                and item.get("reason") in MODEL_SWITCH_REASONS
                for item in model_switches
            )
        ):
            raise ValueError(invalid_message)

    work_mode_value = state.get("work_mode")
    if work_mode_value is not None:
        import work_mode as work_mode_mod

        if not work_mode_mod.valid(work_mode_value):
            raise ValueError(invalid_message)

    iteration = state.get("iteration")
    if iteration is not None and (isinstance(iteration, bool) or not isinstance(iteration, int) or iteration < 0):
        raise ValueError(invalid_message)

    partial_text = state.get("partial_text")
    if strict_partial_text and partial_text is not None and not isinstance(partial_text, str):
        raise ValueError(invalid_message)

    tool_activity = state.get("tool_activity")
    if tool_activity is not None and not (
        isinstance(tool_activity, list) and len(tool_activity) <= 100 and all(isinstance(item, dict) for item in tool_activity)
    ):
        raise ValueError(invalid_message)

    validated_state = deepcopy(state)
    validated_state["ask_round"] = ask_round
    return validated_state


def validate_resumable_state(state: Any) -> dict:
    """Kembalikan salinan state sah untuk ``ask_user_question``; tolak state lain dengan pesan generik."""
    return _validate_state(
        state,
        allowed_tool_names=frozenset({"ask_user_question"}),
        invalid_message="Pertanyaan ini sudah tidak valid. Kirim ulang pertanyaanmu.",
        allow_approval=True,
    )


def validate_auto_continue_state(state: Any) -> dict:
    """Kembalikan salinan state sah untuk checkpoint ``auto_continue`` (``resume_loop``); menolak ``approval`` dan state tak valid."""
    return _validate_state(
        state,
        allowed_tool_names=frozenset({"auto_continue"}),
        invalid_message="Auto-continue checkpoint is no longer valid.",
        allow_approval=False,
        strict_partial_text=True,
    )
