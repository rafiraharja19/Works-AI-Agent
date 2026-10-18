import { useEffect, useId, useState, type KeyboardEvent } from "react";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import type { AskUserQuestionAnswerInput, AskUserQuestionItem } from "@/lib/chat-sse";

type StepAnswer = { selected: string[]; otherText: string; otherActive?: boolean };

function hasSelection(answer?: StepAnswer): boolean {
  if (!answer) return false;
  return answer.selected.length > 0 || answer.otherText.trim().length > 0;
}

export function ChatQuestionAnswerSummary({ answers }: { answers: AskUserQuestionAnswerInput[] }) {
  const { t } = useI18n();
  return (
    <details className="rounded-xl border border-border bg-card p-3" data-ask-summary="">
      <summary className="min-h-10 cursor-pointer text-sm font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
        {t("bot.askUserSubmitted")} — {t("bot.askUserReview")}
      </summary>
      <dl className="space-y-3 pt-2 text-sm">
        {answers.map((answer, index) => (
          <div key={index}>
            <dt className="font-medium">{answer.question}</dt>
            <dd className="mt-1 text-muted-foreground">
              {[...answer.selected, answer.other_text].filter(Boolean).join(", ") ||
                t("bot.askUserQuestionSkip")}
            </dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

export function ChatAskUserQuestion({
  questions,
  disabled,
  pinned,
  onSubmit,
  onPin,
  onClose,
}: {
  questions: AskUserQuestionItem[];
  disabled?: boolean;
  pinned: boolean;
  onSubmit: (answers: AskUserQuestionAnswerInput[]) => void | boolean | Promise<void | boolean>;
  onPin: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [stepIndex, setStepIndex] = useState(0);
  const [answersByStep, setAnswersByStep] = useState<Record<number, StepAnswer>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState<AskUserQuestionAnswerInput[] | null>(null);
  const [sendFailed, setSendFailed] = useState(false);
  const questionId = useId();

  if (questions.length === 0) return null;

  if (submitted) return <ChatQuestionAnswerSummary answers={submitted} />;

  if (pinned) {
    return (
      <button
        type="button"
        onClick={onPin}
        aria-label={t("bot.askUserQuestionUnpin")}
        className="flex min-h-11 w-full items-center gap-2 rounded-lg border border-emphasis bg-card px-3 py-2 text-left shadow-lg transition-colors hover:border-foreground/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
      >
        <span className="shrink-0 rounded-full bg-accent/10 px-2 py-0.5 text-xs font-semibold text-accent-link">
          {questions[stepIndex]?.header}
        </span>
        <span className="flex-1 truncate text-xs text-muted-foreground">
          {questions[stepIndex]?.question}
        </span>
        <ChevronUp className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      </button>
    );
  }

  const question = questions[stepIndex];
  const isLast = stepIndex === questions.length - 1;

  const finish = async (allAnswers: Record<number, StepAnswer>) => {
    if (disabled || submitting) return;
    const payload: AskUserQuestionAnswerInput[] = questions.map((q, index) => {
      const a = allAnswers[index] ?? { selected: [], otherText: "" };
      return {
        question: q.question,
        selected: a.selected,
        other_text: a.otherText.trim() || null,
      };
    });
    setSubmitting(true);
    setSendFailed(false);
    try {
      const result = await onSubmit(payload);
      if (result === false) throw new Error("Submit rejected");
      setSubmitted(payload);
    } catch {
      setSendFailed(true);
    } finally {
      setSubmitting(false);
    }
  };

  const commitAndAdvance = (answer: StepAnswer) => {
    if (disabled || submitting) return;
    const nextAnswers = { ...answersByStep, [stepIndex]: answer };
    setAnswersByStep(nextAnswers);
    if (isLast) void finish(nextAnswers);
    else setStepIndex(stepIndex + 1);
  };

  const skip = () => commitAndAdvance({ selected: [], otherText: "" });
  const back = () => {
    if (stepIndex > 0) setStepIndex(stepIndex - 1);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (disabled || submitting) return;
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement)
      return;
    if (
      !question.rank &&
      /^[1-9]$/.test(event.key) &&
      (question.options ?? [])[Number(event.key) - 1]
    ) {
      event.preventDefault();
      const label = (question.options ?? [])[Number(event.key) - 1].label;
      const selected = question.multiSelect
        ? (answersByStep[stepIndex]?.selected ?? []).includes(label)
          ? (answersByStep[stepIndex]?.selected ?? []).filter((item) => item !== label)
          : [...(answersByStep[stepIndex]?.selected ?? []), label]
        : [label];
      const answer = { selected, otherText: "" };
      setAnswersByStep((prev) => ({ ...prev, [stepIndex]: answer }));
    }
    if (event.key === "Enter" && hasSelection(answersByStep[stepIndex])) {
      if (event.target instanceof Element && event.target.closest("button")) return;
      event.preventDefault();
      commitAndAdvance(answersByStep[stepIndex]);
    }
  };

  return (
    <div
      role="group"
      aria-labelledby={questionId}
      onKeyDown={onKeyDown}
      className="ask-surface flex max-h-[min(calc(100vh-11rem),42rem)] flex-col gap-2.5 rounded-xl border border-emphasis bg-card p-3 shadow-lg sm:p-4"
    >
      <p className="sr-only" aria-live="polite">
        {t("bot.askUserQuestionStep", { current: stepIndex + 1, total: questions.length })}
      </p>
      <div className="flex shrink-0 items-center justify-between gap-2">
        <span className="rounded-full bg-accent/10 px-2 py-0.5 text-xs font-semibold text-accent-link">
          {question.header}
        </span>
        <div className="flex items-center gap-1">
          {questions.length > 1 && (
            <span className="text-xs text-muted-foreground">
              {t("bot.askUserQuestionStep", {
                current: String(stepIndex + 1),
                total: String(questions.length),
              })}
            </span>
          )}
          <button
            type="button"
            onClick={onPin}
            aria-label={t("bot.askUserQuestionPin")}
            disabled={disabled || submitting}
            className="flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
          >
            <ChevronDown className="size-4" aria-hidden />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("bot.askUserQuestionSkipClear")}
            disabled={disabled || submitting}
            className="flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
      </div>
      <p id={questionId} className="shrink-0 text-base font-semibold leading-snug text-foreground">
        {question.question}
      </p>
      <div className="min-h-0 flex-1 overflow-y-auto pr-1">
        <QuestionOptions
          key={stepIndex}
          question={question}
          disabled={disabled || submitting}
          initial={answersByStep[stepIndex]}
          onChange={(answer) => setAnswersByStep((prev) => ({ ...prev, [stepIndex]: answer }))}
        />
      </div>
      {sendFailed && (
        <p role="alert" className="text-sm text-destructive-text">
          {t("bot.askUserQuestionSendFailed")}
        </p>
      )}
      {submitting && (
        <p role="status" className="text-sm text-muted-foreground">
          {t("bot.askUserSending")}
        </p>
      )}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 pt-0.5">
        {stepIndex > 0 && (
          <button
            type="button"
            disabled={disabled || submitting || stepIndex === 0}
            onClick={back}
            className="btn-secondary min-h-9 px-3 py-1.5 text-xs"
          >
            {t("bot.askUserQuestionBack")}
          </button>
        )}
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            disabled={disabled || submitting}
            onClick={skip}
            className="btn-secondary min-h-9 px-3 py-1.5 text-xs"
          >
            {t("bot.askUserQuestionSkip")}
          </button>
          <button
            type="button"
            disabled={disabled || submitting || !hasSelection(answersByStep[stepIndex])}
            onClick={() =>
              commitAndAdvance(answersByStep[stepIndex] ?? { selected: [], otherText: "" })
            }
            className="btn-primary min-h-9 px-3 py-1.5 text-xs"
          >
            {isLast ? t("bot.askUserQuestionFinish") : t("bot.askUserQuestionNext")}
          </button>
        </div>
      </div>
    </div>
  );
}

function QuestionOptions({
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
  if (question.input_type) {
    return (
      <InputOptions question={question} disabled={disabled} initial={initial} onChange={onChange} />
    );
  }
  if (question.rank) {
    return (
      <RankOptions question={question} disabled={disabled} initial={initial} onChange={onChange} />
    );
  }
  return (
    <SelectOptions question={question} disabled={disabled} initial={initial} onChange={onChange} />
  );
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
      className="input-field w-full text-sm"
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
            <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border-[1.5px] border-accent text-xs font-semibold text-accent-link">
              {index + 1}
            </span>
            <span className="flex-1">
              <span className="block text-sm font-medium text-foreground">
                {option?.label ?? label}
              </span>
              {option?.description && (
                <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">
                  {option.description}
                </span>
              )}
            </span>
            <div className="flex shrink-0 flex-col items-end gap-0.5">
              <button
                type="button"
                disabled={disabled || index === 0}
                onClick={() => move(index, -1)}
                aria-label={t("bot.askUserQuestionRankUpItem", { item: option?.label ?? label })}
                className="flex min-h-8 min-w-8 items-center justify-center gap-1 rounded border border-border px-2 py-1 text-xs text-muted-foreground transition-colors hover:border-foreground/40 hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 disabled:pointer-events-none disabled:opacity-30"
              >
                <span>{t("bot.askUserQuestionRankUp")}</span>
                <ChevronUp className="size-3.5" aria-hidden />
              </button>
              <button
                type="button"
                disabled={disabled || index === order.length - 1}
                onClick={() => move(index, 1)}
                aria-label={t("bot.askUserQuestionRankDownItem", { item: option?.label ?? label })}
                className="flex min-h-8 min-w-8 items-center justify-center gap-1 rounded border border-border px-2 py-1 text-xs text-muted-foreground transition-colors hover:border-foreground/40 hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 disabled:pointer-events-none disabled:opacity-30"
              >
                <span>{t("bot.askUserQuestionRankDown")}</span>
                <ChevronDown className="size-3.5" aria-hidden />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function SelectOptions({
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
  const [selected, setSelected] = useState<string[]>(initial?.selected ?? []);
  const [otherActive, setOtherActive] = useState<boolean>(Boolean(initial?.otherText));
  const [otherText, setOtherText] = useState<string>(initial?.otherText ?? "");
  const [focusedPreview, setFocusedPreview] = useState<string | null>(null);

  // Pintasan angka 1-9 di parent (`onKeyDown` pada kartu) mengubah state jawaban
  // di parent, bukan lewat pickSingle/toggleMulti -- tanpa sinkronisasi ini,
  // pilihan lewat keyboard tidak pernah terlihat tercentang di sini.
  useEffect(() => {
    setSelected(initial?.selected ?? []);
    setOtherActive(Boolean(initial?.otherActive || initial?.otherText));
    setOtherText(initial?.otherText ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial]);

  const pickSingle = (label: string) => {
    setOtherActive(false);
    setSelected([label]);
    onChange({ selected: [label], otherText: "" });
  };

  const pickOther = () => {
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
    const next = selected.includes(label)
      ? selected.filter((item) => item !== label)
      : [...selected, label];
    setSelected(next);
    onChange({ selected: next, otherText: otherActive ? otherText : "", otherActive });
  };

  const changeOtherText = (value: string) => {
    setOtherText(value);
    onChange({ selected, otherText: otherActive ? value : "", otherActive });
  };

  const focusedOption = (question.options ?? []).find((option) => option.label === focusedPreview);
  const indicatorShape = question.multiSelect ? "rounded-[4px]" : "rounded-full";

  return (
    <div className="space-y-1.5">
      <div role={question.multiSelect ? undefined : "radiogroup"} className="flex flex-col gap-1.5">
        {(question.options ?? []).map((option) => {
          const isSelected = question.multiSelect
            ? selected.includes(option.label)
            : selected[0] === option.label && !otherActive;
          return (
            <button
              key={option.label}
              type="button"
              disabled={disabled}
              role={question.multiSelect ? "checkbox" : "radio"}
              aria-checked={isSelected}
              onClick={() =>
                question.multiSelect ? toggleMulti(option.label) : pickSingle(option.label)
              }
              onMouseEnter={() => setFocusedPreview(option.label)}
              onFocus={() => setFocusedPreview(option.label)}
              className={`flex min-h-9 w-full items-start gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 disabled:opacity-50 ${
                isSelected
                  ? "border-accent bg-accent/10"
                  : "border-emphasis bg-background/40 hover:border-foreground/40"
              }`}
            >
              <span
                className={`mt-0.5 flex size-4 shrink-0 items-center justify-center border-[1.5px] ${indicatorShape} ${
                  isSelected ? "border-accent" : "border-emphasis"
                }`}
              >
                {isSelected && question.multiSelect && (
                  <span className="size-2.5 rounded-[1px] bg-accent" />
                )}
                {isSelected && !question.multiSelect && (
                  <span className="size-2 rounded-full bg-accent" />
                )}
              </span>
              <span className="flex-1">
                <span
                  className={`block text-sm font-medium ${isSelected ? "text-accent-link" : "text-foreground"}`}
                >
                  {option.label}
                </span>
                {option.description && (
                  <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">
                    {option.description}
                  </span>
                )}
              </span>
            </button>
          );
        })}
        <button
          type="button"
          disabled={disabled}
          role={question.multiSelect ? "checkbox" : "radio"}
          aria-checked={otherActive}
          onClick={pickOther}
          onMouseEnter={() => setFocusedPreview(null)}
          className={`flex min-h-9 w-full items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 disabled:opacity-50 ${
            otherActive
              ? "border-accent bg-accent/10"
              : "border-emphasis bg-background/40 hover:border-foreground/40"
          }`}
        >
          <span
            className={`flex size-4 shrink-0 items-center justify-center border-[1.5px] ${indicatorShape} ${
              otherActive ? "border-accent" : "border-emphasis"
            }`}
          >
            {otherActive && question.multiSelect && (
              <span className="size-2.5 rounded-[1px] bg-accent" />
            )}
            {otherActive && !question.multiSelect && (
              <span className="size-2 rounded-full bg-accent" />
            )}
          </span>
          <span
            className={`text-sm font-medium ${otherActive ? "text-accent-link" : "text-foreground"}`}
          >
            {t("bot.askUserQuestionOther")}
          </span>
        </button>
      </div>
      {(question.options ?? [])
        .filter(
          (option) =>
            option.preview && (option.label === focusedPreview || selected.includes(option.label)),
        )
        .map((option) => (
          <div
            key={option.label}
            className="rounded-lg border border-border bg-secondary/30 p-2 text-xs leading-snug whitespace-pre-line text-muted-foreground"
          >
            {option.preview}
          </div>
        ))}
      {otherActive && (
        <input
          type="text"
          autoFocus
          disabled={disabled}
          value={otherText}
          onChange={(event) => changeOtherText(event.target.value)}
          placeholder={t("bot.askUserQuestionOtherPlaceholder")}
          className="input-field w-full text-sm"
        />
      )}
    </div>
  );
}
