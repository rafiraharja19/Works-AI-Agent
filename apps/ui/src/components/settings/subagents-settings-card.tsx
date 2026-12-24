import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { subagentsApi, type SubagentProfile, type SubagentSettings } from "@/lib/settings-api";
import { PaneCard, Row, useAction } from "@/components/kit";
import { PaneBlock, PaneSwitch, PANE_SELECT, paneNumber } from "@/components/settings/pane-form";
import { Select } from "@/components/ui/select";

function toInt(text: string): number {
  return Number.parseInt(text, 10);
}

/** Grup "How they run" (22.U-sa-1): sakelar, profil bawaan, paralel; lima batas lain di "Advanced". Sakelar mati = baris lain `disabled`, bukan disembunyikan. */
export function SubagentsSettingsCard({ settings, profiles }: { settings: SubagentSettings; profiles: SubagentProfile[] }) {
  const queryClient = useQueryClient();
  const { busy, run } = useAction();
  const [form, setForm] = useState({
    enabled: settings.enabled,
    max_parallel: String(settings.max_parallel),
    max_per_task: String(settings.max_per_task),
    max_items_per_call: String(settings.max_items_per_call),
    default_profile: settings.default_profile,
    max_tokens_per_subagent: String(settings.max_tokens_per_subagent),
    max_tokens_per_task: String(settings.max_tokens_per_task),
    skill_char_budget: String(settings.skill_char_budget),
  });
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((current) => ({ ...current, [key]: value }));
  const numbers = [form.max_parallel, form.max_per_task, form.max_items_per_call, form.max_tokens_per_subagent, form.max_tokens_per_task, form.skill_char_budget].map(toInt);
  const invalid = numbers.some((n) => !Number.isInteger(n) || n < 0);
  const [advanced, setAdvanced] = useState(false);
  const off = !form.enabled;

  const num = (label: string, key: keyof typeof form, description?: string) => (
    <Row label={label} description={description} htmlFor={`sub-${key}`}>
      <input id={`sub-${key}`} className={paneNumber} value={form[key] as string} disabled={off} onChange={(e) => set(key, e.target.value)} inputMode="numeric" />
    </Row>
  );

  return (
    <PaneCard title="How they run">
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          const ok = await run(
            () =>
              subagentsApi.saveSettings({
                enabled: form.enabled,
                max_parallel: toInt(form.max_parallel),
                max_per_task: toInt(form.max_per_task),
                max_items_per_call: toInt(form.max_items_per_call),
                default_profile: form.default_profile,
                max_tokens_per_subagent: toInt(form.max_tokens_per_subagent),
                max_tokens_per_task: toInt(form.max_tokens_per_task),
                skill_char_budget: toInt(form.skill_char_budget),
              }),
            "Subagent settings saved",
          );
          if (ok) await queryClient.invalidateQueries({ queryKey: ["subagent-settings"] });
        }}
      >
        <PaneSwitch checked={form.enabled} onCheckedChange={(value) => set("enabled", value)} label="Let Works use subagents" description="Helpers get no more permissions than Works, and risky actions still ask you first." />
        <Row label="Default profile" description="Used when Works does not pick a helper itself.">
          <Select
            aria-label="Default profile"
            className={PANE_SELECT}
            selectorIcon
            disabled={off}
            value={form.default_profile}
            onValueChange={(value) => set("default_profile", value)}
            options={profiles.filter((profile) => profile.enabled || profile.id === form.default_profile).map((profile) => ({ value: profile.id, label: profile.name }))}
          />
        </Row>
        {num("Run in parallel", "max_parallel", "How many helpers work at the same time (1–5).")}
        <PaneBlock className="py-2">
          <Button size={24} type="button" variant="secondary" aria-expanded={advanced && !off} disabled={off} onClick={() => setAdvanced((open) => !open)}>
            Advanced
          </Button>
        </PaneBlock>
        {advanced && !off ? (
          <>
            {num("Per task", "max_per_task", "Most helpers one task may start.")}
            {num("Items per call", "max_items_per_call")}
            {num("Token limit per helper", "max_tokens_per_subagent", "0 means no limit. Counted from the tokens the provider reports.")}
            {num("Token limit for one task", "max_tokens_per_task", "0 means no limit. Counts all helpers in the task.")}
            {num("Skill text limit", "skill_char_budget", "Characters; 0 means no limit. About 4 characters per token.")}
          </>
        ) : null}
        <PaneBlock className="flex justify-end">
          <Button size={24} type="submit" variant="secondary" disabled={busy || invalid}>
            Save settings
          </Button>
        </PaneBlock>
      </form>
    </PaneCard>
  );
}
