/** Settings › Sidebar › Team and bot size (38.2t, mockup `docs/design/mockup-pengaturan-ukuran-panel.html`). */

import { useNavigate } from "@tanstack/react-router";
import { RotateCcw } from "lucide-react";
import { SidebarPreview } from "@/components/app-sidebar";
import { PaneCard, PaneHeading, Row } from "@/components/kit";
import { PANE_SELECT } from "@/components/settings/pane-form";
import { Trail } from "@/components/trail";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { UnstyledButton } from "@/components/ui/unstyled";
import { useSidebarWidth } from "@/lib/app-shell";
import { notify } from "@/lib/notify";
import { readSidebarLayout, saveSidebarLayout, SIDEBAR_ITEMS, useSidebarLayout } from "@/lib/sidebar-layout";
import { parseTeamSize, TEAM_SIZE_CHOICES, TEAM_SIZE_DEFAULT, TEAM_SIZE_PRESETS, TEAM_SIZE_RANGE, teamSizePreset, type TeamSize, type TeamSizeNumber } from "@/lib/team-size";

type Field = { key: TeamSizeNumber; label: string } | { key: "line" | "sub"; label: string; note?: string };

const GROUPS: { title: string; note?: string; fields: Field[] }[] = [
  { title: "Rows", note: "A row grows by itself when its photo or text needs more room.", fields: [{ key: "teamH", label: "Team height" }, { key: "botH", label: "Bot height" }, { key: "gap", label: "Space between bots" }] },
  { title: "Photos", fields: [{ key: "teamA", label: "Team photo" }, { key: "botA", label: "Bot photo" }] },
  { title: "Spacing", fields: [{ key: "indent", label: "Indent bots" }, { key: "tgap", label: "Photo to text" }, { key: "line", label: "Guide line", note: "Along the left of each team’s bots" }] },
  { title: "Text", fields: [{ key: "nameT", label: "Team name" }, { key: "nameB", label: "Bot name" }, { key: "subS", label: "Last message" }, { key: "sub", label: "Last message position" }] },
];

export function TeamSizeTrail() {
  const navigate = useNavigate();
  return <Trail crumbs={[{ label: "Sidebar", onClick: () => void navigate({ to: "/settings", search: { section: "sidebar" } }) }, { label: "Team and bot size" }]} />;
}

/** Pratinjau hanya Teams (mockup), agar barisnya tidak terdesak item lain; Teams tampil juga saat disembunyikan dari sidebar. */
const PREVIEW_VIS = Object.fromEntries(SIDEBAR_ITEMS.filter((item) => item.id !== "teams").map((item) => [item.id, "hide" as const]));

/** Simpan hanya `size`; bagian susunan sidebar lain dibaca ulang. */
const saveSize = (size: Partial<TeamSize> | undefined) => saveSidebarLayout({ ...readSidebarLayout(), size: parseTeamSize(size) });

export function TeamSizePage() {
  const layout = useSidebarLayout();
  const [width] = useSidebarWidth();
  const value: TeamSize = { ...TEAM_SIZE_DEFAULT, ...layout.size };
  const preset = teamSizePreset(layout.size);
  const change = (patch: Partial<TeamSize>) => saveSize({ ...layout.size, ...patch });
  /** Titik awal dan Reset bisa diurungkan; menggeser penggeser tidak memberi tahu apa-apa. */
  const applyWithUndo = (size: Partial<TeamSize> | undefined, message: string) => {
    const before = layout.size;
    saveSize(size);
    notify.undo(message, { label: "Undo", onClick: () => saveSize(before) });
  };

  return (
    <div className="@container">
      <div className="flex flex-col gap-6 @3xl:grid @3xl:grid-cols-[minmax(0,1fr)_auto] @3xl:items-start @3xl:gap-7">
        <div className="order-2 flex min-w-0 flex-col @3xl:order-1">
          <PaneHeading note="Pick one, then change anything below.">Start from</PaneHeading>
          <div className="grid grid-cols-2 gap-2 @3xl:grid-cols-3">
            {TEAM_SIZE_PRESETS.map((entry) => (
              <UnstyledButton
                key={entry.name}
                type="button"
                aria-pressed={preset === entry.name}
                onClick={() => applyWithUndo(entry.size, `${entry.name} applied`)}
                className="flex cursor-pointer flex-col items-start gap-0.5 rounded-xl border border-border bg-grouped-card px-3 py-2.5 text-left hover:bg-shell-hover aria-pressed:border-accent"
              >
                <span className="text-callout font-medium text-foreground">{entry.name}</span>
                <span className="text-footnote text-muted-foreground">{entry.text}</span>
              </UnstyledButton>
            ))}
          </div>

          {GROUPS.map((group) => (
            <div key={group.title} className="flex flex-col pt-10">
              <PaneCard title={group.title} note={group.note}>
                {group.fields.map((field) =>
                  field.key === "line" || field.key === "sub" ? (
                    <Row key={field.key} label={field.label} description={field.note}>
                      <Select
                        aria-label={field.label}
                        className={PANE_SELECT}
                        value={value[field.key]}
                        onValueChange={(choice) => change({ [field.key]: choice })}
                        options={[...TEAM_SIZE_CHOICES[field.key]]}
                      />
                    </Row>
                  ) : (
                    <Row key={field.key} label={field.label}>
                      <input
                        type="range"
                        aria-label={field.label}
                        aria-valuetext={`${value[field.key]} px`}
                        min={TEAM_SIZE_RANGE[field.key][0]}
                        max={TEAM_SIZE_RANGE[field.key][1]}
                        value={value[field.key]}
                        onChange={(event) => change({ [field.key]: Number(event.target.value) })}
                        className="w-40 accent-primary"
                      />
                      <output className="w-14 text-right text-footnote tabular-nums text-muted-foreground">{value[field.key]} px</output>
                    </Row>
                  ),
                )}
              </PaneCard>
            </div>
          ))}

          <div className="flex flex-col pt-10">
            <PaneCard title="Reset">
              <Row label="Reset team and bot size" description="Only this page. Order and width stay.">
                <Button variant="secondary" size={24} disabled={!layout.size} onClick={() => applyWithUndo(undefined, "Team and bot size reset")}>
                  <RotateCcw aria-hidden="true" className="icon-sm" />
                  Reset
                </Button>
              </Row>
            </PaneCard>
          </div>
        </div>

        <div className="order-1 flex flex-col gap-1.5 @3xl:sticky @3xl:top-0 @3xl:order-2">
          <div className="flex justify-between gap-4 text-footnote text-muted-foreground">
            <span>Preview</span>
            <span>{width} px</span>
          </div>
          <SidebarPreview layout={{ ...layout, vis: PREVIEW_VIS }} rail={false} width={width} />
        </div>
      </div>
    </div>
  );
}
