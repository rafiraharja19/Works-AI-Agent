import { useQueryClient } from "@tanstack/react-query";
import { Check, ChevronRight } from "lucide-react";
import { PaneCard, PaneHeading, Row, useAction } from "@/components/kit";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { apiJson } from "@/lib/api";
import { useToolActivityView, type ToolActivityView } from "@/lib/tool-activity-view";

const OPTIONS = [
  { value: "collapsed", label: "Collapsed" },
  { value: "expanded", label: "Expanded" },
] as const satisfies readonly { value: ToolActivityView; label: string }[];

const SAMPLE = [
  { command: "git status", time: "0.2 s" },
  { command: "pytest -q", time: "3.4 s" },
  { command: "git diff --stat", time: "0.3 s" },
];

/** Pane Chat (14b-L L3.4, mockup Settings lanjutan 10): memilih keadaan awal daftar aktivitas tool; disimpan otomatis. */
export function ChatSection() {
  const queryClient = useQueryClient();
  const view = useToolActivityView();
  const { busy, run } = useAction();
  const save = async (next: ToolActivityView) => {
    if (await run(() => apiJson("/api/ui-settings", { method: "PUT", json: { tool_activity_view: next } }), "Saved")) await queryClient.invalidateQueries({ queryKey: ["ui-settings"] });
  };
  const expanded = view === "expanded";
  return (
    <div>
      <PaneHeading>Messages</PaneHeading>
      <PaneCard>
        <Row label="Tool activity" description="Whether the activity list under an answer starts open or closed.">
          <SegmentedControl label="Tool activity" variant="pane" value={view} options={OPTIONS} onChange={(next) => !busy && void save(next)} />
        </Row>
      </PaneCard>
      <PaneHeading note="Under an answer, after a run">Preview</PaneHeading>
      <PaneCard>
        <div className="px-3.5 pb-3 pt-3">
          <div data-testid="tool-activity-preview" className="overflow-hidden rounded-lg border-[0.5px] border-border bg-surface-2 text-callout">
            <div className="flex h-[34px] items-center gap-2 px-3 text-muted-foreground">
              <ChevronRight aria-hidden className={`icon-sm ${expanded ? "rotate-90" : ""}`} />
              Ran 3 commands
              <span className="ml-auto text-footnote">4 s</span>
            </div>
            {expanded
              ? SAMPLE.map((row) => (
                  <div key={row.command} className="flex h-7 items-center gap-2 border-t-[0.5px] border-border pl-[30px] pr-3 text-footnote text-muted-foreground">
                    <Check aria-hidden className="icon-sm text-success-text" />
                    <code className="font-mono text-foreground">{row.command}</code>
                    <span className="ml-auto">{row.time}</span>
                  </div>
                ))
              : null}
          </div>
          <p className="pt-3 text-footnote leading-[1.6] text-muted-foreground">
            {expanded ? "Expanded: the list is open as soon as the run finishes." : "Collapsed: only the summary line shows. Click it to open. Errors always stay open."}
          </p>
        </div>
      </PaneCard>
    </div>
  );
}
