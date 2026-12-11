import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import { actionDecisionsQueryKey, useActionDecisions } from "@/lib/action-decisions";
import type { ActionDecisionInput } from "@/lib/chat-sse";
import { formatWhen } from "@/lib/format-when";
import { ChatBlock } from "@/components/chat-block";
import { Badge } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { DateTimeField } from "@/components/ui/date-time-field";
import { SegmentedControl } from "@/components/ui/segmented-control";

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

const CATEGORY_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "pribadi", label: "Personal" },
  { value: "pekerjaan", label: "Work" },
  { value: "keuangan", label: "Finance" },
  { value: "kesehatan", label: "Health" },
  { value: "lainnya", label: "Other" },
];

function toDatetimeLocalValue(value: unknown): string {
  if (typeof value !== "string" || !value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const ACTION_KIND_LABEL: Record<string, string> = {
  create: "Create",
  update: "Update",
  complete: "Complete",
  delete: "Delete",
};
const APPLIED_LABEL: Record<string, string> = { create: "✓ Created", update: "✓ Updated" };

const FIELD_LABEL = "block pb-1 pt-2 text-footnote text-muted-foreground first:pt-0";
const FIELD_INPUT =
  "block w-full rounded-control border-[0.5px] border-emphasis bg-background px-2.5 py-1.5 text-body text-foreground placeholder:text-muted-foreground focus-visible:border-muted-foreground";

function DeleteConfirm({
  className = "",
  locked,
  onConfirm,
  onCancel,
  focusCancel,
}: {
  className?: string;
  locked: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  focusCancel?: boolean;
}) {
  return (
    <div data-delete-confirm="" className={`flex flex-wrap items-center justify-end gap-2 ${className}`}>
      <span className="mr-auto flex items-center gap-1 text-footnote text-destructive-text">
        <AlertTriangle className="icon-sm" aria-hidden="true" />
        Delete for sure?
      </span>
      <Button variant="destructive" size={24} disabled={locked} onClick={onConfirm}>
        Yes, delete
      </Button>
      <Button variant="secondary" size={24} autoFocus={focusCancel} onClick={onCancel}>
        Cancel
      </Button>
    </div>
  );
}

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
  const queryClient = useQueryClient();
  const storedDecisions = useActionDecisions(messageId);
  const [results, setResults] = useState<Record<string, OperationResult>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [overrides, setOverrides] = useState<Record<string, Record<string, unknown>>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  // "cancelled" mengembalikan fokus ke Approve all, karena tombol kaki dipasang ulang.
  const [confirmAll, setConfirmAll] = useState<"idle" | "open" | "cancelled">("idle");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  if (!isActionArtifact(artifact)) {
    return <p className="text-footnote text-muted-foreground">{"This artifact's data is incomplete or malformed."}</p>;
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

  /** Hanya untuk "Yes, delete"; keputusan per operasi lain tidak ada di UI (P-6). */
  const approveOne = async (op: ActionOperationData) => {
    setBusy(true);
    setConfirmDeleteId(null);
    const response = await onSubmit([{ id: op.id, decision: "approve", payload_override: overrides[op.id] }]);
    applyResponse(response);
    setBusy(false);
  };

  const submitAll = async (decision: "approve" | "reject") => {
    setBusy(true);
    setConfirmDeleteId(null);
    setConfirmAll("idle");
    const decisions: ActionDecisionInput[] = pendingOps.map((op) => ({
      id: op.id,
      decision,
      payload_override: decision === "approve" ? overrides[op.id] : undefined,
    }));
    const response = await onSubmit(decisions);
    applyResponse(response);
    setBusy(false);
  };

  /** Approve all yang memuat hapus meminta konfirmasi: satu hapus tersisa di barisnya, selain itu di kaki. */
  const approveAll = () => {
    if (!pendingOps.some((op) => op.kind === "delete")) return void submitAll("approve");
    setEditingId(null);
    if (pendingOps.length === 1) setConfirmDeleteId(pendingOps[0]!.id);
    else setConfirmAll("open");
  };

  const editingPending = pendingOps.some((op) => op.id === editingId);
  const setOverride = (id: string, patch: Record<string, unknown>) =>
    setOverrides((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));

  return (
    <ChatBlock
      type="action"
      title="Proposed changes"
      typeLabel={`${operations.length} ${operations.length === 1 ? "action" : "actions"}`}
      className="bg-card"
      flush
      footer={
        pendingOps.length === 0 ? null : confirmAll === "open" ? (
          <DeleteConfirm
            locked={locked}
            focusCancel
            onConfirm={() => void submitAll("approve")}
            onCancel={() => setConfirmAll("cancelled")}
          />
        ) : (
          <div className="flex flex-wrap items-center justify-end gap-2">
            {error && <p role="alert" className="mr-auto text-destructive-text">Failed to send decision, try again.</p>}
            <Button variant="secondary" size={24} disabled={locked} onClick={() => void submitAll("reject")}>
              Reject all
            </Button>
            <Button
              variant="primary"
              size={24}
              autoFocus={confirmAll === "cancelled"}
              disabled={locked || editingPending}
              onClick={approveAll}
            >
              Approve all
            </Button>
          </div>
        )
      }
    >
      <ul>
        {operations.map((op) => {
          const result = decided[op.id];
          const isEditing = !result && editingId === op.id;
          const isConfirming = !result && confirmDeleteId === op.id;
          const hasFields = op.kind === "create" || op.kind === "update";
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
          // `in`, bukan `??`: tenggat yang dikosongkan (null) tidak boleh kembali ke nilai lama.
          const dueAtValue = toDatetimeLocalValue("due_at" in override ? override.due_at : op.payload.due_at);
          const subtitle = [
            CATEGORY_OPTIONS.find((c) => c.value === categoryValue)?.label ?? categoryValue,
            dueAtValue && `due ${formatWhen(dueAtValue)}`,
          ]
            .filter(Boolean)
            .join(" · ");

          // Create/update: sebaris dengan kategori (mockup). Complete/delete tanpa isian: di bawah ringkasan.
          const doneButton = (
            <Button variant="secondary" size={24} className="ml-auto shrink-0" onClick={() => setEditingId(null)}>
              Done editing
            </Button>
          );

          return (
            <li
              key={op.id}
              data-action-row={op.id}
              className="flex min-h-11 items-start gap-2.5 border-t-[0.5px] border-border px-(--card-pad-x) py-[9px] first:border-t-0"
            >
              <span className="mt-0.5 flex shrink-0">
                <Badge tone={op.kind === "delete" ? "bad" : "neutral"}>{ACTION_KIND_LABEL[op.kind] ?? "Create"}</Badge>
              </span>
              <div className="min-w-0 flex-1">
                {isEditing && hasFields ? (
                  <>
                    <span aria-hidden="true" className={FIELD_LABEL}>Title</span>
                    <input
                      type="text"
                      value={titleValue}
                      onChange={(e) => setOverride(op.id, { title: e.target.value })}
                      placeholder="Title"
                      aria-label="Title"
                      className={FIELD_INPUT}
                    />
                    <span aria-hidden="true" className={FIELD_LABEL}>Detail (optional)</span>
                    <textarea
                      value={detailValue}
                      onChange={(e) => setOverride(op.id, { detail: e.target.value })}
                      placeholder="Detail (optional)"
                      aria-label="Detail (optional)"
                      rows={1}
                      className={`${FIELD_INPUT} resize-y`}
                    />
                    <DateTimeField
                      aria-label="Due date"
                      value={dueAtValue}
                      onChange={(next) => setOverride(op.id, { due_at: next ? new Date(next).toISOString() : null })}
                      className="mt-2 h-7 w-56 text-footnote"
                    />
                    <div className="mt-2 flex flex-wrap items-center gap-2 md:flex-nowrap">
                      <SegmentedControl
                        label="Category"
                        value={categoryValue}
                        onChange={(next) => setOverride(op.id, { category: next })}
                        options={[{ value: "", label: "No category" }, ...CATEGORY_OPTIONS]}
                        // Dari 768 px satu baris dengan tombol (mockup): segmen dirapatkan, digulir mendatar bila kolom lebih sempit.
                        className="flex-wrap *:flex-auto md:min-w-0 md:flex-nowrap md:overflow-x-auto md:overflow-y-hidden md:*:px-2"
                      />
                      {doneButton}
                    </div>
                  </>
                ) : (
                  <>
                    <p className="break-words text-body text-foreground">{op.summary}</p>
                    {subtitle && (
                      <p data-action-subtitle="" className="break-words text-footnote leading-[1.45] text-muted-foreground">{subtitle}</p>
                    )}
                  </>
                )}
                {isConfirming ? (
                  <DeleteConfirm
                    className="mt-2"
                    locked={locked}
                    onConfirm={() => void approveOne(op)}
                    onCancel={() => setConfirmDeleteId(null)}
                  />
                ) : isEditing && !hasFields ? (
                  <div className="mt-2 flex">{doneButton}</div>
                ) : null}
              </div>
              {result ? (
                <p
                  className={`max-w-[45%] shrink-0 break-words text-right text-control ${
                    result.status === "applied"
                      ? "text-success"
                      : result.status === "failed"
                        ? "text-destructive-text"
                        : "text-muted-foreground"
                  }`}
                >
                  {result.status === "applied" && (APPLIED_LABEL[op.kind] ?? "✓ Applied")}
                  {result.status === "rejected" && "Cancelled"}
                  {result.status === "failed" && (result.detail || "Failed to process")}
                </p>
              ) : isEditing || isConfirming ? null : (
                <Button
                  variant="plain"
                  size={24}
                  className="shrink-0 text-accent-link"
                  disabled={locked}
                  onClick={() => {
                    setConfirmDeleteId(null);
                    setConfirmAll("idle");
                    setEditingId(op.id);
                  }}
                >
                  Edit
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </ChatBlock>
  );
}
