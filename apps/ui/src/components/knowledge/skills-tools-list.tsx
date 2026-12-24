import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient, type QueryClient, type QueryKey } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Plus, Search, Sparkles } from "lucide-react";
import { AppToolbar } from "@/components/app-toolbar";
import { Badge, PaneCard, Row, useAction } from "@/components/kit";
import { useSkillSuggestions } from "@/components/knowledge/memory-data";
import type { DetailKind } from "@/components/knowledge/skills-tools-detail";
import { connectorOf, pluginsQuery, skillState, toolState, useToolItems } from "@/components/knowledge/skills-tools-data";
import { PageShell } from "@/components/page-shell";
import { BrandLogo } from "@/components/provider-logo";
import { PaneBlock, PaneQuery } from "@/components/settings/pane-form";
import { Trail } from "@/components/trail";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { formatWhen } from "@/lib/format-when";
import { catalogApi, skillsApi } from "@/lib/knowledge-api";
import { pluginsApi } from "@/lib/plugins-api";
import { learningApi } from "@/lib/settings-api";
import { toolsApi } from "@/lib/tools-api";

const LIMIT = 5;
const TYPES = [
  { id: "skill", label: "Skills" },
  { id: "plugin", label: "Plugins" },
  { id: "tool", label: "Tools" },
  { id: "connector", label: "Connectors" },
] as const;

type View = { query: string; type: DetailKind | ""; open: DetailKind[]; scrollTop: number };
// N-9: keadaan daftar bertahan selama aplikasi terbuka, per QueryClient supaya tes tidak saling mewarisi.
const views = new WeakMap<QueryClient, View>();

type Item = { name: string; label: string; description: string; search: string; badge: ReactNode };
type Load = { isPending: boolean; isError: boolean; error: unknown };

type Waiting = { key: string; kind: "skill" | "lesson" | "catalog" | "tool" | "plugin"; id: string; name: string; meta: string; description: string; reject: () => Promise<unknown>; done: string; refresh: QueryKey };

/** Antrean persetujuan: hanya Review dan Reject; Approve ada di halaman tinjau. */
function WaitingBox({ focus }: { focus: boolean }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { busy, run } = useAction({ quiet: true });
  const skills = useQuery({ queryKey: ["skill-proposals"], queryFn: skillsApi.proposals, refetchInterval: 8000 });
  const catalog = useQuery({ queryKey: ["catalog", "queued"], queryFn: () => catalogApi.list("queued") });
  const tools = useQuery({ queryKey: ["supervisor-tools"], queryFn: toolsApi.list, refetchInterval: 8000 });
  const plugins = useQuery(pluginsQuery);
  const lessons = useSkillSuggestions(8000);
  const box = useRef<HTMLDivElement>(null);

  const rows: Waiting[] = [
    ...(skills.data ?? []).map((p): Waiting => ({ key: `skill-${p.name}`, kind: "skill", id: p.name, name: p.name, meta: `Skill · ${p.kind === "update" ? "Update" : "New"} · ${p.proposed_by === "user" ? "from you" : "proposed by Works"}`, description: p.description, reject: () => skillsApi.reject(p.name), done: "Proposal rejected", refresh: ["skill-proposals"] })),
    ...(lessons.data ?? []).map((p): Waiting => ({ key: `lesson-${p.id}`, kind: "lesson", id: String(p.id), name: p.payload.name ?? "Untitled skill", meta: "Skill · Suggested by Learning", description: p.payload.description ?? "", reject: () => learningApi.reject(p.id), done: "Suggestion rejected", refresh: ["learning-proposals"] })),
    ...(catalog.data ?? []).map((item): Waiting => ({ key: `catalog-${item.id}`, kind: "catalog", id: item.id, name: item.name, meta: "Skill · From the catalog", description: item.source, reject: () => catalogApi.reject(item.id), done: "Rejected", refresh: ["catalog"] })),
    ...(tools.data?.waiting ?? []).map((card): Waiting => ({ key: `tool-${card.name}`, kind: "tool", id: card.name, name: card.name, meta: `Tool · ${card.changes.is_new ? "New" : "Update"} · v${card.version} · proposed by Works`, description: card.description ?? "", reject: () => toolsApi.reject(card.name), done: "Tool rejected", refresh: ["supervisor-tools"] })),
    ...(plugins.data?.proposals ?? []).map((p): Waiting => ({ key: `plugin-${p.name}`, kind: "plugin", id: p.name, name: p.name, meta: `Plugin · ${p.kind === "update" ? "Update" : "New"} · ${p.version}`, description: p.description, reject: () => pluginsApi.reject(p.name), done: "Plugin rejected", refresh: ["plugins"] })),
  ];
  // Satu antrean yang gagal tidak menyembunyikan yang lain; baris gagalnya muncul di bawah.
  const failed = [skills, lessons, catalog, tools, plugins].find((query) => query.isError);
  const shown = rows.length > 0 || Boolean(failed);

  useEffect(() => {
    if (!focus || !shown) return;
    box.current?.scrollIntoView({ block: "start" });
    box.current?.focus();
  }, [focus, shown]);

  if (!shown) return null;
  return (
    <div ref={box} tabIndex={-1} className="outline-none">
      <PaneCard title="Waiting for your approval" badge={rows.length > 0 ? <Badge tone="warn">{rows.length}</Badge> : null} note="Nothing here is active until you approve it.">
        {rows.map((row) => (
          <Row key={row.key} icon={row.kind === "plugin" || row.kind === "catalog" ? <BrandLogo name={row.name} /> : undefined} label={<span className="break-words">{row.name}</span>} description={<><span className="block">{row.meta}</span><span className="line-clamp-2 break-words">{row.description}</span></>}>
            <Button size={28} variant="secondary" aria-label={`Review ${row.name}`} onClick={() => void navigate({ to: "/skills-tools/review/$kind/$name", params: { kind: row.kind, name: row.id } })}>
              Review
            </Button>
            <Button
              size={28}
              variant="secondary"
              aria-label={`Reject ${row.name}`}
              disabled={busy}
              onClick={async () => {
                if (await run(row.reject, row.done)) await queryClient.invalidateQueries({ queryKey: row.refresh });
              }}
            >
              Reject
            </Button>
          </Row>
        ))}
        {failed ? <PaneQuery query={failed}>{null}</PaneQuery> : null}
      </PaneCard>
    </div>
  );
}

function DeletedSkills() {
  const queryClient = useQueryClient();
  const { busy, run } = useAction({ quiet: true });
  const deleted = useQuery({ queryKey: ["skills", "deleted"], queryFn: skillsApi.deleted });
  if (!deleted.data?.length) return null;
  return (
    <PaneCard title="Deleted skills" badge={<Badge>{deleted.data.length}</Badge>} note="Skills Works asked to delete. Nothing is lost: restore one to turn it back on.">
      {deleted.data.map((skill) => (
        <Row key={skill.name} label={skill.name} description={<><span className="block">deleted {skill.deleted_at ? formatWhen(skill.deleted_at) : ""}</span><span className="block break-words">{skill.description}</span></>}>
          <Button
            size={28}
            variant="secondary"
            disabled={busy}
            onClick={async () => {
              if (await run(() => skillsApi.restore(skill.name), "Skill restored")) await queryClient.invalidateQueries({ queryKey: ["skills"] });
            }}
          >
            Restore
          </Button>
        </Row>
      ))}
    </PaneCard>
  );
}

/** Daftar satu halaman Skills & tools; `focusWaiting` untuk tautan `?section=waiting`, `initialType` untuk `?type=`. */
export function SkillsToolsList({ focusWaiting = false, initialType }: { focusWaiting?: boolean; initialType?: DetailKind }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [view] = useState<View>(() => views.get(queryClient) ?? { query: "", type: "", open: [], scrollTop: 0 });
  const [query, setQuery] = useState(view.query);
  const [type, setType] = useState<DetailKind | "">(initialType ?? view.type);
  const [open, setOpen] = useState(view.open);
  const scroller = useRef<HTMLDivElement>(null);
  const restored = useRef(false);

  useEffect(() => {
    views.set(queryClient, Object.assign(view, { query, type, open }));
  }, [queryClient, view, query, type, open]);

  const skills = useQuery({ queryKey: ["skills"], queryFn: skillsApi.list });
  const plugins = useQuery(pluginsQuery);
  const { items: tools, queries: [registry, catalog] } = useToolItems();
  const connectors = [...new Set(tools.map(connectorOf).filter((name): name is string => name !== null))];

  const items: Record<DetailKind, Item[]> = {
    skill: (skills.data ?? []).map((skill) => ({ name: skill.name, label: skill.name, description: skill.description, search: `${skill.name} ${skill.description}`, badge: <Badge tone={skill.tampered ? "bad" : skill.enabled ? "good" : "neutral"}>{skillState(skill)}</Badge> })),
    plugin: (plugins.data?.installed ?? []).map((plugin) => ({ name: plugin.name, label: plugin.name, description: plugin.description, search: `${plugin.name} ${plugin.description}`, badge: <Badge>{plugin.version}</Badge> })),
    tool: tools.filter((tool) => tool.source !== "mcp").map((tool) => ({ name: tool.name, label: tool.label, description: tool.description, search: `${tool.name} ${tool.label} ${tool.description}`, badge: <Badge>{toolState(tool)}</Badge> })),
    connector: connectors.map((name) => {
      const own = tools.filter((tool) => connectorOf(tool) === name);
      return { name, label: name, description: own.map((tool) => tool.label).join(", "), search: `${name} ${own.map((tool) => `${tool.name} ${tool.description}`).join(" ")}`, badge: <Badge>{own.length === 1 ? "1 tool" : `${own.length} tools`}</Badge> };
    }),
  };
  const loads: Record<DetailKind, Load> = {
    skill: skills,
    plugin: plugins,
    tool: [registry!, catalog!].find((q) => q.isError) ?? [registry!, catalog!].find((q) => q.isPending) ?? catalog!,
    connector: catalog!,
  };
  const adds: Record<DetailKind, { label: string; go: () => void }> = {
    skill: { label: "Add skill", go: () => void navigate({ to: "/skills-tools/add/$kind", params: { kind: "skill" } }) },
    plugin: { label: "Add plugin", go: () => void navigate({ to: "/skills-tools/add/$kind", params: { kind: "plugin" } }) },
    tool: { label: "New tool", go: () => void navigate({ to: "/skills-tools/add/$kind", params: { kind: "tool" } }) },
    connector: { label: "Manage connectors in Settings", go: () => void navigate({ to: "/settings", search: { section: "access" } }) },
  };

  const needle = query.trim().toLowerCase();
  const groups = TYPES.filter((group) => !type || group.id === type)
    .map((group) => ({ ...group, hits: items[group.id].filter((item) => !needle || item.search.toLowerCase().includes(needle)) }))
    .filter((group) => !needle || group.hits.length > 0 || loads[group.id].isPending || loads[group.id].isError);

  const ready = !skills.isPending && !plugins.isPending && !catalog!.isPending;
  useLayoutEffect(() => {
    if (restored.current || !ready || !scroller.current) return;
    restored.current = true;
    if (!focusWaiting) scroller.current.scrollTop = view.scrollTop;
  }, [ready, focusWaiting, view]);

  return (
    <>
      <AppToolbar
        title="Skills & tools"
        trail={
          <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-callout">
            <Trail crumbs={[{ label: "Skills & tools" }]} />
          </nav>
        }
      />
      <PageShell scrollRef={scroller} onScroll={(top) => (view.scrollTop = top)}>
        <div className="flex flex-col gap-1">
          <h1 className="text-settings-title font-semibold text-foreground">Skills &amp; tools</h1>
          <p className="text-settings-page-desc text-muted-foreground">What Works can use now. Tools that write, run, or send always ask first.</p>
        </div>
        <div className="mt-9 flex flex-col gap-6">
          {needle ? null : <WaitingBox focus={focusWaiting} />}
          <ListToolbar
            // Jarak antarkelompok (40 px) setelah kotak Waiting; tanpa kotak itu kotak cari menjadi anak pertama.
            className="[*+&]:mt-10"
            query={query}
            onQueryChange={setQuery}
            searchLabel="Search skills and tools"
            placeholder="Search skills and tools…"
            filter={{ label: "Type", groups: [{ label: "Type", value: type, all: "", onChange: (next) => setType(next as DetailKind | ""), options: [{ value: "", label: "All types" }, ...TYPES.map(({ id, label }) => ({ value: id, label }))] }] }}
          />
          {groups.map(({ id, label, hits }) => {
            const all = Boolean(needle) || open.includes(id);
            const total = items[id].length;
            return (
              <PaneCard key={id} title={label} badge={total > 0 ? <Badge>{hits.length}</Badge> : null}>
                <PaneQuery query={total > 0 ? { isPending: false, isError: false, error: null } : loads[id]}>
                  {(all ? hits : hits.slice(0, LIMIT)).map((item) => (
                    <Row
                      key={item.name}
                      icon={id === "plugin" || id === "connector" ? <BrandLogo name={item.name} /> : undefined}
                      label={<span className="break-words">{item.label}</span>}
                      description={item.description ? <span className="line-clamp-2 break-words">{item.description}</span> : undefined}
                      onClick={() => void navigate({ to: "/skills-tools/$kind/$name", params: { kind: id, name: item.name } })}
                    >
                      {item.badge}
                    </Row>
                  ))}
                  {total === 0 ? (
                    <PaneBlock className="text-callout text-muted-foreground">No {label.toLowerCase()} installed yet.</PaneBlock>
                  ) : null}
                  {!needle && total > LIMIT ? (
                    <PaneBlock className="flex justify-end py-1.5">
                      <Button size={24} variant="plain" aria-expanded={all} onClick={() => setOpen((ids) => (ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id]))}>
                        {all ? "Show less" : `Show all ${total}`}
                      </Button>
                    </PaneBlock>
                  ) : null}
                </PaneQuery>
                <Row label={adds[id].label} icon={<Plus aria-hidden="true" className="size-4 text-muted-foreground" />} onClick={adds[id].go} />
              </PaneCard>
            );
          })}
          {groups.length === 0 ? (
            <PaneCard>
              <PaneBlock>
                <EmptyState icon={Search} action={<Button size={28} variant="secondary" onClick={() => setQuery("")}>Clear search</Button>}>
                  Nothing matches.
                </EmptyState>
              </PaneBlock>
            </PaneCard>
          ) : null}
          {(!type || type === "skill") && !needle ? <DeletedSkills /> : null}
          <PaneCard>
            <Row label="Add from catalog" description="Skills, connectors and plugins checked by the Works team." icon={<Sparkles aria-hidden="true" className="size-4 text-muted-foreground" />} onClick={() => void navigate({ to: "/skills-tools/catalog" })} />
          </PaneCard>
        </div>
      </PageShell>
    </>
  );
}
