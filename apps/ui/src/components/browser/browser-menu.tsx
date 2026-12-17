import { Code, Download, ExternalLink, History, Minus, Monitor, MousePointer2, MoreHorizontal, MoveHorizontal, Palette, PenLine, Plus, Puzzle, RotateCcw, Search, Settings, Trash2, User, ZoomIn } from "lucide-react";
import type { ReactNode } from "react";
import { IconButton } from "@/components/icon-button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { BrowserAppearance, BrowserViewport } from "@/lib/api";
import { stepZoom } from "@/lib/browser/suggest";

/*
 * Urutan, pemisah, ikon, dan pintasan menu mengikuti menu ⋯ browser Orca (stablyai/orca, MIT, Lovecast Inc.,
 * browser-toolbar-menu-dropdown.tsx), diadaptasi ke kit Works. Lihat docs/status/fase-34-7d-browser-toolbar-menu.md.
 */
export type BrowserMenuActions = {
  find(): void;
  zoom(factor: number): void;
  viewport(preset: BrowserViewport): void;
  appearance(mode: BrowserAppearance): void;
  hardReload(): void;
  devtools(): void;
  openExternal(): void;
  history(): void;
  clearData(): void;
  settings(): void;
  grab(): void;
  draw(): void;
  importCookies(): void;
};

const VIEWPORTS: { value: BrowserViewport; label: string }[] = [
  { value: "responsive", label: "Responsive" },
  { value: "desktop", label: "Desktop (1280 × 800)" },
  { value: "tablet", label: "Tablet (768 × 1024)" },
  { value: "mobile", label: "Mobile (390 × 844)" },
];
const APPEARANCES: { value: BrowserAppearance; label: string }[] = [
  { value: "system", label: "Follow theme" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

/** Item yang fiturnya belum ada: nonaktif, berlabel fase asalnya, tanpa handler (tidak menjalankan apa pun). */
function SoonItem({ icon, label, soon, sub = false }: { icon: ReactNode; label: string; soon: string; sub?: boolean }) {
  const content = (
    <>
      {icon}
      <span>{label}</span>
      <DropdownMenuShortcut data-browser-soon-label="">{soon}</DropdownMenuShortcut>
    </>
  );
  return sub ? (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger disabled aria-disabled="true" data-browser-soon={label}>
        {content}
      </DropdownMenuSubTrigger>
    </DropdownMenuSub>
  ) : (
    <DropdownMenuItem disabled aria-disabled="true" data-browser-soon={label}>
      {content}
    </DropdownMenuItem>
  );
}

/**
 * Menu ⋯ tab browser (34.7d), urutan Orca. Item yang fiturnya belum ada tampil nonaktif dengan label fase.
 * `hasView` false (belum ada halaman) menonaktifkan item yang butuh halaman; History dan Browser settings tetap aktif.
 */
export function BrowserMenu({ zoom, viewport, appearance, hasView, canAttach = true, actions }: { zoom: number; viewport: BrowserViewport; appearance: BrowserAppearance; hasView: boolean; canAttach?: boolean; actions: BrowserMenuActions }) {
  const keep = (event: Event) => event.preventDefault(); // zoom beberapa kali tanpa menutup menu
  const off = !hasView;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton label="Page tools" size={28} variant="plain" data-browser-menu="">
          <MoreHorizontal aria-hidden="true" />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72" aria-label="Page tools">
        <DropdownMenuItem data-browser-menu-import-cookies="" onSelect={actions.importCookies}>
          <Download aria-hidden />
          <span>Import cookies…</span>
        </DropdownMenuItem>
        <SoonItem icon={<User aria-hidden />} label="Profile" soon="Phase 34.13" sub />
        <DropdownMenuSeparator />
        <DropdownMenuItem data-browser-menu-grab="" disabled={off || !canAttach} onSelect={actions.grab}>
          <MousePointer2 aria-hidden />
          <span>Grab page element</span>
          <DropdownMenuShortcut>Ctrl+Shift+C</DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem data-browser-menu-draw="" disabled={off || !canAttach} onSelect={actions.draw}>
          <PenLine aria-hidden />
          <span>Draw on screenshot</span>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={off} onSelect={actions.find}>
          <Search aria-hidden />
          <span>Find on page</span>
          <DropdownMenuShortcut>Ctrl+F</DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem data-browser-zoom="" disabled={off} onSelect={keep}>
          <ZoomIn aria-hidden />
          <span>Zoom</span>
          <span className="ml-auto flex items-center gap-1">
            <IconButton label="Zoom out" size={24} variant="plain" disabled={off} onClick={() => actions.zoom(stepZoom(zoom, -1))}>
              <Minus aria-hidden="true" />
            </IconButton>
            <span aria-live="polite" className="min-w-10 text-center text-callout tabular-nums">
              {Math.round(zoom * 100)}%
            </span>
            <IconButton label="Zoom in" size={24} variant="plain" disabled={off} onClick={() => actions.zoom(stepZoom(zoom, 1))}>
              <Plus aria-hidden="true" />
            </IconButton>
            <IconButton label="Reset zoom to 100%" size={24} variant="plain" disabled={off || zoom === 1} onClick={() => actions.zoom(1)}>
              <RotateCcw aria-hidden="true" />
            </IconButton>
          </span>
        </DropdownMenuItem>
        {/* Fit to width perlu mengukur lebar konten halaman (skrip di view / IPC baru); belum murah dan aman. */}
        <SoonItem icon={<MoveHorizontal aria-hidden />} label="Fit to width" soon="Later" />
        <DropdownMenuSub>
          <DropdownMenuSubTrigger disabled={off}>
            <Monitor aria-hidden />
            <span>Viewport size</span>
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuRadioGroup value={viewport} onValueChange={(value) => actions.viewport(value as BrowserViewport)}>
              {VIEWPORTS.map((item) => (
                <DropdownMenuRadioItem key={item.value} value={item.value}>
                  {item.label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger disabled={off}>
            <Palette aria-hidden />
            <span>Appearance</span>
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuRadioGroup value={appearance} onValueChange={(value) => actions.appearance(value as BrowserAppearance)}>
              {APPEARANCES.map((item) => (
                <DropdownMenuRadioItem key={item.value} value={item.value}>
                  {item.label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={off} onSelect={actions.hardReload}>
          <RotateCcw aria-hidden />
          <span>Hard reload</span>
          <DropdownMenuShortcut>Ctrl+Shift+R</DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem disabled={off} onSelect={actions.devtools}>
          <Code aria-hidden />
          <span>Open browser devtools</span>
          <DropdownMenuShortcut>F12</DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem disabled={off} onSelect={actions.openExternal}>
          <ExternalLink aria-hidden />
          <span>Open in default browser</span>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <SoonItem icon={<Puzzle aria-hidden />} label="Extensions" soon="Not supported" sub />
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={actions.history}>
          <History aria-hidden />
          <span>History</span>
          <DropdownMenuShortcut>Ctrl+H</DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem data-browser-menu-clear="" onSelect={actions.clearData}>
          <Trash2 aria-hidden />
          <span>Clear browsing data…</span>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={actions.settings}>
          <Settings aria-hidden />
          <span>Browser settings…</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
