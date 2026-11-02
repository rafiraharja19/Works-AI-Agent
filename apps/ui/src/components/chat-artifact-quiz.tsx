import { useState } from "react";
import { Check, ChevronDown, Lightbulb, RotateCcw, X } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { UnstyledButton } from "@/components/ui/unstyled";
import { buttonVariants } from "@/components/ui/button";

/** `rationale` (opsional, Phase 280A): alasan opsi ini benar, atau miskonsepsi yang membuatnya salah. */
type QuizOptionData = { id: string; text: string; rationale?: string };
type QuizQuestionData = {
  id: string;
  prompt: string;
  options: QuizOptionData[];
  correct_option_id: string;
  explanation: string;
  hint?: string;
};
type QuizArtifactData = {
  title: string;
  description?: string;
  questions: QuizQuestionData[];
};

function isQuizArtifact(artifact: Record<string, unknown>): artifact is QuizArtifactData {
  return (
    typeof artifact.title === "string" &&
    Array.isArray(artifact.questions) &&
    artifact.questions.length > 0 &&
    artifact.questions.every((q) => {
      if (typeof q !== "object" || q === null) return false;
      const question = q as Record<string, unknown>;
      return (
        typeof question.id === "string" &&
        typeof question.prompt === "string" &&
        Array.isArray(question.options) &&
        question.options.every((o) => {
          if (typeof o !== "object" || o === null) return false;
          const option = o as Record<string, unknown>;
          return (
            typeof option.id === "string" &&
            typeof option.text === "string" &&
            (option.rationale === undefined || option.rationale === null || typeof option.rationale === "string")
          );
        }) &&
        typeof question.correct_option_id === "string" &&
        typeof question.explanation === "string"
      );
    })
  );
}

function rationaleOf(option: QuizOptionData | undefined): string | null {
  const text = option?.rationale?.trim();
  return text ? text : null;
}

export function ChatArtifactQuiz({ artifact }: { artifact: Record<string, unknown> }) {
  const { t } = useI18n();
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [finished, setFinished] = useState(false);

  if (!isQuizArtifact(artifact)) {
    return <p className="text-footnote text-muted-foreground">{t("bot.artifactInvalid")}</p>;
  }

  const { description, questions } = artifact;
  const isLast = step === questions.length - 1;

  const handleAnswer = (questionId: string, optionId: string) => {
    setAnswers((prev) => ({ ...prev, [questionId]: optionId }));
  };

  const handleNext = () => {
    if (isLast) {
      setFinished(true);
    } else {
      setStep((prev) => prev + 1);
    }
  };

  const handleRetry = () => {
    setStep(0);
    setAnswers({});
    setFinished(false);
  };

  const handleReview = (index: number) => {
    setStep(index);
    setFinished(false);
  };

  if (finished) {
    const correctCount = questions.filter((q) => answers[q.id] === q.correct_option_id).length;
    return (
      <div className="space-y-3">
        <div className="rounded-xl border border-border bg-surface-2/30 p-4 text-center">
          <p className="text-large-title font-semibold text-foreground">
            {correctCount} / {questions.length}
          </p>
          <p className="text-footnote text-muted-foreground">{t("bot.artifactQuizScoreLabel")}</p>
        </div>
        <ul className="space-y-2">
          {questions.map((question, index) => {
            const picked = question.options.find((option) => option.id === answers[question.id]);
            const isCorrect = answers[question.id] === question.correct_option_id;
            return (
              <li key={question.id} className="flex items-start gap-2 text-body">
                {isCorrect ? (
                  <Check className="mt-0.5 size-4 shrink-0 text-status-success" aria-hidden="true" />
                ) : (
                  <X className="mt-0.5 size-4 shrink-0 text-destructive-text" aria-hidden="true" />
                )}
                <span className="min-w-0 flex-1 space-y-0.5">
                  <span className="block text-foreground">
                    {index + 1}. {question.prompt}
                  </span>
                  {!isCorrect && picked && (
                    <span className="block text-footnote text-muted-foreground">
                      {t("bot.artifactQuizYourAnswer", { answer: picked.text })}
                    </span>
                  )}
                </span>
                {!isCorrect && (
                  <UnstyledButton
                    type="button"
                    onClick={() => handleReview(index)}
                    className="shrink-0 rounded-md px-2 py-1 text-footnote font-semibold text-foreground underline underline-offset-2 hover:text-accent"
                  >
                    {t("bot.artifactQuizReview")}
                  </UnstyledButton>
                )}
              </li>
            );
          })}
        </ul>
        <UnstyledButton
          type="button"
          onClick={handleRetry}
          className="flex items-center gap-1.5 rounded-lg border border-border px-2 py-1 text-footnote text-muted-foreground transition-colors hover:border-accent hover:text-foreground"
        >
          <RotateCcw className="size-3.5" aria-hidden="true" />
          {t("bot.artifactQuizRetry")}
        </UnstyledButton>
      </div>
    );
  }

  const question = questions[step];

  return (
    <div className="space-y-3">
      {description && <p className="text-footnote text-muted-foreground">{description}</p>}
      <div className="flex items-center gap-2" aria-hidden="true">
        {questions.map((item, index) => {
          const answered = answers[item.id];
          const tone = !answered
            ? "bg-border"
            : answered === item.correct_option_id
              ? "bg-status-success"
              : "bg-destructive-text";
          return (
            <span
              key={item.id}
              className={`h-1.5 flex-1 rounded-full ${tone} ${index === step ? "ring-2 ring-accent/40" : ""}`}
            />
          );
        })}
      </div>
      <QuizQuestionStep
        key={question.id}
        question={question}
        initialSelected={answers[question.id] ?? null}
        onAnswer={(optionId) => handleAnswer(question.id, optionId)}
        onNext={handleNext}
        isLast={isLast}
      />
      <p className="text-center text-footnote text-muted-foreground">
        {t("bot.artifactQuizStep", {
          current: String(step + 1),
          total: String(questions.length),
        })}
      </p>
    </div>
  );
}

function QuizQuestionStep({
  question,
  initialSelected,
  onAnswer,
  onNext,
  isLast,
}: {
  question: QuizQuestionData;
  initialSelected: string | null;
  onAnswer: (optionId: string) => void;
  onNext: () => void;
  isLast: boolean;
}) {
  const { t } = useI18n();
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(initialSelected);
  const [showHint, setShowHint] = useState(false);
  const [showOthers, setShowOthers] = useState(false);

  const pick = (optionId: string) => {
    if (selectedOptionId) return;
    setSelectedOptionId(optionId);
    onAnswer(optionId);
  };

  const isAnswered = selectedOptionId !== null;
  const isCorrectPick = selectedOptionId === question.correct_option_id;
  const pickedOption = question.options.find((option) => option.id === selectedOptionId);
  const correctOption = question.options.find((option) => option.id === question.correct_option_id);
  const pickedRationale = rationaleOf(pickedOption);
  const correctRationale = rationaleOf(correctOption);
  const otherOptions = question.options.filter(
    (option) => option.id !== selectedOptionId && option.id !== question.correct_option_id && rationaleOf(option),
  );

  return (
    <div className="space-y-3">
      <p className="text-body font-semibold text-foreground">{question.prompt}</p>
      <div className="flex flex-col gap-2">
        {question.options.map((option) => {
          const isPicked = option.id === selectedOptionId;
          const isCorrectOption = option.id === question.correct_option_id;
          let stateClass = "border-border bg-surface-2/50 text-foreground hover:border-accent";
          if (isAnswered && isCorrectOption) {
            stateClass = "border-status-success bg-status-success-bg text-status-success-text";
          } else if (isAnswered && isPicked && !isCorrectOption) {
            stateClass = "border-status-danger bg-status-danger-bg text-destructive-text";
          } else if (isAnswered) {
            stateClass = "border-border bg-surface-2/30 text-muted-foreground";
          }
          const inlineRationale =
            isAnswered && showOthers && !isPicked && !isCorrectOption ? rationaleOf(option) : null;
          return (
            <div key={option.id} className="space-y-1">
              <UnstyledButton
                type="button"
                disabled={isAnswered}
                aria-pressed={isPicked}
                onClick={() => pick(option.id)}
                className={`flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left text-body transition-colors disabled:cursor-default ${stateClass}`}
              >
                {isAnswered && isCorrectOption && <Check className="size-4 shrink-0" aria-hidden="true" />}
                {isAnswered && isPicked && !isCorrectOption && <X className="size-4 shrink-0" aria-hidden="true" />}
                <span className="min-w-0 flex-1">{option.text}</span>
              </UnstyledButton>
              {inlineRationale && (
                <p className="ml-3 border-l-2 border-border pl-3 text-footnote text-muted-foreground">{inlineRationale}</p>
              )}
            </div>
          );
        })}
      </div>
      {!isAnswered && question.hint && (
        <UnstyledButton
          type="button"
          onClick={() => setShowHint((prev) => !prev)}
          className="flex items-center gap-1.5 text-footnote text-muted-foreground transition-colors hover:text-foreground"
        >
          <Lightbulb className="size-3.5" aria-hidden="true" />
          {t("bot.artifactQuizShowHint")}
        </UnstyledButton>
      )}
      {!isAnswered && showHint && question.hint && (
        <p className="rounded-lg border border-border bg-surface-2/30 p-2 text-footnote text-muted-foreground">
          {question.hint}
        </p>
      )}
      <div aria-live="polite">
        {isAnswered && (
          <div className="space-y-3">
            <p
              className={`flex items-center gap-1.5 text-body font-semibold ${isCorrectPick ? "text-status-success-text" : "text-destructive-text"}`}
            >
              {isCorrectPick ? (
                <Check className="size-4" aria-hidden="true" />
              ) : (
                <X className="size-4" aria-hidden="true" />
              )}
              {isCorrectPick ? t("bot.artifactQuizCorrect") : t("bot.artifactQuizIncorrect")}
            </p>
            {!isCorrectPick && pickedRationale && (
              <div className="rounded-lg border border-status-danger bg-status-danger-bg/40 p-3">
                <p className="text-footnote font-semibold text-destructive-text">{t("bot.artifactQuizWhyWrong")}</p>
                <p className="mt-1 text-body text-foreground">{pickedRationale}</p>
              </div>
            )}
            {correctRationale && (
              <div className="rounded-lg border border-status-success bg-status-success-bg/40 p-3">
                <p className="text-footnote font-semibold text-status-success-text">
                  {t("bot.artifactQuizWhyCorrect")}
                  {!isCorrectPick && correctOption ? `: ${correctOption.text}` : ""}
                </p>
                <p className="mt-1 text-body text-foreground">{correctRationale}</p>
              </div>
            )}
            {question.explanation.trim() && question.explanation.trim() !== correctRationale && (
              <div>
                <p className="text-footnote font-semibold text-foreground">{t("bot.artifactQuizExplanation")}</p>
                <p className="mt-1 text-body text-muted-foreground">{question.explanation}</p>
              </div>
            )}
            {otherOptions.length > 0 && (
              <UnstyledButton
                type="button"
                aria-expanded={showOthers}
                onClick={() => setShowOthers((prev) => !prev)}
                className="flex items-center gap-1.5 text-footnote font-semibold text-muted-foreground transition-colors hover:text-foreground"
              >
                <ChevronDown
                  className={`size-3.5 transition-transform motion-reduce:transition-none ${showOthers ? "rotate-180" : ""}`}
                  aria-hidden="true"
                />
                {showOthers ? t("bot.artifactQuizHideOthers") : t("bot.artifactQuizShowOthers")}
              </UnstyledButton>
            )}
            <UnstyledButton type="button" onClick={onNext} className={buttonVariants({ variant: "primary", size: "sm", className: "px-3 py-1.5 text-footnote" })}>
              {isLast ? t("bot.artifactQuizSeeScore") : t("bot.artifactQuizNext")}
            </UnstyledButton>
          </div>
        )}
      </div>
    </div>
  );
}
