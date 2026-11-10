import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { AlertTriangle, ChevronDown, ChevronUp, CircleCheck, CircleX, Clock, ClockAlert, Copy, FileDiff, FileText, FolderOpen, Terminal, Undo2 } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import type { AskUserQuestionAnswerInput, AskUserQuestionItem, AskUserQuestionOption } from "@/lib/chat-sse";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/icon-button";
import { ChatDiffView } from "@/components/chat-diff-view";
import { CommandBlock, DiffBlock } from "@/components/question-card/approval-blocks";
import { cn } from "@/lib/utils";
import { approvalTitle, cardKind, formatCountdown, parsePlan, remainingSeconds, type CardKind } from "@/components/question-card/card-utils";

/**
 * Kartu pertanyaan/izin/rencana (K2, 14b.16b). Dirender INLINE di giliran asisten pemiliknya, bukan di atas composer: tanpa batas tinggi
 * kartu dan tanpa gulir bersarang; hanya blok detail (kode/diff/perintah) dibatasi 320 px. Jenis kartu dari `kind` (kartu lama: dari `header`).
 */
type StepAnswer = { selected: string[]; otherText: string; otherActive?: boolean };
/** Kartu persetujuan dengan diff: teks pertanyaan hanya kepalanya (ringkasan); diff tampil di ChatDiffView, bukan diulang sebagai teks. */
function headline(question: AskUserQuestionItem): string {
  return question.diff ? question.question.split("\n\n")[0]! : question.question;
}

function hasSelection(answer?: StepAnswer): boolean {
  if (!answer) return false;
  return answer.selected.length > 0 || answer.otherText.trim().length > 0;
}

/** Kartu izin menjawab dengan `id` opsi; pertanyaan biasa dengan label (model membaca label itu). */
const optionValue = (kind: CardKind, option: AskUserQuestionOption) => (kind === "approval" ? (option.id ?? option.label) : option.label);

function labelFor(question: AskUserQuestionItem, value: string): string {
  return question.options.find((option) => option.id === value || option.label === value)?.label ?? value;
}

/** Baris jejak setelah kartu dijawab (mockup 0.2): satu baris 13px tanpa kartu; "Show" membuka rincian. */
export function QuestionAnswered({ questions, answers }: { questions: AskUserQuestionItem[]; answers: AskUserQuestionAnswerInput[] }) {
  const describe = (answer: AskUserQuestionAnswerInput, index: number) =>
    [...answer.selected.map((value) => (questions[index] ? labelFor(questions[index]!, value) : value)), answer.other_text].filter(Boolean).join(", ");
  const brief = answers
    .map((answer, index) => {
      const text = describe(answer, index);
      const header = questions[index]?.header;
      return text && header && answers.length > 1 ? `${header}: ${text}` : text;
    })
    .filter(Boolean)
    .join(" · ");
  return (
    <details className="group text-callout text-muted-foreground" data-ask-summary="">
      <summary className="flex cursor-pointer list-none items-center gap-1.5">
        <CircleCheck className="icon-md shrink-0" aria-hidden="true" />
        <span className="min-w-0 truncate">Answered{brief ? ` · ${brief}` : ""}</span>
        <span className="ml-1.5 shrink-0 text-accent-link group-open:hidden">Show</span>
        <span className="ml-1.5 hidden shrink-0 text-accent-link group-open:inline">Hide</span>
      </summary>
      <dl className="space-y-2 pb-1 pl-6 pt-2">
        {answers.map((answer, index) => (
          <div key={index}>
            <dt className="font-semibold text-foreground">{questions[index]?.question ?? answer.question}</dt>
            <dd className="mt-0.5">{describe(answer, index) || "Skipped"}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

/** Baris jejak kartu yang tidak dijawab karena giliran dihentikan (mockup 0.2). */
export function QuestionCancelled({ question }: { question: string }) {
  return (
    <p role="status" data-ask-cancelled="" className="flex items-center gap-1.5 text-callout text-muted-foreground">
      <CircleX className="icon-md shrink-0" aria-hidden="true" />
      <span className="min-w-0 truncate">Cancelled · {question.split("\n")[0]}</span>
    </p>
  );
}

/** Detik tersisa sampai `expiresAt` (diperbarui tiap detik); `null` bila kartu tanpa batas waktu. */
function useSecondsLeft(expiresAt: string | null | undefined, active: boolean): number | null {
  const tracking = active && Boolean(expiresAt);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!tracking) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [tracking]);
  return tracking ? remainingSeconds(expiresAt, now) : null;
}

function DetailBlock({ question }: { question: AskUserQuestionItem }) {
  const detail = question.detail;
  const diff = question.diff ?? (detail?.type === "diff" ? detail.text : undefined);
  if (!diff && !detail) return null;
  const text = diff ?? detail!.text;
  // Hanya blok ini yang menggulir (kartu dibatasi 40% tinggi jendela); Copy tetap terlihat di kepala blok.
  return (
    <div data-detail="" className="flex max-h-[max(4.5rem,calc(40vh-12rem))] min-h-[4.5rem] flex-1 flex-col overflow-hidden rounded-lg border border-border bg-surface-2">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border px-3 py-1 text-footnote text-muted-foreground">
        <span>{diff ? "Proposed changes" : "Details"}</span>
        <IconButton size="sm" label="Copy" onClick={() => void navigator.clipboard?.writeText(text)}>
          <Copy aria-hidden />
        </IconButton>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        {diff ? <ChatDiffView diff={diff} className="max-h-none rounded-none border-0" /> : <pre className="whitespace-pre-wrap break-words p-3 font-mono text-footnote text-foreground">{detail!.text}</pre>}
      </div>
    </div>
  );
}

/** Blok detail kartu izin (mockup 0.2): diff berwarna untuk edit, selain itu blok perintah bergaya editor (perintah, kode, atau jalur target). */
function ApprovalDetail({ question }: { question: AskUserQuestionItem }) {
  const diff = question.diff ?? (question.detail?.type === "diff" ? question.detail.text : undefined);
  if (diff) return <DiffBlock diff={diff} />;
  const text = question.detail?.text ?? question.target;
  return text ? <CommandBlock text={text} /> : null;
}

const DIFF_TOOLS = new Set(["write_file", "edit_file"]);

function PlanBody({ id, text }: { id: string; text: string }) {
  const plan = parsePlan(text);
  if (!plan) {
    return (
      <p id={id} className="whitespace-pre-line text-body leading-relaxed text-foreground">
        {text}
      </p>
    );
  }
  const files = plan.steps.reduce((total, step) => total + step.paths.length, 0);
  const commands = plan.steps.reduce((total, step) => total + step.commands.length, 0);
  return (
    <div data-testid="plan-structured" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <span className="text-footnote text-muted-foreground">
          {plan.steps.length} steps · {files} files · {commands} commands
        </span>
        <p id={id} className="text-headline font-semibold leading-snug text-foreground">
          {plan.goal}
        </p>
      </div>
      <ol className="flex flex-col gap-2.5">
        {plan.steps.map((step, index) => (
          <li key={index} className="flex items-start gap-2.5">
            <span aria-hidden="true" className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border border-border-strong text-footnote text-muted-foreground">
              {index + 1}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-body text-foreground">{step.text}</p>
              {step.paths.length + step.commands.length > 0 ? (
                <div className="mt-1 flex flex-wrap gap-1">
                  {step.paths.map((path) => (
                    <span key={`p-${path}`} className="inline-flex max-w-full items-center gap-1 rounded-md border border-border bg-surface-2 px-1.5 py-0.5 font-mono text-footnote text-muted-foreground">
                      <FileText className="icon-sm shrink-0" aria-hidden="true" />
                      <span className="truncate">{path}</span>
                    </span>
                  ))}
                  {step.commands.map((command) => (
                    <span key={`c-${command}`} className="inline-flex max-w-full items-center gap-1 rounded-md border border-border bg-surface-2 px-1.5 py-0.5 font-mono text-footnote text-muted-foreground">
                      <Terminal className="icon-sm shrink-0" aria-hidden="true" />
                      <span className="truncate">{command}</span>
                    </span>
                  ))}
                </div>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
      {plan.risks.length > 0 || plan.rollback ? (
        <div className="grid gap-2 sm:grid-cols-2">
          {plan.risks.length > 0 ? (
            <div className="rounded-lg bg-status-warning-bg px-3 py-2 text-body text-status-warning-text">
              <p className="mb-0.5 flex items-center gap-1 font-semibold">
                <AlertTriangle className="icon-sm" aria-hidden="true" /> Risks
              </p>
              <ul className="list-disc pl-4">
                {plan.risks.map((risk) => (
                  <li key={risk}>{risk}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {plan.rollback ? (
            <div className="rounded-lg bg-surface-2 px-3 py-2 text-body text-muted-foreground">
              <p className="mb-0.5 flex items-center gap-1 font-semibold text-foreground">
                <Undo2 className="icon-sm" aria-hidden="true" /> How to undo
              </p>
              {plan.rollback}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** Tombol keputusan utama sesuai mockup: putih di tema gelap, gelap di tema terang. */
const SOLID_BUTTON = "bg-foreground text-background hover:bg-foreground/90 active:bg-foreground/80";

export function QuestionCard({
  questions,
  disabled,
  onSubmit,
  composerAnswers = false,
  onOther,
  failed = false,
  retryAnswers,
  onExpired,
}: {
  questions: AskUserQuestionItem[];
  disabled?: boolean;
  /** Teks yang diketik di composer menjawab kartu ini; "Other" memindahkan fokus ke composer, bukan membuka kotak input kedua. */
  composerAnswers?: boolean;
  onOther?: () => void;
  /** Jawaban sudah dicoba ulang otomatis dan tetap gagal: tampilkan "Couldn't send your answer" + Retry sejak awal. */
  failed?: boolean;
  retryAnswers?: AskUserQuestionAnswerInput[];
  onSubmit: (answers: AskUserQuestionAnswerInput[]) => void | boolean | Promise<void | boolean>;
  /** Tidak dipakai lagi sejak 7.2 (× di header dihapus; melewati pertanyaan lewat composer). Dipertahankan agar pemanggil tidak berubah. */
  onClose?: () => void;
  /** Kartu izin habis waktu: pemanggil menyembunyikan pil "waiting". */
  onExpired?: () => void;
}) {
  const { t } = useI18n();
  const [stepIndex, setStepIndex] = useState(0);
  const [answersByStep, setAnswersByStep] = useState<Record<number, StepAnswer>>({});
  const [submitting, setSubmitting] = useState(false);
  const [sendFailed, setSendFailed] = useState(failed);
  const [needChoice, setNeedChoice] = useState(false);
  const lastPayload = useRef<AskUserQuestionAnswerInput[] | null>(retryAnswers ?? null);
  const questionId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  // Muncul: gulir ke tampilan dan fokus ke opsi pertama, kecuali pengguna sedang mengetik di composer (16c/16d).
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    root.scrollIntoView?.({ block: "nearest" }); // jsdom tidak punya scrollIntoView
    const composerInput = document.querySelector<HTMLElement>("[data-composer-input]");
    const typing = document.activeElement === composerInput && Boolean(composerInput?.textContent?.trim());
    if (!typing) root.querySelector<HTMLElement>("[data-option]")?.focus({ preventScroll: true });
  }, []);
  const question = questions[stepIndex];
  const kind = question ? cardKind(question) : "question";
  const secondsLeft = useSecondsLeft(question?.expires_at, kind === "approval");

  const expired = secondsLeft === 0;
  useEffect(() => {
    if (expired) onExpired?.();
  }, [expired, onExpired]);
  if (!question) return null;
  const isLast = stepIndex === questions.length - 1;
  const locked = Boolean(disabled) || submitting || expired;

  const send = async (payload: AskUserQuestionAnswerInput[]) => {
    if (disabled || submitting) return;
    lastPayload.current = payload;
    setSubmitting(true);
    setSendFailed(false);
    try {
      const result = await onSubmit(payload);
      if (result === false) throw new Error("Submit rejected");
    } catch {
      setSendFailed(true);
    } finally {
      setSubmitting(false);
    }
  };

  const finish = (allAnswers: Record<number, StepAnswer>) =>
    send(
      questions.map((q, index) => {
        const a = allAnswers[index] ?? { selected: [], otherText: "" };
        return { question: q.question, selected: a.selected, other_text: a.otherText.trim() || null };
      }),
    );

  const commitAndAdvance = (answer: StepAnswer) => {
    if (locked) return;
    const nextAnswers = { ...answersByStep, [stepIndex]: answer };
    setAnswersByStep(nextAnswers);
    if (isLast) void finish(nextAnswers);
    else setStepIndex(stepIndex + 1);
  };

  const skip = () => commitAndAdvance({ selected: [], otherText: "" });
  /** Next/Submit: tanpa pilihan menampilkan galat inline "Choose an option first" (tombol tidak dinonaktifkan). */
  const advance = () => {
    const answer = answersByStep[stepIndex];
    if (!hasSelection(answer)) return setNeedChoice(true);
    setNeedChoice(false);
    commitAndAdvance(answer!);
  };
  const back = () => {
    setNeedChoice(false);
    if (stepIndex > 0) setStepIndex(stepIndex - 1);
  };
  const decide = (option: AskUserQuestionOption) => commitAndAdvance({ selected: [optionValue(kind, option)], otherText: "" });
  const primaryOption = question.options.find((option) => option.tone === "primary") ?? question.options[0];
  // Konfirmasi sederhana: tepat dua opsi pada pertanyaan satu pilihan (AS-57). Kartu izin dan selebihnya tetap baris bernomor.
  const confirmPair = kind === "question" && questions.length === 1 && question.options.length === 2 && !question.multiSelect && !question.rank && !question.input_type;
  const immediate = kind === "approval" && !question.multiSelect && !question.rank && !question.input_type;

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (locked) return;
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      if ((confirmPair || immediate) && primaryOption) decide(primaryOption);
      else advance();
      return;
    }
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
    if (!question.rank && /^[1-9]$/.test(event.key) && question.options[Number(event.key) - 1]) {
      event.preventDefault();
      const option = question.options[Number(event.key) - 1]!;
      if (confirmPair || immediate) return decide(option);
      const current = answersByStep[stepIndex]?.selected ?? [];
      const selected = question.multiSelect ? (current.includes(option.label) ? current.filter((item) => item !== option.label) : [...current, option.label]) : [option.label];
      setNeedChoice(false);
      setAnswersByStep((prev) => ({ ...prev, [stepIndex]: { selected, otherText: "" } }));
    }
    if (event.key === "Enter" && hasSelection(answersByStep[stepIndex])) {
      if (event.target instanceof Element && event.target.closest("button")) return;
      event.preventDefault();
      commitAndAdvance(answersByStep[stepIndex]!);
    }
  };

  // Konfirmasi: baris pertama = judul, sisanya deskripsi (mockup 0.2).
  const [confirmTitle = "", ...confirmRest] = headline(question).split("\n");
  const confirmDescription = confirmRest.join("\n").trim();
  const toolApproval = kind === "approval" && Boolean(question.tool);
  const chip = kind === "approval" ? "Permission" : kind === "plan" ? "Plan" : question.header || "Question";
  const body =
    toolApproval ? (
      <>
        {question.reason ? <p className="mb-2 mt-1 text-callout text-muted-foreground">{question.reason}</p> : null}
        <div className={question.reason ? undefined : "mt-2"}>
          <ApprovalDetail question={question} />
        </div>
      </>
    ) : kind === "plan" ? (
      <div className="max-h-[max(4.5rem,calc(40vh-12rem))] min-h-[4.5rem] overflow-auto" data-testid="plan-card">
        <PlanBody id={questionId} text={question.detail?.text ?? headline(question)} />
      </div>
    ) : kind === "approval" ? (
      <div className="max-h-[max(4.5rem,calc(40vh-12rem))] min-h-[4.5rem] overflow-auto rounded-lg border border-border bg-surface-2 p-3" data-detail="">
        <p id={questionId} className="whitespace-pre-wrap break-words font-mono text-footnote leading-snug text-foreground">
          {headline(question)}
        </p>
      </div>
    ) : confirmPair ? (
      <>
        <p id={questionId} className="whitespace-pre-line text-headline font-medium leading-snug text-foreground">
          {confirmTitle}
        </p>
        {confirmDescription ? <p className="mt-1 text-callout text-muted-foreground">{confirmDescription}</p> : null}
      </>
    ) : (
      <p id={questionId} className="mb-2 whitespace-pre-line text-headline font-medium leading-snug text-foreground">
        {headline(question)}
      </p>
    );

  if (expired && toolApproval) {
    return (
      <div ref={rootRef} role="group" aria-labelledby={questionId} data-question-card data-kind={kind} data-expired="" className="mb-2 mt-1 flex flex-col rounded-xl border-[0.5px] border-border bg-background px-4 py-3.5">
        <div className="flex items-center justify-between gap-2 text-callout text-muted-foreground">
          <span id={questionId} className="flex min-w-0 items-center gap-1.5">
            {DIFF_TOOLS.has(question.tool!) ? <FileDiff className="icon-md shrink-0" aria-hidden="true" /> : question.tool === "outside_access" ? <FolderOpen className="icon-md shrink-0" aria-hidden="true" /> : <Terminal className="icon-md shrink-0" aria-hidden="true" />}
            {approvalTitle(question.tool!)}
          </span>
          <span role="timer" className="flex items-center gap-1.5">
            <ClockAlert className="icon-md" aria-hidden="true" />
            Expired
          </span>
        </div>
        <div className="mt-2 opacity-40">
          <ApprovalDetail question={question} />
        </div>
        <p role="status" className="mt-2 text-callout text-muted-foreground">
          The {DIFF_TOOLS.has(question.tool!) ? "change" : question.tool === "outside_access" ? "access" : "command"} was not {DIFF_TOOLS.has(question.tool!) ? "applied" : question.tool === "outside_access" ? "granted" : "run"}
        </p>
      </div>
    );
  }

  return (
    <div ref={rootRef} role="group" aria-labelledby={questionId} data-question-card data-kind={kind} onKeyDown={onKeyDown} className={cn(
        "flex flex-col rounded-xl",
        kind === "question" || toolApproval ? "mb-2 mt-1 border-[0.5px] border-border bg-background px-4 py-3.5" : "gap-2.5 border border-border bg-surface p-3 sm:p-4",
      )}
    >
      <p className="sr-only" aria-live="polite">
        {t("bot.askUserQuestionStep", { current: stepIndex + 1, total: questions.length })}
      </p>
      {confirmPair ? null : <div className={cn("flex shrink-0 items-center justify-between gap-2", kind === "question" && "mb-1")}>
        <span id={toolApproval ? questionId : undefined} className={cn("flex min-w-0 items-center gap-1.5", kind === "question" ? "text-callout" : toolApproval ? "text-callout" : "text-footnote", "text-muted-foreground")}>
          {toolApproval ? (DIFF_TOOLS.has(question.tool!) ? <FileDiff className="icon-md shrink-0" aria-hidden="true" /> : question.tool === "outside_access" ? <FolderOpen className="icon-md shrink-0" aria-hidden="true" /> : <Terminal className="icon-md shrink-0" aria-hidden="true" />) : null}
          {kind === "approval" && question.tool ? approvalTitle(question.tool) : chip}
          {toolApproval && DIFF_TOOLS.has(question.tool!) && question.target ? <span className="ml-1 truncate font-mono text-footnote text-foreground">{question.target}</span> : null}
        </span>
        <div className="flex items-center gap-1">
          {secondsLeft !== null ? (
            <span className="flex items-center gap-1.5 text-callout text-muted-foreground" role="timer">
              <Clock className="icon-md" aria-hidden="true" />
              {expired ? "Expired" : `Expires in ${formatCountdown(secondsLeft)}`}
            </span>
          ) : null}
          {questions.length > 1 && (
            <span className={cn("text-muted-foreground", kind === "question" ? "text-callout" : "text-footnote")}>
              {stepIndex + 1} of {questions.length}
            </span>
          )}
        </div>
      </div>}
      {body}
      {kind !== "plan" && !toolApproval ? <DetailBlock question={question} /> : null}
      <div data-options className={cn("shrink-0 overflow-y-auto", confirmPair && "mt-2.5")}>
        {expired ? (
          <p role="status" className="text-body text-muted-foreground">
            Expired. The action was not run.
          </p>
        ) : confirmPair ? (
          <div className="flex flex-wrap items-center gap-2">
            {question.options.map((option, index) => (
              <Button
                key={option.label}
                data-hit
                variant={index === 0 ? "primary" : "plain"}
                disabled={locked}
                onClick={() => decide(option)}
                aria-keyshortcuts={index === 0 ? "Control+Enter" : undefined}
                className={cn("text-callout font-normal", index === 0 ? SOLID_BUTTON : "border-hairline-strong", option.tone === "danger" && "bg-destructive text-destructive-foreground hover:bg-destructive/90")}
              >
                {option.label}
                {index === 0 ? <kbd aria-hidden="true" className="ml-1.5 rounded-sm border-[0.5px] border-current px-1 font-sans text-caption opacity-80">Ctrl ⏎</kbd> : null}
              </Button>
            ))}
          </div>
        ) : (
          <QuestionOptions
            key={stepIndex}
            question={question}
            kind={kind}
            disabled={locked}
            immediate={immediate}
            onDecide={decide}
            composerAnswers={composerAnswers}
            onOther={onOther}
            initial={answersByStep[stepIndex]}
            onChange={(answer) => {
              setNeedChoice(false);
              setAnswersByStep((prev) => ({ ...prev, [stepIndex]: answer }));
            }}
          />
        )}
      </div>
      {sendFailed && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-body text-destructive-text">
          <span>Couldn&apos;t send your answer.</span>
          <Button variant="secondary" size="sm" data-hit onClick={() => lastPayload.current && void send(lastPayload.current)}>
            Retry
          </Button>
        </div>
      )}
      {submitting && (
        <p role="status" className="text-body text-muted-foreground">
          {t("bot.askUserSending")}
        </p>
      )}
      {!confirmPair && !immediate && !expired ? (
        <div className={cn("flex shrink-0 flex-wrap items-center gap-2", kind === "question" ? "mt-2.5 justify-end text-callout" : "justify-between pt-0.5")}>
          {kind === "question" ? (
            <span role="alert" className="min-w-0 flex-1 text-callout text-destructive-text">
              {needChoice ? t("bot.askUserQuestionChooseFirst") : null}
            </span>
          ) : null}
          {stepIndex > 0 ? (
            <Button variant="secondary" size="sm" data-hit disabled={locked} onClick={back} className={cn(kind === "question" && "h-8 text-callout font-normal")}>
              {t("bot.askUserQuestionBack")}
            </Button>
          ) : kind === "question" ? null : (
            <span />
          )}
          <div className="flex flex-wrap items-center justify-end gap-2">
            {kind === "plan" ? (
              <Button variant="secondary" size="sm" data-hit disabled={locked} onClick={skip}>
                {t("bot.askUserQuestionSkip")}
              </Button>
            ) : null}
            <Button
              size="sm"
              data-hit
              className={cn(SOLID_BUTTON, kind === "question" && "h-8 text-callout font-normal")}
              aria-keyshortcuts="Control+Enter"
              disabled={locked || (kind !== "question" && !hasSelection(answersByStep[stepIndex]))}
              onClick={advance}
            >
              {isLast ? t("bot.askUserQuestionFinish") : t("bot.askUserQuestionNext")}
              <kbd aria-hidden="true" className="ml-1.5 rounded-sm border-[0.5px] border-current px-1 font-sans text-caption opacity-80">Ctrl ⏎</kbd>
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function QuestionOptions({
  question,
  kind,
  disabled,
  immediate,
  onDecide,
  composerAnswers,
  onOther,
  initial,
  onChange,
}: {
  question: AskUserQuestionItem;
  kind: CardKind;
  disabled?: boolean;
  immediate: boolean;
  onDecide: (option: AskUserQuestionOption) => void;
  composerAnswers: boolean;
  onOther?: () => void;
  initial?: StepAnswer;
  onChange: (answer: StepAnswer) => void;
}) {
  if (question.input_type) {
    return <InputOptions question={question} disabled={disabled} initial={initial} onChange={onChange} />;
  }
  if (question.rank) {
    return <RankOptions question={question} disabled={disabled} initial={initial} onChange={onChange} />;
  }
  return <SelectOptions question={question} kind={kind} disabled={disabled} immediate={immediate} onDecide={onDecide} composerAnswers={composerAnswers} onOther={onOther} initial={initial} onChange={onChange} />;
}

function InputOptions({
  question,
  disabled,
  initial,
  onChange,
}: {
  question: AskUserQuestionItem;
  disabled?: boolean;
  initial?: StepAnswer;
  onChange: (answer: StepAnswer) => void;
}) {
  const { t } = useI18n();
  const [value, setValue] = useState<string>(initial?.otherText ?? "");

  const handleChange = (next: string) => {
    setValue(next);
    onChange({ selected: [], otherText: next });
  };

  return (
    <input
      type={question.input_type === "text" ? "text" : question.input_type}
      autoFocus
      disabled={disabled}
      value={value}
      onChange={(event) => handleChange(event.target.value)}
      placeholder={t("bot.askUserQuestionOtherPlaceholder")}
      aria-label={t("bot.askUserQuestionOtherPlaceholder")}
      className="input-field w-full text-body"
    />
  );
}

function RankOptions({
  question,
  disabled,
  initial,
  onChange,
}: {
  question: AskUserQuestionItem;
  disabled?: boolean;
  initial?: StepAnswer;
  onChange: (answer: StepAnswer) => void;
}) {
  const { t } = useI18n();
  const [order, setOrder] = useState<string[]>(
    initial?.selected ?? (question.options ?? []).map((option) => option.label),
  );
  const [announcement, setAnnouncement] = useState("");

  // Urutan default sudah jadi jawaban valid sejak render pertama -- tanpa
  // ini, tombol Lanjut/Kirim tetap disabled sampai user menyentuh
  // naikkan/turunkan minimal sekali, padahal urutan default itu sendiri
  // sudah lengkap dan sah untuk dikirim.
  useEffect(() => {
    onChange({ selected: order, otherText: "" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const move = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= order.length) return;
    const next = [...order];
    [next[index], next[target]] = [next[target], next[index]];
    setOrder(next);
    onChange({ selected: next, otherText: "" });
    setAnnouncement(
      t("bot.askUserQuestionRankMoved", { item: order[index], position: String(target + 1) }),
    );
  };

  return (
    <div className="flex flex-col gap-1.5">
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
      {order.map((label, index) => {
        const option = (question.options ?? []).find((item) => item.label === label);
        return (
          <div
            key={label}
            className="flex min-h-9 w-full items-start gap-2.5 rounded-lg border border-emphasis bg-background/40 px-3 py-2"
          >
            <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border-[1.5px] border-accent text-footnote font-semibold text-accent-link">
              {index + 1}
            </span>
            <span className="flex-1">
              <span className="block text-body font-semibold text-foreground">
                {option?.label ?? label}
              </span>
              {option?.description && (
                <span className="mt-0.5 block text-footnote leading-snug text-muted-foreground">
                  {option.description}
                </span>
              )}
            </span>
            <div className="flex shrink-0 flex-col items-end gap-0.5">
              <Button
                variant="secondary"
                size="sm"
                disabled={disabled || index === 0}
                onClick={() => move(index, -1)}
                aria-label={t("bot.askUserQuestionRankUpItem", { item: option?.label ?? label })}
                className="min-w-8 gap-1 px-2 text-muted-foreground"
              >
                <span>{t("bot.askUserQuestionRankUp")}</span>
                <ChevronUp aria-hidden />
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={disabled || index === order.length - 1}
                onClick={() => move(index, 1)}
                aria-label={t("bot.askUserQuestionRankDownItem", { item: option?.label ?? label })}
                className="min-w-8 gap-1 px-2 text-muted-foreground"
              >
                <span>{t("bot.askUserQuestionRankDown")}</span>
                <ChevronDown aria-hidden />
              </Button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function SelectOptions({
  question,
  kind,
  disabled,
  immediate,
  onDecide,
  composerAnswers,
  onOther,
  initial,
  onChange,
}: {
  question: AskUserQuestionItem;
  kind: CardKind;
  disabled?: boolean;
  immediate: boolean;
  onDecide: (option: AskUserQuestionOption) => void;
  composerAnswers: boolean;
  onOther?: () => void;
  initial?: StepAnswer;
  onChange: (answer: StepAnswer) => void;
}) {
  const { t } = useI18n();
  // Roving tabindex (16c): hanya satu baris di urutan tab; panah atas/bawah memindahkan fokus.
  const [rovingIndex, setRovingIndex] = useState(0);
  const rows = useRef<Array<HTMLElement | null>>([]);
  const rowCount = question.options.length + (kind === "approval" ? 0 : 1);
  const moveFocus = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const next = (rovingIndex + (event.key === "ArrowDown" ? 1 : -1) + rowCount) % rowCount;
    setRovingIndex(next);
    rows.current[next]?.focus();
  };
  const [selected, setSelected] = useState<string[]>(initial?.selected ?? []);
  const [otherActive, setOtherActive] = useState<boolean>(Boolean(initial?.otherText));
  const [otherText, setOtherText] = useState<string>(initial?.otherText ?? "");
  const [focusedPreview, setFocusedPreview] = useState<string | null>(null);

  // Pintasan angka 1-9 di kartu mengubah jawaban di parent, bukan lewat pickSingle/toggleMulti: sinkronkan agar pilihan terlihat.
  useEffect(() => {
    setSelected(initial?.selected ?? []);
    setOtherActive(Boolean(initial?.otherActive || initial?.otherText));
    setOtherText(initial?.otherText ?? "");
  }, [initial]);

  const pickSingle = (label: string) => {
    setOtherActive(false);
    setSelected([label]);
    onChange({ selected: [label], otherText: "" });
  };

  const pickOther = () => {
    if (composerAnswers) {
      setSelected([]);
      setOtherActive(true);
      onChange({ selected: [], otherText: "", otherActive: true });
      onOther?.();
      return;
    }
    if (question.multiSelect) {
      const next = !otherActive;
      setOtherActive(next);
      onChange({ selected, otherText: next ? otherText : "", otherActive: next });
    } else {
      setSelected([]);
      setOtherActive(true);
      onChange({ selected: [], otherText, otherActive: true });
    }
  };

  const toggleMulti = (label: string) => {
    const next = selected.includes(label) ? selected.filter((item) => item !== label) : [...selected, label];
    setSelected(next);
    onChange({ selected: next, otherText: otherActive ? otherText : "", otherActive });
  };

  const changeOtherText = (value: string) => {
    setOtherText(value);
    onChange({ selected, otherText: otherActive ? value : "", otherActive });
  };

  // Approval (7.3) dan pertanyaan (7.2) memakai tombol .opt mockup 0.2: hairline, terpilih = border accent + latar tint, nomor tidak terisi.
  const fresh = kind !== "plan";
  const badge = (number: number, active: boolean, tone?: string) => (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center",
        fresh
          ? "size-5 rounded-md border-[0.5px] border-border-strong text-caption text-muted-foreground"
          : cn("mt-0.5 rounded-sm border text-footnote font-semibold", active ? "border-accent bg-accent text-accent-foreground" : tone === "danger" ? "border-destructive text-destructive-text" : "border-border text-muted-foreground"),
      )}
    >
      {number}
    </span>
  );

  return (
    <div className={fresh ? undefined : "space-y-1.5"}>
      <div role={question.multiSelect ? undefined : "radiogroup"} className="flex flex-col gap-1.5" onKeyDown={moveFocus}>
        {question.options.map((option, index) => {
          const isSelected = question.multiSelect ? selected.includes(option.label) : selected[0] === option.label && !otherActive;
          return (
            <Button
              key={option.id ?? option.label}
              ref={(node) => {
                rows.current[index] = node;
              }}
              tabIndex={rovingIndex === index ? 0 : -1}
              onFocus={() => setRovingIndex(index)}
              variant="plain"
              data-hit
              data-option=""
              disabled={disabled}
              role={question.multiSelect ? "checkbox" : "radio"}
              aria-checked={isSelected}
              aria-keyshortcuts={String(index + 1)}
              onClick={() => (immediate ? onDecide(option) : question.multiSelect ? toggleMulti(option.label) : pickSingle(option.label))}
              onMouseEnter={() => setFocusedPreview(option.label)}
              className={cn(
                "h-auto w-full items-start justify-start gap-2.5 whitespace-normal text-left font-normal",
                fresh
                  ? cn("min-h-0 rounded-control border-[0.5px] px-2.5 py-2", isSelected ? "border-ring bg-status-info-bg hover:bg-status-info-bg" : "border-border bg-background hover:border-border-strong hover:bg-surface")
                  : cn("min-h-9 rounded-lg border px-3 py-2", isSelected ? "border-accent bg-accent/10" : "border-transparent hover:bg-surface-2", option.tone === "danger" && !isSelected && "hover:border-destructive/60"),
              )}
            >
              {badge(index + 1, isSelected, option.tone)}
              <span className="flex-1">
                <span className={cn("block text-body", fresh ? "text-foreground" : isSelected ? "font-semibold text-accent-link" : option.tone === "danger" ? "text-destructive-text" : "text-foreground")}>{option.label}</span>
                {option.description && <span className={cn("block leading-snug text-muted-foreground", fresh ? "text-callout" : "mt-0.5 text-footnote")}>{option.description}</span>}
              </span>
            </Button>
          );
        })}
        {kind !== "approval" && (
          <Button
            ref={(node) => {
              rows.current[question.options.length] = node;
            }}
            tabIndex={rovingIndex === question.options.length ? 0 : -1}
            onFocus={() => setRovingIndex(question.options.length)}
            variant="plain"
            data-hit
            data-option=""
            disabled={disabled}
            role={question.multiSelect ? "checkbox" : "radio"}
            aria-checked={otherActive}
            onClick={pickOther}
            onMouseEnter={() => setFocusedPreview(null)}
            className={cn(
              "h-auto w-full items-start justify-start gap-2.5 whitespace-normal text-left font-normal min-h-0 rounded-control border-[0.5px] px-2.5 py-2",
              otherActive ? "border-ring bg-status-info-bg hover:bg-status-info-bg" : "border-border bg-background hover:border-border-strong hover:bg-surface",
            )}
          >
            {badge(question.options.length + 1, otherActive)}
            <span className="flex-1">
              <span className="block text-body text-foreground">{t("bot.askUserQuestionOther")}</span>
              {composerAnswers ? <span className="block text-callout leading-snug text-muted-foreground">{t("bot.askUserQuestionOtherHint")}</span> : null}
            </span>
          </Button>
        )}
      </div>
      {question.options
        .filter((option) => option.preview && (option.label === focusedPreview || selected.includes(option.label)))
        .map((option) => (
          <div key={option.label} className="rounded-lg border border-border bg-surface-2/30 p-2 text-footnote leading-snug whitespace-pre-line text-muted-foreground">
            {option.preview}
          </div>
        ))}
      {otherActive && !composerAnswers && (
        <input
          type="text"
          autoFocus
          disabled={disabled}
          value={otherText}
          onChange={(event) => changeOtherText(event.target.value)}
          placeholder={t("bot.askUserQuestionOtherPlaceholder")}
          aria-label={t("bot.askUserQuestionOtherPlaceholder")}
          className="input-field w-full text-body"
        />
      )}
    </div>
  );
}
