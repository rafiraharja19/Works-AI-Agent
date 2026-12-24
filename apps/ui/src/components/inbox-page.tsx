import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge, QueryState, useAction } from "@/components/kit";
import { Bell, CalendarClock, CircleCheck, Hand, Loader2, MessageCircleQuestion, Plug, Puzzle, ShieldAlert, Sparkles, Users, Wallet, Wrench, type LucideIcon } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { AppToolbar } from "@/components/app-toolbar";
import { hideInboxItem, inboxApi, isInboxHidden, type InboxItem, type InboxLink } from "@/lib/inbox-api";
import { mcpApi } from "@/lib/settings-api";
import { pluginsApi } from "@/lib/plugins-api";
import { toolsApi } from "@/lib/tools-api";
import { grantSentence, useQuestionChoices, useSecretRequest } from "@/lib/inbox-question";
import { SecretCard } from "@/components/secret-card/secret-card";
import { cn } from "@/lib/utils";
import { formatWhen } from "@/lib/format-when";

const btnClass = "inline-flex h-[30px] items-center rounded-control border-hairline-strong bg-transparent px-3 text-footnote hover:bg-surface-2";

const keyOf = (item: InboxItem) => item.id.slice(item.id.indexOf(":") + 1);

/** Tautan ke tempat memutuskan: kartu persetujuan tetap di halaman masing-masing (Skills & tools, Settings, chat). */
function ReviewLink({ item }: { item: InboxItem }) {
  const { link } = item;
  // Mockup: kartu pertanyaan chat memakai "Open chat"; semua tombol Inbox netral (tanpa isi biru).
  const label = item.actionable ? (item.kind === "skill" ? "Review and install" : item.kind === "question" ? "Open chat" : "Review") : "Details";
  const linkClass = btnClass;
  if (link.route === "chat") return <Link to="/chat" search={{ c: link.conversation }} className={linkClass}>{label}</Link>;
  // Rute backend "knowledge" = Skills & tools: "waiting" (skill, tool, plugin) membuka halaman tinjaunya sendiri.
  if (link.route === "knowledge") {
    return link.tab === "waiting" ? <Link to="/skills-tools/review/$kind/$name" params={{ kind: item.kind, name: keyOf(item) }} className={linkClass}>{label}</Link> : <Link to="/skills-tools" className={linkClass}>{label}</Link>;
  }
  if (link.route === "tasks") return <Link to="/tasks" search={{ tab: (link.tab ?? "scheduled") as "scheduled" }} className={linkClass}>{label}</Link>;
  return <Link to="/settings" search={{ section: (link.section ?? "models") as "models" }} className={linkClass}>{label}</Link>;
}

const ORIGIN: Record<InboxLink["route"], string> = { chat: "Chat", knowledge: "Skills & tools", tasks: "Tasks", settings: "Settings" };

function iconFor(item: InboxItem): LucideIcon {
  if (item.decision?.job_id) return CalendarClock;
  return { skill: Sparkles, tool: Wrench, plugin: Puzzle, mcp: Plug, profile: Users, question: MessageCircleQuestion, request: Hand, background: item.actionable ? CircleCheck : Loader2, budget: Wallet, screening: ShieldAlert }[item.kind];
}

type Verdict = { label: string; run: () => Promise<unknown>; primary?: boolean };

/** Tombol keputusan per jenis item. Kartu izin memakai opsi kartunya; skill, tool, dan plugin disetujui di halaman tinjau (kodenya dilihat dulu). */
function verdicts(item: InboxItem): Verdict[] {
  const key = keyOf(item);
  const { decision } = item;
  if (decision) {
    // Izin job terjadwal: tanpa "Allow for this chat" (job tidak punya chat yang menunggu); "Add to job permissions" di antara Allow once dan Deny (mockup).
    const options = decision.job_id ? decision.options.filter((option) => option.id !== "approve_session") : decision.options;
    const list: Verdict[] = options.map((option) => ({ label: option.label, primary: option.tone === "primary", run: () => inboxApi.decide(decision, option.id) }));
    const { grant } = decision;
    const first = options[0];
    if (decision.job_id && grant && first) {
      const jobId = decision.job_id;
      list.splice(1, 0, { label: "Add to job permissions", run: async () => { await inboxApi.grantToJob(jobId, grant); await inboxApi.decide(decision, first.id); } });
    }
    return list;
  }
  if (item.kind === "tool") return [{ label: "Reject", run: () => toolsApi.reject(key) }];
  if (item.kind === "plugin") return [{ label: "Reject", run: () => pluginsApi.reject(key) }];
  if (item.kind === "mcp" && !key.endsWith(":changed")) return [{ label: "Approve", primary: true, run: () => mcpApi.approve(key) }, { label: "Deny", run: () => mcpApi.deny(key) }];
  return [];
}

function Row({ item, onDecided, onHide }: { item: InboxItem; onDecided: (item: InboxItem) => void; onHide: () => void }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction({ quiet: true });
  const done = Boolean(item.done);
  const asked = useQuestionChoices(item);
  const secret = useSecretRequest(item);
  const choices = item.actionable && !done ? [...verdicts(item), ...(asked ? asked.options.map((option): Verdict => ({ label: option.label, run: () => inboxApi.answer(asked.pendingId, asked.question, option.label) })) : [])] : [];
  const Icon = iconFor(item);
  const when = item.created_at ? formatWhen(item.created_at) : "";
  const review = done ? null : <ReviewLink item={item} />;
  const reviewFirst = item.kind === "tool" || item.kind === "plugin"; // Review menempati tempat Approve
  return (
    <li className={"mb-2 flex items-start gap-3 rounded-xl border-hairline bg-grouped-card px-3.5 py-3"} data-inbox-item={item.id} data-done={done || undefined}>
      <div className="flex size-[30px] shrink-0 items-center justify-center rounded-lg bg-surface text-muted-foreground" aria-hidden="true">
        <Icon className="size-4" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className={cn("break-words text-callout font-medium", done && "text-muted-foreground")}>{item.title}</span>
          {done ? <Badge tone="good">Done</Badge> : null}
        </div>
        {item.detail && !secret ? <p className="mt-0.5 line-clamp-2 break-words text-footnote leading-normal text-muted-foreground" title={item.detail}>{item.detail}</p> : null}
        {item.decision?.target ? <p className="mt-0.5 line-clamp-2 break-all font-mono text-footnote text-muted-foreground" title={item.decision.target}>{item.decision.target}</p> : null}
        {item.decision?.grant && !done ? <p className="mt-0.5 line-clamp-2 break-all text-footnote text-muted-foreground" title={grantSentence(item.decision.grant, item.decision.target)}>{grantSentence(item.decision.grant, item.decision.target)}</p> : null}
        <p className="mt-1 text-caption text-muted-foreground">{`From ${ORIGIN[item.link.route]}${when ? ` · ${when}` : ""}`}</p>
        {secret ? (
          <SecretCard
            key={secret.pendingId}
            pendingId={secret.pendingId}
            question={secret.question}
            className="mb-0 mt-2"
            onResolve={async (label) => {
              await inboxApi.answer(secret.pendingId, secret.question.question, label);
              const outcome = label === "Cancel" ? "Key not added." : `Saved as ${secret.question.target}`;
              onDecided({ ...item, detail: outcome, outcome });
              await queryClient.invalidateQueries({ queryKey: ["inbox"] });
              return true;
            }}
          />
        ) : null}
        <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label={`Decide: ${item.title}`}>
          {reviewFirst ? review : null}
          {choices.map((choice) => (
            <Button
              key={choice.label}
              variant="secondary"
              size={28}
              className="h-auto min-h-7 max-w-full whitespace-normal [overflow-wrap:anywhere] bg-transparent py-1 text-left font-normal hover:bg-surface-2"
              disabled={busy}
              onClick={async () => {
                if (await run(choice.run)) {
                  onDecided(item);
                  await queryClient.invalidateQueries({ queryKey: ["inbox"] });
                }
              }}
            >
              {choice.label}
            </Button>
          ))}
          {item.kind === "background" && item.actionable && item.background_id ? (
            <Button variant="secondary" size={28} className="bg-transparent font-normal hover:bg-surface-2" onClick={async () => { await inboxApi.markBackgroundSeen(item.background_id as string); await queryClient.invalidateQueries({ queryKey: ["inbox"] }); }}>
              Mark as read
            </Button>
          ) : null}
          {reviewFirst ? null : review}
          {item.kind === "skill" && item.actionable && !done ? (
            <Button variant="secondary" size={28} className="bg-transparent font-normal hover:bg-surface-2" onClick={() => { hideInboxItem(item.id); onHide(); void queryClient.invalidateQueries({ queryKey: ["inbox"] }); }}>
              Not now
            </Button>
          ) : null}
        </div>
      </div>
    </li>
  );
}

const SEC = "mb-1.5 mt-3.5 flex items-center gap-1.5 text-(length:--pane-heading) font-semibold text-foreground";

/** Updates (K14): item informasi tanpa keputusan, gaya `.lst`/`.ln` mockup. Pengaturan kanalnya ada di Settings › Notifications. */
function UpdateRow({ item }: { item: InboxItem }) {
  const Icon = iconFor(item);
  return (
    <li className="flex items-center gap-2.5 border-t-[0.5px] border-border px-3.5 py-2.5 text-callout first:border-t-0" data-inbox-item={item.id}>
      <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="min-w-0 break-words">{item.title}</span>
      {item.detail ? <span className="min-w-0 break-words text-footnote text-muted-foreground">{item.detail}</span> : null}
      <span className="ml-auto flex shrink-0 items-center gap-1.5 text-footnote tabular-nums text-muted-foreground">
        {item.created_at ? formatWhen(item.created_at) : null}
      </span>
    </li>
  );
}

export function InboxPage() {
  const query = useQuery({ queryKey: ["inbox"], queryFn: inboxApi.get, refetchInterval: 15000 });
  // Item yang baru diputuskan di sini tetap tampil sampai backend ikut mengirimnya sebagai Done (struk 24 jam, hanya kartu izin).
  const [decided, setDecided] = useState<InboxItem[]>([]);
  const [, setTick] = useState(0);
  const rerender = () => setTick((n) => n + 1);
  // "Not now" (skill): sembunyi di UI; sumbernya localStorage, `rerender` hanya memicu gambar ulang.
  const items = (query.data?.items ?? []).filter((item) => !(item.kind === "skill" && item.actionable && isInboxHidden(item.id)));
  const known = new Set(items.filter((item) => item.done || item.actionable).map((item) => item.id));
  const doneHere = decided.filter((item) => !known.has(item.id)).map((item): InboxItem => ({ ...item, actionable: false, done: true, decision: undefined }));
  const waiting = items.filter((item) => item.actionable);
  // 26.5: struk backend generik; hasil kartu rahasia yang diputuskan di sini tetap terbaca.
  const finished = [...items.filter((item) => item.done).map((item) => ({ ...item, detail: decided.find((x) => x.id === item.id)?.outcome ?? item.detail })), ...doneHere];
  const running = items.filter((item) => !item.actionable && !item.done && item.kind === "background");
  const recent = items.filter((item) => !item.actionable && !item.done && item.kind !== "background");
  const onDecided = (item: InboxItem) => setDecided((list) => [item, ...list.filter((x) => x.id !== item.id)]);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
    <AppToolbar title="Inbox" />
    <div className="page-scale min-h-0 flex-1 overflow-y-auto bg-grouped">
    <div className="mx-auto flex w-full max-w-3xl flex-col px-6 pb-5 pt-1">
      <QueryState query={query}>
        <section aria-labelledby="waiting-title">
          <h2 id="waiting-title" className={SEC} style={{ marginTop: 0 }}>
            <Hand className="icon-sm" aria-hidden="true" />
            Needs your decision{waiting.length ? ` (${waiting.length})` : ""}
          </h2>
          {waiting.length || finished.length ? (
            <ul>
              {[...waiting, ...finished].map((item) => (
                <Row key={item.id} item={item} onDecided={onDecided} onHide={rerender} />
              ))}
            </ul>
          ) : (
            <EmptyState icon={CircleCheck}>Nothing is waiting for you.</EmptyState>
          )}
        </section>
        {running.length ? (
          <section aria-labelledby="running-title">
            <h2 id="running-title" className={SEC}>
              <Loader2 className="icon-sm" aria-hidden="true" />
              Running in the background
            </h2>
            <ul>
              {running.map((item) => (
                <Row key={item.id} item={item} onDecided={onDecided} onHide={rerender} />
              ))}
            </ul>
          </section>
        ) : null}
        {recent.length ? (
          <section aria-labelledby="recent-title">
            <h2 id="recent-title" className={SEC}>
              <Bell className="icon-sm" aria-hidden="true" />
              Updates
            </h2>
            <ul className="overflow-hidden rounded-xl border-hairline bg-grouped-card">
              {recent.map((item) => (
                <UpdateRow key={item.id} item={item} />
              ))}
            </ul>
          </section>
        ) : null}
      </QueryState>
    </div>
    </div>
    </div>
  );
}
