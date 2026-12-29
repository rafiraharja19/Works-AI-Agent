import { Bookmark, Brain, Sparkles, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { UnstyledButton } from "@/components/ui/unstyled";
import { undoPreference, type PreferenceSavedFrame } from "@/lib/account-memory";
import { memoriesApi, type LearnedItem } from "@/lib/activity/learned";
import { notify } from "@/lib/notify";

type UndoState = "idle" | "busy" | "done";

function Row({ icon: Icon, text, action }: { icon: LucideIcon; text: string; action?: { label: string; onClick: () => void; disabled?: boolean } }) {
  return (
    <li className="activity-enter flex flex-wrap items-center gap-x-2 py-1 activity-text text-muted-foreground" data-learning-row="">
      <Icon className="icon-sm shrink-0" aria-hidden />
      <span className="min-w-0 truncate">{text}</span>
      {action ? (
        <UnstyledButton type="button" disabled={action.disabled} onClick={action.onClick} className="cursor-pointer rounded-md px-0.5 text-accent-link hover:underline disabled:opacity-50">
          {action.label}
        </UnstyledButton>
      ) : null}
    </li>
  );
}

function PreferenceRow({ saved }: { saved: PreferenceSavedFrame }) {
  const [undo, setUndo] = useState<UndoState>("idle");
  const run = () => {
    setUndo("busy");
    undoPreference(saved.key, saved.version, saved.previous_value).then(
      () => setUndo("done"),
      (error) => {
        setUndo("idle");
        notify.error("Can't undo: the preference has changed", { cause: error });
      },
    );
  };
  if (undo === "done") return <Row icon={Bookmark} text={`Preference restored: ${`${saved.label}: ${saved.value}`}`} />;
  return <Row icon={Bookmark} text={`Saved preference: ${`${saved.label}: ${saved.value}`}`} action={saved.undoable === false ? undefined : { label: "Undo", onClick: run, disabled: undo === "busy" }} />;
}

/** Inbox tidak memuat usulan belajar yang masih menunggu: arahkan ke halaman yang menampilkannya. Skill yang sudah diajukan muncul di Inbox. */
function reviewHash(items: readonly LearnedItem[]) {
  if (items.some((item) => item.kind === "memory" && item.status === "pending")) return "#/memory?section=suggested";
  if (items.some((item) => item.kind === "skill" && item.status === "pending")) return "#/skills-tools?section=waiting";
  return items.some((item) => item.kind === "skill") ? "#/inbox" : "#/memory";
}

function LearnedRows({ items }: { items: readonly LearnedItem[] }) {
  const [undo, setUndo] = useState<UndoState>("idle");
  const review = () => (window.location.hash = reviewHash(items));
  if (items.length > 1) return <Row icon={Brain} text={`Learned ${items.length} things`} action={{ label: "Review", onClick: review }} />;
  const item = items[0]!;
  if (item.kind === "skill") return <Row icon={Sparkles} text={`Suggested a skill: ${item.summary}`} action={{ label: "Review", onClick: review }} />;
  if (item.status === "approved" && item.memoryId) {
    if (undo === "done" || item.undone) return <Row icon={Brain} text={item.replaced ? `Restored: ${item.replaced}` : `Forgot: ${item.summary}`} />;
    const memoryId = item.memoryId;
    return (
      <Row
        icon={Brain}
        text={`${item.replaced ? "Updated" : "Remembered"}: ${item.summary}`}
        action={{
          label: "Undo",
          disabled: undo === "busy",
          onClick: () => {
            setUndo("busy");
            memoriesApi.undo(memoryId).then(
              () => setUndo("done"),
              (error) => {
                setUndo("idle");
                notify.error("Couldn't remove that memory", { cause: error });
              },
            );
          },
        }}
      />
    );
  }
  return <Row icon={Brain} text={`Suggested a memory: ${item.summary}`} action={{ label: "Review", onClick: review }} />;
}

/** Baris khas Works di bawah jawaban (14b.9f): preferensi tersimpan dengan Undo, dan hasil belajar otomatis (Remembered/Suggested/Learned N things). */
export function LearningRows({ preferences, learned }: { preferences?: readonly PreferenceSavedFrame[]; learned?: readonly LearnedItem[] }) {
  const hasPrefs = Boolean(preferences && preferences.length > 0);
  const hasLearned = Boolean(learned && learned.length > 0);
  if (!hasPrefs && !hasLearned) return null;
  return (
    <ul data-learning-rows="">
      {hasPrefs ? preferences!.map((saved) => <PreferenceRow key={`${saved.key}-${saved.version}`} saved={saved} />) : null}
      {hasLearned ? <LearnedRows items={learned!} /> : null}
    </ul>
  );
}
