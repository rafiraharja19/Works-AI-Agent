import { Row } from "@/components/kit";
import { PANE_SELECT, PaneBlock, PaneNote } from "@/components/settings/pane-form";
import { Select } from "@/components/ui/select";

export type ProgressLevel = "off" | "summary" | "detail";

const OPTIONS = [
  { value: "off", label: "Off" },
  { value: "summary", label: "Summary" },
  { value: "detail", label: "Detailed" },
] as const;

const PREVIEW: Record<Exclude<ProgressLevel, "off">, string> = {
  summary: "⏳ Working…\nRun command npm test\n2 steps done",
  detail: "⏳ Working…\n✓ Read package.json (0.1s)\n✓ Search src (0.4s)\n… Run command npm test\n   ↳ ✓ 41 passed, running api tests",
};

/** Baris "Progress updates" (14c-7a/7b, KI-4) yang sama untuk kartu Telegram dan WhatsApp: menu pilihan dan pratinjau gelembung. */
export function ProgressUpdatesRows({ value, busy, onChange, testId }: { value: ProgressLevel; busy: boolean; onChange: (value: ProgressLevel) => void; testId: string }) {
  return (
    <>
      <Row label="Progress updates" description="One message that updates while Works works. Removed when the answer arrives.">
        <Select aria-label="Progress updates" className={PANE_SELECT} value={value} options={[...OPTIONS]} onValueChange={(next) => next !== value && !busy && onChange(next as ProgressLevel)} />
      </Row>
      {value === "off" ? (
        <PaneNote>No progress message. Works only sends the final answer.</PaneNote>
      ) : (
        <PaneBlock>
          <div data-testid={testId} className="max-w-[320px] whitespace-pre-line rounded-2xl bg-surface-2 px-3 py-2 text-callout">
            {PREVIEW[value]}
          </div>
        </PaneBlock>
      )}
    </>
  );
}
