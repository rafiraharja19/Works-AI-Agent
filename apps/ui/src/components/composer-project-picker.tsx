import { useId, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronDown, CircleX, Folder, FolderPlus, Monitor } from "lucide-react";
import { apiJson, grantFolder, isRemoteBrowser } from "@/lib/api";
import { getActiveRuntimeKey, setRuntimePendingWorkFolder, useChatStore, useConversationRuntime } from "@/lib/chat-store";
import { notify } from "@/lib/notify";
import { baseName, cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import { UnstyledButton } from "@/components/ui/unstyled";

type RecentFolder = { path: string; name: string; missing: boolean };
type Option = { id: string; label: string; detail?: string; icon: typeof Folder; disabled?: boolean; selected?: boolean; run: () => void };

const PILL = "inline-flex h-8 min-w-0 max-w-60 items-center gap-1.5 rounded-full px-2.5 text-body hover:bg-composer-foreground/10 aria-expanded:bg-composer-foreground/10";

/** 38.2m: baris pilihan di bawah composer New chat. Plugins dan Skills menyusul di 38.2p. */
export function ComposerOptionsStrip({ runtimeKey }: { runtimeKey?: string | null }) {
  useChatStore(); // runtime aktif bisa berganti
  const key = runtimeKey ?? getActiveRuntimeKey();
  const runtime = useConversationRuntime(key);
  const remote = isRemoteBrowser();
  const blocked = runtime.incognito ? "Incognito chats are not saved, so they cannot use a project" : remote ? "Choose this in the desktop app" : null;
  const selected = blocked ? null : runtime.pendingWorkFolder;
  return (
    <div data-composer-strip="" className="-mt-7 px-3.5">
      <div role="group" aria-label="Project" className="composer-tray flex items-center gap-1 rounded-b-composer border-hairline bg-surface px-2 pb-1.5 pt-8">
        <ProjectPicker runtimeKey={key} selected={selected} blocked={blocked} />
        <span className="flex-1" />
        <span className="inline-flex shrink-0 items-center gap-1.5 px-2.5 text-body text-muted-foreground" title="Works runs on this computer">
          <Monitor className="icon-md" aria-hidden />
          <span className="@max-[520px]/strip:sr-only">{remote ? window.location.hostname : "This computer"}</span>
        </span>
      </div>
      {!blocked && runtime.workFolderError ? (
        <p role="alert" className="px-4 pt-1.5 text-left text-footnote text-destructive-text">
          {runtime.workFolderError}
        </p>
      ) : null}
    </div>
  );
}

function ProjectPicker({ runtimeKey, selected, blocked }: { runtimeKey: string; selected: string | null; blocked: string | null }) {
  const listId = `projects-${useId()}`;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const picked = useRef(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const desktop = typeof window === "undefined" ? undefined : window.works?.desktop;
  const recent = useQuery({
    queryKey: ["work-folders-recent"],
    queryFn: () => apiJson<{ folders: RecentFolder[] }>("/api/work-folders/recent"),
    enabled: open,
    staleTime: 0,
    retry: false,
  });

  const choose = (path: string | null) => setRuntimePendingWorkFolder(runtimeKey, path);
  // Izin memakai jalur yang sama dengan Settings › Access (satu dialog Windows).
  const allow = (path: string) => grantFolder({ kind: "allowed", path, access: "readwrite" });
  const apply = async (getPath: () => Promise<string | null>) => {
    try {
      const path = await getPath();
      if (path) choose(path);
    } catch (error) {
      notify.error("Could not use that folder.", { cause: error });
    }
  };
  const browse = () =>
    apply(async () => {
      const path = await desktop!.pickFolder(selected ?? undefined);
      return path && (await allow(path)) ? path : null;
    });
  // Folder Recent bisa hanya pernah dikonfirmasi untuk satu percakapan (38.2n): minta izin Access bila server memintanya.
  const pickRecent = (path: string) =>
    apply(async () => {
      const check = await apiJson<{ needs_confirmation: boolean }>("/api/permissions/folders/prepare", { method: "POST", json: { path, access: "readwrite", kind: "allowed" } });
      return !check.needs_confirmation || (await allow(path)) ? path : null;
    });

  const folders = recent.data?.folders ?? [];
  const needle = query.trim().toLowerCase();
  const rows: Option[] = folders
    .filter((folder) => `${folder.name} ${folder.path}`.toLowerCase().includes(needle))
    .map((folder) => ({
      id: folder.path,
      label: folder.name,
      detail: folder.missing ? "Folder not found" : folder.path,
      icon: Folder,
      disabled: folder.missing,
      selected: folder.path === selected,
      run: () => (folder.path === selected ? choose(null) : void pickRecent(folder.path)),
    }));
  const actions: Option[] = [
    ...(desktop?.pickFolder ? [{ id: "choose", label: "Choose folder…", icon: FolderPlus, run: () => void browse() }] : []),
    ...(selected ? [{ id: "none", label: "No project", detail: "Files go to your default folder", icon: CircleX, run: () => choose(null) }] : []),
  ];
  const options = [...rows, ...actions];
  const usable = options.map((option, index) => (option.disabled ? -1 : index)).filter((index) => index >= 0);
  const current = usable.includes(active) ? active : (usable[0] ?? -1);

  const run = (option: Option | undefined) => {
    if (!option || option.disabled) return;
    picked.current = true;
    setOpen(false);
    option.run();
  };
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return;
    const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (step && usable.length) {
      event.preventDefault();
      const next = usable[(usable.indexOf(current) + step + usable.length) % usable.length]!;
      setActive(next);
      document.getElementById(`${listId}-${next}`)?.scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter") {
      event.preventDefault();
      run(options[current]);
    }
  };

  const row = (option: Option, index: number) => {
    const Icon = option.icon;
    return (
      <div
        key={option.id}
        id={`${listId}-${index}`}
        role="option"
        aria-selected={Boolean(option.selected)}
        aria-disabled={option.disabled || undefined}
        onMouseMove={() => !option.disabled && setActive(index)}
        onClick={() => run(option)}
        className={cn("flex min-h-10 items-center gap-2.5 rounded-control px-2.5 py-1.5 text-left", option.disabled ? "cursor-not-allowed" : "cursor-pointer", index === current && "bg-accent-soft")}
      >
        <Icon className="icon-md shrink-0" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className={cn("block truncate text-body", option.disabled && "text-muted-foreground")}>{option.label}</span>
          {option.detail ? <span className="block truncate text-caption text-muted-foreground">{option.detail}</span> : null}
        </span>
        {option.selected ? <Check className="icon-md shrink-0 text-accent-link" aria-hidden /> : null}
      </div>
    );
  };

  const label = selected ? baseName(selected) : "Select project";
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next && blocked) return;
        setOpen(next);
        setQuery("");
        setActive(0);
        picked.current = false;
      }}
    >
      <PopoverTrigger asChild>
        <UnstyledButton
          ref={triggerRef}
          type="button"
          data-hit
          aria-haspopup="listbox"
          aria-disabled={blocked ? true : undefined}
          aria-label={blocked ? undefined : selected ? `Project: ${label}` : label}
          title={blocked ?? selected ?? undefined}
          className={cn(PILL, blocked && "cursor-not-allowed text-muted-foreground hover:bg-transparent")}
        >
          <Folder className="icon-md shrink-0" aria-hidden />
          <span className="truncate">{label}</span>
          <ChevronDown className="icon-sm shrink-0" aria-hidden />
          {blocked ? <span className="sr-only">{blocked}</span> : null}
        </UnstyledButton>
      </PopoverTrigger>
      <PopoverContent
        tone="menu"
        side="bottom"
        align="start"
        className="w-[340px] max-w-[calc(100vw-2rem)] p-1.5"
        onCloseAutoFocus={(event) => {
          if (!picked.current) return;
          // Sesudah memilih, kembali mengetik di composer pane ini.
          const editor = triggerRef.current?.closest("[data-chat-landing]")?.querySelector<HTMLElement>("[data-composer-input]");
          if (editor) {
            event.preventDefault();
            editor.focus();
          }
        }}
      >
        <input
          autoFocus
          role="combobox"
          aria-expanded
          aria-controls={listId}
          aria-activedescendant={current >= 0 ? `${listId}-${current}` : undefined}
          aria-label="Search projects"
          placeholder="Search projects"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          className="mb-1 w-full border-b bg-transparent px-2.5 py-2 text-body text-foreground outline-none"
        />
        <div id={listId} role="listbox" aria-label="Projects">
          <div className="max-h-[min(236px,30vh)] overflow-y-auto">
            {rows.length ? <p className="px-2.5 pt-1.5 text-caption text-muted-foreground">Recent</p> : null}
            {rows.map(row)}
            {!rows.length ? (
              <p className="px-2.5 py-3.5 text-body text-muted-foreground">
                {recent.isPending ? <Spinner /> : recent.isError ? "Could not load recent folders." : folders.length ? "No project matches" : "No projects yet. A project is a folder that Works may read and change."}
              </p>
            ) : null}
          </div>
          {actions.length ? <div className="mt-1 border-t pt-1">{actions.map((option, index) => row(option, rows.length + index))}</div> : null}
        </div>
      </PopoverContent>
    </Popover>
  );
}
