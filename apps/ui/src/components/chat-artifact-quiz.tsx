import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, Lightbulb, RotateCcw, X } from "lucide-react";
import { UnstyledButton } from "@/components/ui/unstyled";
import { Button, buttonVariants } from "@/components/ui/button";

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

const SECTION_PAD = "px-(--card-pad-x) py-(--card-pad-y)";
const SECTION_LINE = "border-t-[0.5px] border-border";
/** Kuis menempel tepi badan kartu (mockup `.ab .sec`); di panel pratinjau tidak ada badan, margin negatif tidak berlaku. */
const EDGE_TO_EDGE = "in-data-chat-block-body:-mx-(--card-pad-x) in-data-chat-block-body:-my-(--card-pad-y) text-body";

export function ChatArtifactQuiz({ artifact }: { artifact: Record<string, unknown> }) {
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [finished, setFinished] = useState(false);

  if (!isQuizArtifact(artifact)) {
    return <p className="text-footnote text-muted-foreground">{"This artifact's data is incomplete or malformed."}</p>;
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
      <div className={EDGE_TO_EDGE}>
        <div data-quiz="scoresec" className={SECTION_PAD}>
          <p data-quiz="score" className="text-title font-semibold text-foreground">
            {correctCount} of {questions.length}
          </p>
          <p className="text-footnote text-muted-foreground">Your score</p>
        </div>
        <ul>
          {questions.map((question, index) => {
            const correct = question.options.find((option) => option.id === question.correct_option_id);
            const isCorrect = answers[question.id] === question.correct_option_id;
            return (
              <li key={question.id} data-quiz="row" className={`flex min-h-11 items-center gap-2.5 px-(--card-pad-x) py-2.25 text-body ${SECTION_LINE}`}>
                {isCorrect ? (
                  <Check className="size-4 shrink-0 text-status-success" aria-hidden="true" />
                ) : (
                  <X className="size-4 shrink-0 text-destructive-text" aria-hidden="true" />
                )}
                <span className="min-w-0 flex-1">
                  <span data-quiz="rowtitle" title={question.prompt} className="block truncate text-foreground">
                    {question.prompt}
                  </span>
                  {correct && (
                    <span data-quiz="answer" className="block text-footnote text-muted-foreground">
                      {`${isCorrect ? "" : "Correct: "}${correct.text}`}
                    </span>
                  )}
                </span>
                {!isCorrect && (
                  <UnstyledButton
                    type="button"
                    onClick={() => handleReview(index)}
                    className={buttonVariants({ variant: "plain", size: "sm", className: "shrink-0 bg-background" })}
                  >
                    Review
                  </UnstyledButton>
                )}
              </li>
            );
          })}
        </ul>
        <div data-quiz="foot" className={`flex gap-2 ${SECTION_PAD} ${SECTION_LINE}`}>
          <UnstyledButton
            type="button"
            onClick={handleRetry}
            className={buttonVariants({ variant: "secondary", size: "sm" })}
          >
            <RotateCcw aria-hidden="true" />
            Try again
          </UnstyledButton>
        </div>
      </div>
    );
  }

  const question = questions[step];

  return (
    <div className={EDGE_TO_EDGE}>
      <QuizQuestionStep
        key={question.id}
        header={
          <>
            {description && <p className="mb-2 text-footnote text-muted-foreground">{description}</p>}
            <p data-quiz="qtop" className="mb-1.5 text-footnote text-muted-foreground">
              {`Question ${String(step + 1)} of ${String(questions.length)}`}
            </p>
            <div data-quiz="bar" className="h-1.5 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
              <div
                className="h-full rounded-full bg-accent"
                style={{ width: `${String(((step + 1) / questions.length) * 100)}%` }}
              />
            </div>
          </>
        }
        question={question}
        initialSelected={answers[question.id] ?? null}
        onAnswer={(optionId) => handleAnswer(question.id, optionId)}
        onNext={handleNext}
        isLast={isLast}
      />
    </div>
  );
}

function QuizQuestionStep({
  header,
  question,
  initialSelected,
  onAnswer,
  onNext,
  isLast,
}: {
  header: ReactNode;
  question: QuizQuestionData;
  initialSelected: string | null;
  onAnswer: (optionId: string) => void;
  onNext: () => void;
  isLast: boolean;
}) {
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(initialSelected);
  const [showHint, setShowHint] = useState(false);
  const [showOthers, setShowOthers] = useState(false);

  const pick = (optionId: string) => {
    if (selectedOptionId) return;
    setSelectedOptionId(optionId);
    onAnswer(optionId);
  };

  const rootRef = useRef<HTMLDivElement>(null);
  const pickRef = useRef(pick);
  pickRef.current = pick;
  // Angka 1-4 memilih opsi bila ada; hanya saat fokus berada di dalam kuis ini.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const option = question.options[Number(event.key) - 1];
      if (option) pickRef.current(option.id);
    };
    root.addEventListener("keydown", onKey);
    return () => root.removeEventListener("keydown", onKey);
  }, [question.options]);

  const isAnswered = selectedOptionId !== null;
  const isCorrectPick = selectedOptionId === question.correct_option_id;
  const pickedOption = question.options.find((option) => option.id === selectedOptionId);
  const correctOption = question.options.find((option) => option.id === question.correct_option_id);
  const correctRationale = rationaleOf(correctOption);
  // Satu callout (P-4a): alasan opsi yang dipilih, lalu alasan jawaban benar bila berbeda.
  const reason = [isCorrectPick ? null : rationaleOf(pickedOption), correctRationale].filter(Boolean).join(" ");
  const explanation = question.explanation.trim() === correctRationale ? "" : question.explanation.trim();
  const otherOptions = question.options.filter(
    (option) => option.id !== selectedOptionId && option.id !== question.correct_option_id && rationaleOf(option),
  );

  return (
    <div ref={rootRef}>
      <div data-quiz="qsec" className={SECTION_PAD}>
        {header}
        <p data-quiz="prompt" className="mt-2.5 text-headline font-semibold text-foreground">{question.prompt}</p>
      </div>
      <div>
        {question.options.map((option, index) => {
          const isPicked = option.id === selectedOptionId;
          const isCorrectOption = option.id === question.correct_option_id;
          const isWrongPick = isAnswered && isPicked && !isCorrectOption;
          const rowTone = !isAnswered ? "text-foreground hover:bg-surface" : isCorrectOption || isPicked ? "text-foreground" : "text-muted-foreground";
          const keyTone = isAnswered && isCorrectOption
            ? "bg-status-success text-primary-foreground"
            : isWrongPick
              ? "bg-destructive text-destructive-foreground"
              : "bg-surface-2";
          const inlineRationale =
            isAnswered && showOthers && !isPicked && !isCorrectOption ? rationaleOf(option) : null;
          return (
            <div key={option.id} className={SECTION_LINE}>
              <UnstyledButton
                type="button"
                data-quiz="option"
                disabled={isAnswered}
                aria-pressed={isPicked}
                onClick={() => pick(option.id)}
                className={`flex min-h-11! w-full items-center gap-2.5 px-(--card-pad-x) py-2.25 text-left text-body transition-colors disabled:cursor-default ${rowTone}`}
              >
                <kbd data-quiz="key" className={`grid size-5 shrink-0 place-items-center rounded-item font-mono text-footnote ${keyTone}`}>
                  {index + 1}
                </kbd>
                <span className="min-w-0 flex-1">{option.text}</span>
                {isAnswered && isCorrectOption && (
                  <Check className="size-4 shrink-0 text-status-success-text" aria-label="Correct" />
                )}
                {isWrongPick && <X className="size-4 shrink-0 text-destructive-text" aria-label="Your answer, wrong" />}
              </UnstyledButton>
              {inlineRationale && (
                <p className="mx-(--card-pad-x) mb-2 border-l-2 border-border py-1 pl-3 text-footnote text-muted-foreground">{inlineRationale}</p>
              )}
            </div>
          );
        })}
      </div>
      {!isAnswered && question.hint && (
        <div data-quiz="hintsec" className={`${SECTION_PAD} ${SECTION_LINE}`}>
          <Button data-quiz="hint" variant="plain" size="sm" className="bg-background" aria-expanded={showHint} onClick={() => setShowHint((prev) => !prev)}>
            <Lightbulb aria-hidden="true" />
            Show hint
          </Button>
          {showHint && <p className="mt-2 rounded-control bg-surface-2 px-2.5 py-2 text-footnote text-muted-foreground">{question.hint}</p>}
        </div>
      )}
      <div aria-live="polite">
        {isAnswered && (
          <div data-quiz="answersec" className={`space-y-2 ${SECTION_PAD} ${SECTION_LINE}`}>
            <p
              data-quiz="callout"
              className={`rounded-control px-2.5 py-2 text-footnote ${isCorrectPick ? "bg-status-success-bg text-status-success-text" : "bg-status-danger-bg text-status-danger-text"}`}
            >
              <b className="font-semibold">{isCorrectPick ? "Correct." : "Not quite."}</b>
              {reason && ` ${reason}`}
            </p>
            {explanation && (
              <p data-quiz="explain" className="text-callout text-muted-foreground">{explanation}</p>
            )}
            {otherOptions.length > 0 && (
              <UnstyledButton
                type="button"
                aria-expanded={showOthers}
                onClick={() => setShowOthers((prev) => !prev)}
                className="flex items-center gap-1.5 text-footnote font-semibold text-muted-foreground transition-colors hover:text-foreground"
              >
                <ChevronDown
                  className={`icon-sm transition-transform motion-reduce:transition-none ${showOthers ? "rotate-180" : ""}`}
                  aria-hidden="true"
                />
                {showOthers ? "Hide the other options" : "See why the other options are right or wrong"}
              </UnstyledButton>
            )}
          </div>
        )}
      </div>
      <div data-quiz="foot" className={`flex justify-end gap-2 ${SECTION_PAD} ${SECTION_LINE}`}>
        <UnstyledButton
          type="button"
          data-quiz="next"
          disabled={!isAnswered}
          onClick={onNext}
          className={buttonVariants({ variant: "primary", size: "sm" })}
        >
          {isLast ? "See score" : "Next"}
        </UnstyledButton>
      </div>
    </div>
  );
}
