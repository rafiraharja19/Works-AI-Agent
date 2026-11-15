import { useEffect, useState } from "react";
import { Check, Folders, Github, GitBranch } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { RailRow } from "@/components/inspector/session-rail";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuItemText, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { UnstyledButton } from "@/components/ui/unstyled";
import { ApiError, apiJson } from "@/lib/api";
import { notify } from "@/lib/notify";
import { cn } from "@/lib/utils";

type GitInfo = { branch: string; is_worktree: boolean; repo: string | null; branches: string[]; worktrees: { path: string; branch: string; head: string }[] };
type PrStatus =
  | { github: "not_connected"; catalog_id: string }
  | { github: "error" }
  | { github: "connected"; pr: { number: number; title: string; url: string | null; ci: "success" | "pending" | "failure" | null } | null };

const REFRESH_MS = 15_000;
const CI_DOT = { success: "bg-success", pending: "bg-accent animate-pulse motion-reduce:animate-none", failure: "bg-destructive" } as const;
const CI_LABEL = { success: "CI passed", pending: "CI running", failure: "CI failed" } as const;
const DIRTY_TEXT = "Can’t switch branch: uncommitted changes. Commit or stash them first.";
const norm = (path: string) => path.replace(/[\\/]+$/, "").replaceAll("\\", "/").toLowerCase();
const CAPTION = "px-2 pb-0.5 pt-1.5 text-caption font-normal text-muted-foreground";

/**
 * Baris Git kartu Environment (6.2, mockup 0.3 `.git`): cabang + pill worktree + "#123" dengan titik CI, baris repo atau
 * "Connect GitHub", dan popover Branches/Worktrees. Hilang bila folder kerja bukan repo git.
 */
export function GitRow({ conversationId, pending, folder }: { conversationId: string; pending: boolean; folder: string | null }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const base = `/api/conversations/${encodeURIComponent(conversationId)}`;
  // Interval berjalan hanya saat jendela fokus (perilaku bawaan react-query); giliran yang selesai memuat ulang (efek di bawah).
  const live = { refetchInterval: REFRESH_MS, refetchOnWindowFocus: true, retry: false } as const;
  const git = useQuery({ queryKey: ["git", conversationId], queryFn: async () => (await apiJson<{ git: GitInfo | null }>(`${base}/git`)).git, ...live });
  const info = git.data ?? null;
  const pr = useQuery({ queryKey: ["git-pr", conversationId, info?.branch ?? null], queryFn: () => apiJson<PrStatus>(`${base}/git/pr`), enabled: Boolean(info), ...live }).data;
  const { refetch: refetchGit } = git;
  useEffect(() => {
    if (!pending) void refetchGit();
  }, [pending, refetchGit]);

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["work-folder", conversationId] }),
      queryClient.invalidateQueries({ queryKey: ["git", conversationId] }),
      queryClient.invalidateQueries({ queryKey: ["git-pr", conversationId] }),
    ]);
  const switchBranch = useMutation({
    mutationFn: (branch: string) => apiJson(`${base}/git/switch`, { method: "POST", json: { branch } }),
    onSuccess: async () => {
      setOpen(false);
      await refresh();
    },
    onError: (e) => setError(e instanceof ApiError && e.code === "git_dirty" ? DIRTY_TEXT : e instanceof Error ? e.message : "Could not switch branch."),
  });
  const switchWorktree = useMutation({
    mutationFn: (path: string) => apiJson(`${base}/work-folder`, { method: "PUT", json: { path } }),
    onSuccess: async () => {
      setOpen(false);
      await refresh();
    },
    onError: (e) => notify.error("Could not switch worktree.", { cause: e }),
  });

  if (!info) return null;
  const prData = pr?.github === "connected" ? pr.pr : null;
  return (
    <div>
      <div className={cn("group -mx-1.5 rounded-control px-1.5 hover:bg-surface focus-within:bg-surface", open && "bg-surface")}>
        <RailRow icon={GitBranch}>
          <DropdownMenu
            open={open}
            onOpenChange={(next) => {
              setOpen(next);
              setError(null);
            }}
          >
            <DropdownMenuTrigger asChild>
              <UnstyledButton type="button" aria-label="Branch and worktree" className="flex h-6 min-w-0 items-center gap-2 rounded-control">
                <span className="min-w-0 truncate text-foreground" title={info.branch}>
                  {info.branch}
                </span>
                {info.is_worktree ? <span className="shrink-0 rounded-full bg-surface px-1.5 text-caption leading-4 text-muted-foreground group-hover:bg-background">worktree</span> : null}
              </UnstyledButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" wide>
              <DropdownMenuLabel className={CAPTION}>Branches</DropdownMenuLabel>
              {info.branches.map((name) => (
                <DropdownMenuItem
                  key={name}
                  disabled={switchBranch.isPending}
                  onSelect={(event) => {
                    event.preventDefault(); // tetap terbuka: galat "belum di-commit" tampil di popover
                    if (name === info.branch) return setOpen(false);
                    setError(null);
                    switchBranch.mutate(name);
                  }}
                >
                  <Check className={cn("icon-sm", name !== info.branch && "invisible")} aria-hidden="true" />
                  <DropdownMenuItemText className="truncate">{name}</DropdownMenuItemText>
                </DropdownMenuItem>
              ))}
              {error ? (
                <p role="alert" className="px-2 pb-1.5 pt-1 text-footnote text-destructive-text">
                  {error}
                </p>
              ) : null}
              {info.worktrees.length > 1 ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel className={CAPTION}>Worktrees</DropdownMenuLabel>
                  {info.worktrees.map((tree) => (
                    <DropdownMenuItem key={tree.path} disabled={switchWorktree.isPending} onSelect={() => (folder && norm(folder) === norm(tree.path) ? undefined : switchWorktree.mutate(tree.path))}>
                      <Folders className="icon-sm" aria-hidden="true" />
                      <DropdownMenuItemText description={tree.path}>{tree.branch || tree.head}</DropdownMenuItemText>
                    </DropdownMenuItem>
                  ))}
                </>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
          {prData ? (
            <UnstyledButton
              type="button"
              aria-label={`Open pull request #${prData.number}${prData.ci ? `, ${CI_LABEL[prData.ci]}` : ""}`}
              title={prData.title}
              disabled={!prData.url}
              onClick={() => window.open(prData.url as string, "_blank", "noopener,noreferrer")}
              className="ml-auto inline-flex shrink-0 items-center gap-1.5 rounded-control text-muted-foreground outline-none hover:text-foreground"
            >
              #{prData.number}
              {prData.ci ? <span data-ci={prData.ci} className={cn("size-1.5 rounded-full", CI_DOT[prData.ci])} aria-hidden="true" /> : null}
            </UnstyledButton>
          ) : null}
        </RailRow>
        {info.repo && pr?.github !== "not_connected" ? (
          <RailRow icon={Github}>
            <span className="min-w-0 truncate">{info.repo}</span>
          </RailRow>
        ) : null}
      </div>
      {pr?.github === "not_connected" ? (
        <RailRow icon={Github}>
          <UnstyledButton type="button" className="rounded-control text-caption text-accent-link outline-none hover:underline" onClick={() => void navigate({ to: "/skills-tools", search: { tab: "catalog", item: pr.catalog_id } })}>
            Connect GitHub
          </UnstyledButton>
        </RailRow>
      ) : null}
    </div>
  );
}
