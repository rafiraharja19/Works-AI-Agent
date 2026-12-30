import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Check, ChevronRight } from "lucide-react";
import { PaneCard, PaneHeading, Row, useAction } from "@/components/kit";
import { VOICE_LANGUAGE_OPTIONS, useVoiceSettings } from "@/components/chat-composer";
import { PANE_SELECT, PaneNote, PaneSwitch } from "@/components/settings/pane-form";
import { useShowStyleDashboard } from "@/components/style-dashboard";
import { Select } from "@/components/ui/select";
import { listPreferences, updatePreference } from "@/lib/account-memory";
import { apiJson } from "@/lib/api";
import { formatWhen } from "@/lib/format-when";
import { useToolActivityView, type ToolActivityView } from "@/lib/tool-activity-view";

const OPTIONS = [
  { value: "collapsed", label: "Collapsed" },
  { value: "expanded", label: "Expanded" },
] as const satisfies readonly { value: ToolActivityView; label: string }[];

const LENGTHS = [
  { value: "terse", label: "Terse" },
  { value: "brief", label: "Brief" },
  { value: "standard", label: "Standard" },
  { value: "detailed", label: "Detailed" },
] as const;
type Length = (typeof LENGTHS)[number]["value"];

const LENGTH_NOTE: Record<Length, string> = {
  terse: "Shortest answers: no greetings, filler, or recap. Warnings and saved content stay in full.",
  brief: "Direct, short answers without extra background.",
  standard: "A direct answer, then only as much explanation as the question needs.",
  detailed: "Full, layered answers that explain from the basics.",
};

/** "Set from a chat yesterday" / "Set from a chat on Nov 12": relatif bila formatWhen memberi kata relatif. */
function fromChatNote(updatedAt: string | null | undefined) {
  const when = formatWhen(updatedAt);
  if (!when) return "Set from a chat";
  return /ago$|^yesterday$|^just now$/.test(when) ? `Set from a chat ${when}` : `Set from a chat on ${when}`;
}

const SAMPLE = [
  { command: "git status", time: "0.2 s" },
  { command: "pytest -q", time: "3.4 s" },
  { command: "git diff --stat", time: "0.3 s" },
];

/** Pane Chat (14b-L L3.4, mockup Settings lanjutan 10): memilih keadaan awal daftar aktivitas tool; disimpan otomatis. */
export function ChatSection() {
  const queryClient = useQueryClient();
  const view = useToolActivityView();
  const [showStyleDashboard, setShowStyleDashboard] = useShowStyleDashboard();
  const [voiceSettings, setVoiceSettings] = useVoiceSettings();
  const { busy, run } = useAction();
  const save = async (next: ToolActivityView) => {
    if (await run(() => apiJson("/api/ui-settings", { method: "PUT", json: { tool_activity_view: next } }), "Saved")) await queryClient.invalidateQueries({ queryKey: ["ui-settings"] });
  };
  const uiSettings = useQuery({ queryKey: ["ui-settings"], queryFn: () => apiJson<{ suggest_next_message?: boolean }>("/api/ui-settings"), staleTime: 60_000 });
  const suggest = uiSettings.data?.suggest_next_message !== false;
  const saveSuggest = async (next: boolean) => {
    if (await run(() => apiJson("/api/ui-settings", { method: "PUT", json: { suggest_next_message: next } }), "Saved")) await queryClient.invalidateQueries({ queryKey: ["ui-settings"] });
  };
  const prefs = useQuery({ queryKey: ["account-preferences"], queryFn: listPreferences });
  const length = prefs.data?.preferences.find((item) => item.key === "response_length");
  const lengthValue = (LENGTHS.some((item) => item.value === length?.value) ? length?.value : "standard") as Length;
  const saveLength = async (next: Length) => {
    if (await run(() => updatePreference("response_length", next), "Saved")) await queryClient.invalidateQueries({ queryKey: ["account-preferences"] });
  };
  const expanded = view === "expanded";
  return (
    <div>
      <PaneHeading>Messages</PaneHeading>
      <PaneCard>
        <Row label="Tool activity" description="Whether the activity list under an answer starts open or closed.">
          <Select aria-label="Tool activity" className={PANE_SELECT} value={view} options={[...OPTIONS]} onValueChange={(next) => next !== view && !busy && void save(next as ToolActivityView)} />
        </Row>
        <Row label="Answer length" description={prefs.data?.enabled === false ? "Turned off: Works is not saving preferences." : LENGTH_NOTE[lengthValue]}>
          <Select aria-label="Answer length" className={PANE_SELECT} value={lengthValue} options={[...LENGTHS]} onValueChange={(next) => next !== lengthValue && !busy && prefs.data?.enabled !== false && void saveLength(next as Length)} />
        </Row>
        {length?.source_conversation_id ? <p className="px-3.5 pb-3 text-footnote text-muted-foreground">{fromChatNote(length.updated_at)}</p> : null}
        <PaneSwitch
          label="Suggest next message"
          description={
            <>
              Shows a likely next message in the empty composer. After each answer, a short summary of the chat goes to your Fast tasks model.{" "}
              <Link to="/settings" search={{ section: "models" }} className="underline underline-offset-4">Change model</Link>
            </>
          }
          checked={suggest}
          disabled={busy || !uiSettings.data}
          onCheckedChange={(next) => void saveSuggest(next)}
        />
        <PaneSwitch
          label="Show style dashboard"
          description="Show the style chip above the chat composer."
          checked={showStyleDashboard}
          onCheckedChange={setShowStyleDashboard}
        />
      </PaneCard>
      <PaneHeading note="Under an answer, after a run">Preview</PaneHeading>
      <PaneCard>
        <div className="px-3.5 pb-3 pt-3">
          <div data-testid="tool-activity-preview" className="overflow-hidden rounded-lg border-hairline bg-surface-2 text-callout">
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
      <PaneHeading>Voice &amp; Input</PaneHeading>
      <PaneCard>
        <Row label="Language" description="Hint for speech-to-text transcription. Auto-detect works for most languages.">
          <Select
            aria-label="Voice language"
            value={voiceSettings.language}
            onValueChange={(language) => setVoiceSettings({ language })}
            options={[...VOICE_LANGUAGE_OPTIONS]}
            className={PANE_SELECT}
          />
        </Row>
        <PaneSwitch
          label="Auto-send after transcription"
          description="Send the transcribed message automatically instead of placing it in the composer."
          checked={voiceSettings.autoSend}
          onCheckedChange={(autoSend) => setVoiceSettings({ autoSend })}
        />
        <PaneNote>Audio is sent to Google Gemini for transcription and is not stored by Works.</PaneNote>
      </PaneCard>
    </div>
  );
}
