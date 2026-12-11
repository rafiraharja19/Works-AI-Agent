import { Lightbulb, Puzzle, Sparkles, SquareCode } from "lucide-react";
import type { ExplainKind } from "@/lib/explain-notes";

/** Ikon dan label jenis catatan Explain (label tetap Inggris, keputusan pemilik 4); dipakai marker, popover, dan kartu margin. */
export const KIND_ICON: Record<ExplainKind, typeof Lightbulb> = { reason: Lightbulb, fun_fact: Sparkles, code_breakdown: SquareCode, context: Puzzle };
export const KIND_LABEL: Record<ExplainKind, string> = { reason: "Why", fun_fact: "Fun fact", code_breakdown: "Code breakdown", context: "Context" };
