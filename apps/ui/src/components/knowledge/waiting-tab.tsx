import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, CircleCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PaneCard, PaneHeading } from "@/components/kit";
import { PaneBlock, PaneQuery } from "@/components/settings/pane-form";
import { EmptyState } from "@/components/ui/empty-state";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ProposalCard, InstallForm } from "@/components/knowledge/skills-tab";
import { ItemCard } from "@/components/knowledge/catalog-tab";
import { WaitingCard } from "@/components/knowledge/tools-section";
import { PluginInstallForm, PluginProposalRow, type PluginRow } from "@/components/settings/plugins-section";
import { apiJson } from "@/lib/api";
import { catalogApi, skillsApi } from "@/lib/knowledge-api";
import { toolsApi } from "@/lib/tools-api";

/** Tombol "Add…" di kepala tab Waiting: menu Skill / Plugin, tiap pilihan membuka formulir pasang di dialog. */
function AddMenu() {
  const [adding, setAdding] = useState<"skill" | "plugin" | null>(null);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="primary" size="page">
            Add…
            <ChevronDown aria-hidden="true" className="icon-sm" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setAdding("skill")}>Skill…</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setAdding("plugin")}>Plugin…</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={adding !== null} onOpenChange={(open) => !open && setAdding(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{adding === "plugin" ? "Add a plugin" : "Add a skill"}</DialogTitle>
            <DialogDescription>From a folder, a zip file, or a Git repository.</DialogDescription>
          </DialogHeader>
          {adding === "plugin" ? <PluginInstallForm onDone={() => setAdding(null)} /> : <InstallForm onDone={() => setAdding(null)} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Tab Waiting (KT-13): satu daftar antrean (skill, skill katalog, tool buatan Works, plugin), tiap baris berlabel jenis; satu primary "Add…". */
export function WaitingTab() {
  const skills = useQuery({ queryKey: ["skill-proposals"], queryFn: skillsApi.proposals, refetchInterval: 8000 });
  const catalog = useQuery({ queryKey: ["catalog", "queued"], queryFn: () => catalogApi.list("queued") });
  const tools = useQuery({ queryKey: ["supervisor-tools"], queryFn: toolsApi.list, refetchInterval: 8000 });
  const plugins = useQuery({ queryKey: ["plugins"], queryFn: () => apiJson<{ installed: PluginRow[]; proposals: PluginRow[] }>("/api/plugins") });
  const queries = [skills, catalog, tools, plugins];
  const rows = [
    ...(skills.data ?? []).map((proposal) => <ProposalCard key={`skill-${proposal.name}`} proposal={proposal} />),
    ...(catalog.data ?? []).map((item) => <ItemCard key={`catalog-${item.id}`} item={item} waiting />),
    ...(tools.data?.waiting ?? []).map((card) => <WaitingCard key={`tool-${card.name}`} card={card} />),
    ...(plugins.data?.proposals ?? []).map((plugin) => <PluginProposalRow key={`plugin-${plugin.name}`} plugin={plugin} />),
  ];

  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <PaneHeading note="New skills, tools, plugins, and updates, including ones Works proposes, stay here until you approve them.">Waiting for your approval{rows.length ? ` (${rows.length})` : ""}</PaneHeading>
        </div>
        <AddMenu />
      </div>
      <PaneCard>
        {/* Satu antrean yang gagal dimuat tidak menyembunyikan antrean lain: galat hanya tampil bila tak ada baris. */}
        <PaneQuery query={rows.length > 0 ? { isPending: false, isError: false, error: null } : (queries.find((query) => query.isPending) ?? queries.find((query) => query.isError) ?? skills)}>
          {rows.length > 0 ? (
            rows
          ) : (
            <PaneBlock>
              <EmptyState icon={CircleCheck}>Nothing is waiting.</EmptyState>
            </PaneBlock>
          )}
        </PaneQuery>
      </PaneCard>
    </div>
  );
}
