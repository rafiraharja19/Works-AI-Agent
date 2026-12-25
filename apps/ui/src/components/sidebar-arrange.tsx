import { useRef, useState, type DragEvent, type MouseEvent } from "react";
import { ArrowDown, ArrowUp, EyeOff, SlidersHorizontal } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { notify } from "@/lib/notify";
import { hiddenMessage, moveSidebarItem, readSidebarLayout, saveSidebarLayout, SIDEBAR_ITEMS, type SidebarItemId, type SidebarLayout } from "@/lib/sidebar-layout";

const DRAG_MIME = "application/x-works-sidebar-item";

const itemOf = (event: { target: EventTarget }) => (event.target as Element).closest?.<HTMLElement>("[data-sidebar-item]") ?? null;
const idOf = (element: HTMLElement) => element.dataset.sidebarItem as SidebarItemId;

/**
 * Klik kanan dan menyeret di sidebar (36.11c, SB-10). Semua ditangani di satu pembungkus: baris cukup punya `data-sidebar-item`
 * dan `draggable`. Keyboard: Shift+F10 atau tombol Menu memicu `contextmenu` dari baris yang terfokus.
 */
export function useSidebarArrange({ layout, shown, onCustomize }: { layout: SidebarLayout; shown: SidebarItemId[]; onCustomize?: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const dragged = useRef<SidebarItemId | null>(null);
  const refocus = useRef<SidebarItemId | null>(null);
  const [menu, setMenu] = useState<{ id: SidebarItemId | null; x: number; y: number } | null>(null);
  const [announce, setAnnounce] = useState("");

  const move = (id: SidebarItemId, targetId: SidebarItemId) => saveSidebarLayout({ ...layout, order: moveSidebarItem(layout.order, id, targetId) });
  const clearDrop = () => root.current?.querySelectorAll("[data-drop]").forEach((element) => element.removeAttribute("data-drop"));
  const target = (event: DragEvent) => {
    const element = itemOf(event);
    return dragged.current && element && idOf(element) !== dragged.current ? element : null;
  };

  const areaProps = {
    ref: root,
    onContextMenu: (event: MouseEvent<HTMLDivElement>) => {
      const element = event.target as HTMLElement;
      // Peristiwa dari portal (dialog, menu) dan isian teks bukan urusan sidebar.
      if (!event.currentTarget.contains(element) || element.closest("input, textarea")) return;
      const item = itemOf(event);
      if (!item && !onCustomize) return;
      event.preventDefault();
      let { clientX: x, clientY: y } = event;
      if (!x && !y) ({ left: x, bottom: y } = (item ?? element).getBoundingClientRect());
      setMenu({ id: item ? idOf(item) : null, x, y });
    },
    onDragStart: (event: DragEvent) => {
      const item = itemOf(event);
      dragged.current = item ? idOf(item) : null;
      if (!item) return;
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData(DRAG_MIME, idOf(item));
    },
    onDragOver: (event: DragEvent) => {
      const element = target(event);
      clearDrop();
      if (!element) return;
      event.preventDefault();
      element.dataset.drop = layout.order.indexOf(dragged.current!) < layout.order.indexOf(idOf(element)) ? "after" : "before";
    },
    onDrop: (event: DragEvent) => {
      const element = target(event);
      clearDrop();
      if (!element) return;
      event.preventDefault();
      move(dragged.current!, idOf(element));
      dragged.current = null;
    },
    onDragEnd: () => {
      dragged.current = null;
      clearDrop();
    },
  };

  const id = menu?.id ?? null;
  const item = SIDEBAR_ITEMS.find((entry) => entry.id === id);
  const at = id ? shown.indexOf(id) : -1;

  const step = (by: 1 | -1) => {
    const next = moveSidebarItem(layout.order, id!, shown[at + by]!);
    saveSidebarLayout({ ...layout, order: next });
    refocus.current = id;
    setAnnounce(`${item!.label} is now number ${at + by + 1} of ${shown.length}.`);
  };

  const hide = () => {
    const choice = id === "inbox" ? "count" : "hide";
    const previous = layout.vis[id!];
    saveSidebarLayout({ ...layout, vis: { ...layout.vis, [id!]: choice } });
    refocus.current = shown[at - 1] ?? shown[at + 1] ?? null;
    notify.undo(hiddenMessage(id!, choice), {
      label: "Undo",
      onClick: () => {
        const now = readSidebarLayout();
        saveSidebarLayout({ ...now, vis: { ...now.vis, [id!]: previous } });
      },
    });
  };

  const menuNode = (
    <>
      {menu ? (
        <DropdownMenu open onOpenChange={(open) => !open && setMenu(null)}>
          <DropdownMenuTrigger asChild>
            <span aria-hidden="true" className="fixed" style={{ left: menu.x, top: menu.y }} />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            wide
            aria-label={item?.label ?? "Sidebar"}
            aria-labelledby={undefined}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              const key = refocus.current ?? id;
              refocus.current = null;
              const element = key ? root.current?.querySelector<HTMLElement>(`[data-sidebar-item="${key}"]`) : null;
              (element?.matches("a, button") ? element : element?.querySelector<HTMLElement>("a, button"))?.focus();
            }}
          >
            {item ? (
              <>
                <DropdownMenuItem disabled={at <= 0} onSelect={() => step(-1)}>
                  <ArrowUp aria-hidden="true" />
                  Move up
                </DropdownMenuItem>
                <DropdownMenuItem disabled={at < 0 || at >= shown.length - 1} onSelect={() => step(1)}>
                  <ArrowDown aria-hidden="true" />
                  Move down
                </DropdownMenuItem>
                {item.allowed.length === 0 ? null : (
                  <DropdownMenuItem disabled={id === "inbox" && layout.vis.inbox === "count"} onSelect={hide}>
                    <EyeOff aria-hidden="true" />
                    {id === "inbox" ? "Show only when waiting" : "Hide from sidebar"}
                  </DropdownMenuItem>
                )}
              </>
            ) : null}
            {onCustomize ? (
              <>
                {item ? <DropdownMenuSeparator /> : null}
                <DropdownMenuItem onSelect={onCustomize}>
                  <SlidersHorizontal aria-hidden="true" />
                  Customize sidebar…
                </DropdownMenuItem>
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
      {announce ? <span role="status" className="sr-only">{announce}</span> : null}
    </>
  );

  return { areaProps, menu: menuNode };
}
