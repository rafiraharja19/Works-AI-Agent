import { Bookmark, Brain, Sparkles, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { UnstyledButton } from "@/components/ui/unstyled";
import { undoPreference, type PreferenceSavedFrame } from "@/lib/account-memory";
import { memoriesApi, type LearnedItem } from "@/lib/activity/learned";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";

type UndoState = "idle" | "busy" | "done";

function Row({ icon: Icon, text, action }: { icon: LucideIcon; text: string; action?: { label: string; onClick: () => void; disabled?: boolean } }) {
  return (
    <li className="flex min-h-7 flex-wrap items-center gap-x-1.5 px-1 text-footnote text-muted-foreground" data-learning-row="">
      <Icon className="icon-sm shrink-0" aria-hidden />
      <span className="min-w-0 truncate">{text}</span>
      {action ? (
        <>
          <span aria-hidden>·</span>
          <UnstyledButton type="button" disabled={action.disabled} onClick={action.onClick} className="cursor-pointer rounded-md px-0.5 text-accent-link hover:underline disabled:opacity-50">
            {action.label}
          </UnstyledButton>
        </>
      ) : null}
    </li>
  );
}

function PreferenceRow({ saved }: { saved: PreferenceSavedFrame }) {
  const { t } = useI18n();
  const [undo, setUndo] = useState<UndoState>("idle");
  const run = () => {
    setUndo("busy");
    undoPreference(saved.key, saved.version, saved.previous_value).then(
      () => setUndo("done"),
      (error) => {
        setUndo("idle");
        notify.error(t("act.pref.undoFailed"), { cause: error });
      },
    );
  };
  if (undo === "done") return <Row icon={Bookmark} text={t("act.pref.undone", { text: `${saved.label}: ${saved.value}` })} />;
  return <Row icon={Bookmark} text={t("act.pref.saved", { text: `${saved.label}: ${saved.value}` })} action={{ label: t("act.undo"), onClick: run, disabled: undo === "busy" }} />;
}

function LearnedRows({ items }: { items: readonly LearnedItem[] }) {
  const { t } = useI18n();
  const [undo, setUndo] = useState<UndoState>("idle");
  const review = () => (window.location.hash = "#/inbox");
  if (items.length > 1) return <Row icon={Brain} text={t("act.learned.many", { n: items.length })} action={{ label: t("act.learned.review"), onClick: review }} />;
  const item = items[0]!;
  if (item.kind === "skill") return <Row icon={Sparkles} text={t("act.learned.suggestedSkill", { text: item.summary })} action={{ label: t("act.learned.review"), onClick: review }} />;
  if (item.status === "approved" && item.memoryId) {
    if (undo === "done") return <Row icon={Brain} text={t("act.learned.forgot", { text: item.summary })} />;
    const memoryId = item.memoryId;
    return (
      <Row
        icon={Brain}
        text={t("act.learned.remembered", { text: item.summary })}
        action={{
          label: t("act.undo"),
          disabled: undo === "busy",
          onClick: () => {
            setUndo("busy");
            memoriesApi.remove(memoryId).then(
              () => setUndo("done"),
              (error) => {
                setUndo("idle");
                notify.error(t("act.learned.undoFailed"), { cause: error });
              },
            );
          },
        }}
      />
    );
  }
  return <Row icon={Brain} text={t("act.learned.suggestedMemory", { text: item.summary })} action={{ label: t("act.learned.review"), onClick: review }} />;
}

/** Baris khas Works di bawah jawaban (14b.9f): preferensi tersimpan dengan Undo, dan hasil belajar otomatis (Remembered/Suggested/Learned N things). */
export function LearningRows({ preferences, learned }: { preferences?: readonly PreferenceSavedFrame[]; learned?: readonly LearnedItem[] }) {
  const hasPrefs = Boolean(preferences && preferences.length > 0);
  const hasLearned = Boolean(learned && learned.length > 0);
  if (!hasPrefs && !hasLearned) return null;
  return (
    <ul className="space-y-0.5" data-learning-rows="">
      {hasPrefs ? preferences!.map((saved) => <PreferenceRow key={`${saved.key}-${saved.version}`} saved={saved} />) : null}
      {hasLearned ? <LearnedRows items={learned!} /> : null}
    </ul>
  );
}
