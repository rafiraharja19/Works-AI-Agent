import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import { actionDecisionsQueryKey, useActionDecisions } from "@/lib/action-decisions";
import { useI18n, type Translate } from "@/lib/i18n";
import type { ActionDecisionInput } from "@/lib/chat-sse";
import { NativeSelect, UnstyledButton } from "@/components/ui/unstyled";
import { buttonVariants } from "@/components/ui/button";

type ActionOperationData = {
  id: string;
  kind: "create" | "update" | "complete" | "delete";
  resource: string;
  summary: string;
  payload: Record<string, unknown>;
};
type ActionArtifactData = { operations: ActionOperationData[] };

function isActionArtifact(artifact: Record<string, unknown>): artifact is ActionArtifactData {
  return (
    Array.isArray(artifact.operations) &&
    artifact.operations.length > 0 &&
    artifact.operations.every((op) => {
      if (typeof op !== "object" || op === null) return false;
      const o = op as Record<string, unknown>;
      return (
        typeof o.id === "string" &&
        typeof o.kind === "string" &&
        typeof o.summary === "string" &&
        typeof o.payload === "object" &&
        o.payload !== null
      );
    })
  );
}

type OperationResult = { status: string; detail?: string };
type ActionResponse = {
  ok: boolean;
  results?: Array<{ id: string; status: string; detail?: string }>;
};

function categoryOptions(t: Translate): Array<{ value: string; label: string }> {
  return [
    { value: "pribadi", label: t("cat.pribadi") },
    { value: "pekerjaan", label: t("cat.work") },
    { value: "keuangan", label: t("cat.finance") },
    { value: "kesehatan", label: t("cat.health") },
    { value: "lainnya", label: t("cat.other") },
  ];
}

function toDatetimeLocalValue(value: unknown): string {
  if (typeof value !== "string" || !value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const ACTION_KIND_LABEL = {
  create: "bot.actionKindCreate",
  update: "bot.actionKindUpdate",
  complete: "bot.actionKindComplete",
  delete: "bot.actionKindDelete",
} as const;

export function ChatArtifactAction({
  artifact,
  messageId,
  disabled,
  onSubmit,
}: {
  artifact: Record<string, unknown>;
  /** ID pesan di database; dipakai untuk memuat keputusan yang sudah tersimpan (tetap tampil setelah muat ulang). */
  messageId?: string;
  disabled?: boolean;
  onSubmit: (decisions: ActionDecisionInput[]) => Promise<ActionResponse>;
}) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const storedDecisions = useActionDecisions(messageId);
  const CATEGORY_OPTIONS = categoryOptions(t);
  const [results, setResults] = useState<Record<string, OperationResult>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [overrides, setOverrides] = useState<Record<string, Record<string, unknown>>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  if (!isActionArtifact(artifact)) {
    return <p className="text-footnote text-muted-foreground">{t("bot.artifactInvalid")}</p>;
  }
  const operations = artifact.operations;
  // Keputusan tersimpan menjadi dasar; hasil dari sesi ini menimpanya.
  const decided: Record<string, OperationResult> = { ...storedDecisions.data, ...results };
  const pendingOps = operations.filter((op) => !decided[op.id]);
  // Selama keputusan tersimpan belum termuat, tombol dikunci agar tidak tampil lalu hilang.
  const locked = Boolean(disabled) || busy || storedDecisions.isLoading;

  const applyResponse = (response: ActionResponse) => {
    if (!response.ok) {
      setError(true);
      return;
    }
    setError(false);
    if (!response.results) return;
    setResults((prev) => {
      const next = { ...prev };
      for (const item of response.results!)
        next[item.id] = { status: item.status, detail: item.detail };
      return next;
    });
    if (messageId) {
      void queryClient.invalidateQueries({ queryKey: actionDecisionsQueryKey(messageId) });
    }
  };

  const submitOne = async (op: ActionOperationData, decision: "approve" | "reject") => {
    setBusy(true);
    setConfirmDeleteId(null);
    const response = await onSubmit([
      {
        id: op.id,
        decision,
        payload_override: decision === "approve" ? overrides[op.id] : undefined,
      },
    ]);
    applyResponse(response);
    setBusy(false);
  };

  const approveAll = async () => {
    setBusy(true);
    const decisions: ActionDecisionInput[] = pendingOps.map((op) => ({
      id: op.id,
      decision: "approve",
      payload_override: overrides[op.id],
    }));
    const response = await onSubmit(decisions);
    applyResponse(response);
    setBusy(false);
  };

  return (
    <div className="space-y-3 rounded-xl border border-accent/30 bg-surface p-4">
      {pendingOps.length > 1 && (
        <UnstyledButton
          type="button"
          disabled={locked}
          onClick={() => void approveAll()}
          className={buttonVariants({ variant: "primary", size: "sm", className: "w-full text-footnote" })}
        >
          {t("bot.artifactActionApproveAll")}
        </UnstyledButton>
      )}
      <div className="space-y-2">
        {operations.map((op) => {
          const result = decided[op.id];
          const isEditing = editingId === op.id;
          const isEditable = op.kind === "create" || op.kind === "update";
          const override = overrides[op.id] ?? {};
          const titleValue =
            (override.title as string | undefined) ??
            (op.payload.title as string | undefined) ??
            "";
          const detailValue =
            (override.detail as string | undefined) ??
            (op.payload.detail as string | undefined) ??
            "";
          const categoryValue =
            (override.category as string | undefined) ??
            (op.payload.category as string | undefined) ??
            "";
          const dueAtValue = toDatetimeLocalValue(override.due_at ?? op.payload.due_at);

          return (
            <div key={op.id} className="space-y-2 rounded-lg border border-border p-3">
              <div className="flex items-start justify-between gap-2">
                <p className="text-body text-foreground">{op.summary}</p>
                <span className="shrink-0 rounded-full bg-surface-2 px-2 py-0.5 text-footnote font-mono uppercase text-muted-foreground">
                  {t(ACTION_KIND_LABEL[op.kind] ?? "bot.actionKindCreate")}
                </span>
              </div>

              {result ? (
                <p
                  className={`text-footnote ${
                    result.status === "applied"
                      ? "text-accent-link"
                      : result.status === "failed"
                        ? "text-destructive-text"
                        : "text-muted-foreground"
                  }`}
                >
                  {result.status === "applied" && t("bot.artifactActionApplied")}
                  {result.status === "rejected" && t("bot.artifactActionRejected")}
                  {result.status === "failed" && (result.detail || t("bot.artifactActionFailed"))}
                </p>
              ) : isEditing ? (
                <div className="space-y-2">
                  <input
                    type="text"
                    value={titleValue}
                    onChange={(e) =>
                      setOverrides((prev) => ({
                        ...prev,
                        [op.id]: { ...prev[op.id], title: e.target.value },
                      }))
                    }
                    placeholder={t("bot.artifactActionFieldTitle")}
                    aria-label={t("bot.artifactActionFieldTitle")}
                    className="input-field w-full text-footnote"
                  />
                  <textarea
                    value={detailValue}
                    onChange={(e) =>
                      setOverrides((prev) => ({
                        ...prev,
                        [op.id]: { ...prev[op.id], detail: e.target.value },
                      }))
                    }
                    placeholder={t("bot.artifactActionFieldDetail")}
                    aria-label={t("bot.artifactActionFieldDetail")}
                    rows={2}
                    className="input-field w-full text-footnote"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <NativeSelect
                      value={categoryValue}
                      aria-label={t("bot.artifactActionFieldCategory")}
                      onChange={(e) =>
                        setOverrides((prev) => ({
                          ...prev,
                          [op.id]: { ...prev[op.id], category: e.target.value },
                        }))
                      }
                      className="input-field text-footnote"
                    >
                      <option value="">{t("bot.artifactActionFieldCategoryNone")}</option>
                      {CATEGORY_OPTIONS.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </NativeSelect>
                    <input
                      type="datetime-local"
                      aria-label={t("bot.artifactActionFieldDueDate")}
                      value={dueAtValue}
                      onChange={(e) =>
                        setOverrides((prev) => ({
                          ...prev,
                          [op.id]: {
                            ...prev[op.id],
                            due_at: e.target.value ? new Date(e.target.value).toISOString() : null,
                          },
                        }))
                      }
                      className="input-field text-footnote"
                    />
                  </div>
                  <UnstyledButton
                    type="button"
                    onClick={() => setEditingId(null)}
                    className={buttonVariants({ variant: "secondary", size: "sm", className: "w-full text-footnote" })}
                  >
                    {t("bot.artifactActionEditDone")}
                  </UnstyledButton>
                </div>
              ) : confirmDeleteId === op.id ? (
                <div className="flex items-center gap-2">
                  <span className="flex items-center gap-1 text-footnote text-destructive-text">
                    <AlertTriangle className="size-3.5" />
                    {t("bot.artifactActionConfirmDelete")}
                  </span>
                  <UnstyledButton
                    type="button"
                    disabled={locked}
                    onClick={() => void submitOne(op, "approve")}
                    className={buttonVariants({ variant: "primary", size: "sm", className: "ml-auto shrink-0 px-2 py-1 text-footnote" })}
                  >
                    {t("bot.artifactActionConfirmYes")}
                  </UnstyledButton>
                  <UnstyledButton
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    className={buttonVariants({ variant: "secondary", size: "sm", className: "shrink-0 px-2 py-1 text-footnote" })}
                  >
                    {t("bot.artifactActionConfirmNo")}
                  </UnstyledButton>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  {isEditable && (
                    <UnstyledButton
                      type="button"
                      disabled={locked}
                      onClick={() => setEditingId(op.id)}
                      className={buttonVariants({ variant: "secondary", size: "sm", className: "px-2 py-1 text-footnote" })}
                    >
                      {t("bot.artifactActionEdit")}
                    </UnstyledButton>
                  )}
                  <UnstyledButton
                    type="button"
                    disabled={locked}
                    onClick={() =>
                      op.kind === "delete"
                        ? setConfirmDeleteId(op.id)
                        : void submitOne(op, "approve")
                    }
                    className={buttonVariants({ variant: "primary", size: "sm", className: "px-2 py-1 text-footnote" })}
                  >
                    {t("bot.artifactActionApprove")}
                  </UnstyledButton>
                  <UnstyledButton
                    type="button"
                    disabled={locked}
                    onClick={() => void submitOne(op, "reject")}
                    className={buttonVariants({ variant: "secondary", size: "sm", className: "px-2 py-1 text-footnote" })}
                  >
                    {t("bot.artifactActionReject")}
                  </UnstyledButton>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {error && <p className="text-footnote text-destructive-text">{t("bot.artifactActionError")}</p>}
    </div>
  );
}
