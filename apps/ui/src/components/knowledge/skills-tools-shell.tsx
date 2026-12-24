import type { ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { AppToolbar } from "@/components/app-toolbar";
import { IconButton } from "@/components/icon-button";
import { PaneCard } from "@/components/kit";
import { PageShell } from "@/components/page-shell";
import { PaneBlock, PaneQuery } from "@/components/settings/pane-form";
import { Trail, type Crumb } from "@/components/trail";
import { Button } from "@/components/ui/button";

/** Halaman anak Skills & tools: satu jejak di header (N-2) dengan tombol kembali di layar sempit (N-8). */
export function SkillsToolsShell({ title, parent, children }: { title: string; parent?: Crumb; children: ReactNode }) {
  const navigate = useNavigate();
  const home = () => void navigate({ to: "/skills-tools" });
  return (
    <>
      <AppToolbar
        title={title}
        trail={
          <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-callout">
            <IconButton label={`Back to ${parent?.label ?? "Skills & tools"}`} size={28} className="md:hidden" onClick={parent?.onClick ?? home}>
              <ArrowLeft aria-hidden="true" />
            </IconButton>
            <Trail crumbs={[{ label: "Skills & tools", onClick: home }, ...(parent ? [parent] : []), { label: title }]} />
          </nav>
        }
      />
      <PageShell>
        <h1 className="sr-only">{title}</h1>
        {/* Tanpa bungkus ini h1 tersembunyi ikut dihitung saudara: kartu pertama mendapat jarak antar kelompok. */}
        <div>{children}</div>
      </PageShell>
    </>
  );
}

export function GoneCard({ message }: { message: string }) {
  const navigate = useNavigate();
  return (
    <PaneCard>
      <PaneBlock className="flex flex-wrap items-center justify-between gap-2">
        <span>{message}</span>
        <Button size={28} variant="secondary" onClick={() => void navigate({ to: "/skills-tools" })}>
          Back to Skills &amp; tools
        </Button>
      </PaneBlock>
    </PaneCard>
  );
}

export function LoadingCard({ query }: { query: { isPending: boolean; isError: boolean; error: unknown } }) {
  return (
    <PaneCard>
      <PaneQuery query={query}>{null}</PaneQuery>
    </PaneCard>
  );
}
