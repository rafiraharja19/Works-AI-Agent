import { Code, ExternalLink, History, Minus, MoreHorizontal, Plus, RefreshCw, Search } from "lucide-react";
import { IconButton } from "@/components/icon-button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { BrowserAppearance, BrowserViewport } from "@/lib/api";
import { UnstyledButton } from "@/components/ui/unstyled";
import { stepZoom } from "@/lib/browser/suggest";

export type BrowserMenuActions = {
  find(): void;
  zoom(factor: number): void;
  viewport(preset: BrowserViewport): void;
  appearance(mode: BrowserAppearance): void;
  hardReload(): void;
  devtools(): void;
  openExternal(): void;
  history(): void;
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
const SOON = ["Import cookies", "Profile", "Extensions", "Browser settings"];

/** Menu ⋯ tab browser (34.7): alat halaman. Item "ADR 34.13" sengaja nonaktif dan tanpa kode di baliknya. */
export function BrowserMenu({ zoom, viewport, appearance, actions }: { zoom: number; viewport: BrowserViewport; appearance: BrowserAppearance; actions: BrowserMenuActions }) {
  const keep = (event: Event) => event.preventDefault(); // zoom beberapa kali tanpa menutup menu
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton label="Page tools" size={32} variant="plain" data-browser-menu="">
          <MoreHorizontal className="icon-md" aria-hidden="true" />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuItem onSelect={actions.find}>
          <Search aria-hidden />
          Find on page
        </DropdownMenuItem>
        <DropdownMenuItem data-browser-zoom="" onSelect={keep} className="justify-between">
          <span>Zoom</span>
          <span className="flex items-center gap-1">
            <IconButton label="Zoom out" size={32} variant="plain" onClick={() => actions.zoom(stepZoom(zoom, -1))}>
              <Minus className="icon-md" aria-hidden="true" />
            </IconButton>
            <UnstyledButton aria-label="Reset zoom to 100%" className="h-8 min-w-12 rounded-md text-center text-callout tabular-nums hover:bg-surface" onClick={() => actions.zoom(1)}>
              {Math.round(zoom * 100)}%
            </UnstyledButton>
            <IconButton label="Zoom in" size={32} variant="plain" onClick={() => actions.zoom(stepZoom(zoom, 1))}>
              <Plus className="icon-md" aria-hidden="true" />
            </IconButton>
          </span>
        </DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>Viewport size</DropdownMenuSubTrigger>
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
          <DropdownMenuSubTrigger>Appearance</DropdownMenuSubTrigger>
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
        <DropdownMenuItem onSelect={actions.hardReload}>
          <RefreshCw aria-hidden />
          Hard reload
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={actions.devtools}>
          <Code aria-hidden />
          Open DevTools
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={actions.openExternal}>
          <ExternalLink aria-hidden />
          Open in default browser
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={actions.history}>
          <History aria-hidden />
          History
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Coming later</DropdownMenuLabel>
        {SOON.map((label) => (
          <DropdownMenuItem key={label} disabled className="justify-between">
            {label}
            <span className="text-caption text-muted-foreground">ADR 34.13</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
