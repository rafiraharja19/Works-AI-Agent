import { useNavigate } from "@tanstack/react-router";
import { PaneCard } from "@/components/kit";
import { GoneCard, SkillsToolsShell } from "@/components/knowledge/skills-tools-shell";
import { InstallForm } from "@/components/knowledge/skills-tab";
import { CreateToolForm } from "@/components/knowledge/tools-card";
import { PluginInstallForm } from "@/components/settings/plugins-section";

const TITLES: Record<string, string> = { skill: "Add skill", plugin: "Add plugin", tool: "New tool" };

/** Halaman tambah: setelah masuk antrean, kembali ke daftar tempat "Waiting for your approval" berada di atas. */
export function SkillsToolsAdd({ kind }: { kind: string }) {
  const navigate = useNavigate();
  const done = () => void navigate({ to: "/skills-tools", search: { tab: "installed" }, ignoreBlocker: true });
  const title = Object.hasOwn(TITLES, kind) ? TITLES[kind]! : null;
  return (
    <SkillsToolsShell title={title ?? "Add"}>
      {title ? (
        <PaneCard title={title} note="Nothing is active until you approve it.">
          {kind === "skill" ? <InstallForm onDone={done} /> : kind === "plugin" ? <PluginInstallForm onDone={done} /> : <CreateToolForm onDone={done} />}
        </PaneCard>
      ) : (
        <GoneCard message="This page does not exist." />
      )}
    </SkillsToolsShell>
  );
}
