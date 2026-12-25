/**
 * 38.2h: lines at the right edge of the chat, one per message the user typed
 * (docs/design/rencana-penanda-pesan.md §3 and mockup-penanda-pesan.html).
 * All state lives here so scrolling and hovering never re-render the message list.
 */
import { ChevronDown, ChevronUp, Search, X } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from "react";
import { IconButton } from "@/components/icon-button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { UnstyledButton } from "@/components/ui/unstyled";
import type { ChatMessage } from "@/lib/chat/types";
import { flashMessage } from "@/lib/highlight-message";
import {
  RAIL_PITCH,
  activeIndex,
  filterMessages,
  lineCap,
  messageAge,
  messageLabel,
  railMessages,
  sampleMessages,
  snippet,
  waveDepth,
  waveY,
  type RailMessage,
} from "@/lib/message-rail";
import { cn } from "@/lib/utils";

/** `ids` are the lines frozen when the preview opened; `slid` once the wheel or arrows moved it. */
type Hover = { id: string; slot: number; ids: (string | null)[]; slid: boolean };
type Search = { query: string; selected: string; opener: string };

const MIN_AREA_WIDTH = 512;
const SCROLL_REST_MS = 120;
const JUMP_GAP = 12;
const ALIGN_FRAMES = 12;
/** Any of these on the chat means the user has taken over scrolling. */
const USER_INPUT = ["wheel", "pointerdown", "keydown"];

const Marked = ({ text, query, lead }: { text: string; query: string; lead: number }) => {
  const [before, match, after] = snippet(text, query, lead);
  if (!match) return <>{before}</>;
  return (
    <>
      {before}
      <mark className="bg-transparent font-semibold text-foreground underline underline-offset-2">{match}</mark>
      {after}
    </>
  );
};

export function ChatMessageRail({ messages, scrollRef }: { messages: ChatMessage[]; scrollRef: RefObject<HTMLElement | null> }) {
  const items = useMemo(() => railMessages(messages), [messages]);
  const uid = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const [area, setArea] = useState({ width: 0, height: 0 });
  const [activeId, setActiveId] = useState<string | null>(null);
  const [tabId, setTabId] = useState<string | null>(null);
  const [hover, setHover] = useState<Hover | null>(null);
  const [search, setSearch] = useState<Search | null>(null);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const clicked = useRef<string | null>(null);
  const pendingFocus = useRef<string | null>(null);
  const quietFocus = useRef(false);
  const wheel = useRef({ sum: 0, at: 0 });
  const direction = useRef<"up" | "down" | null>(null);
  const searchHeight = useRef<number | null>(null);
  const stopAligning = useRef<() => void>(() => {});

  const position = (list: RailMessage[], id: string | null) => list.findIndex((item) => item.id === id);
  const active = position(items, activeId) >= 0 ? activeId : (items.at(-1)?.id ?? null);

  const results = search ? filterMessages(items, search.query) : items;
  const cap = lineCap(area.height);
  let lines: (RailMessage | null)[];
  let selected = -1;
  if (search) {
    const from = position(items, search.selected);
    const next = results.findIndex((item) => position(items, item.id) >= from);
    selected = next >= 0 ? next : results.length - 1;
    lines = sampleMessages(results, cap, [results[selected]?.id ?? null]);
  } else {
    if (hover) selected = position(items, hover.id);
    if (hover?.slid && selected >= 0) lines = hover.ids.map((_, slot) => items[selected + slot - hover.slot] ?? null);
    else if (hover) lines = hover.ids.map((id) => items[position(items, id)] ?? null);
    else lines = sampleMessages(items, cap, [active, tabId]);
  }
  const open = Boolean(search) || selected >= 0;
  const chosen = open ? results[selected] : undefined;
  const lit = open ? chosen?.id : active;
  const present = (id: string | null) => lines.some((item) => item?.id === id);
  const tabStop = [tabId, active].find(present) ?? lines.find(Boolean)?.id;
  const hidden = !items.length || (area.width > 0 && area.width < MIN_AREA_WIDTH);

  const findMessage = (id: string) =>
    Array.from(scrollRef.current?.querySelectorAll<HTMLElement>('[id^="msg-"]') ?? []).find((node) => node.id === `msg-${id}`);
  const tickOf = (id: string) =>
    Array.from(rootRef.current?.querySelectorAll<HTMLElement>("[data-tick]") ?? []).find((node) => node.dataset.tick === id);

  const jump = (id: string) => {
    setHover(null);
    setSearch(null);
    setActiveId(id);
    setTabId(id);
    clicked.current = id;
    stopAligning.current();
    const scroller = scrollRef.current;
    if (!scroller) return;
    // Messages remounted near the target change height after the first scroll, so align for a few frames.
    let frame = 0;
    let request = 0;
    let flashed: HTMLElement | undefined;
    const stop = () => {
      window.cancelAnimationFrame(request);
      for (const type of USER_INPUT) scroller.removeEventListener(type, stop);
    };
    const align = () => {
      const target = findMessage(id);
      if (!target) return stop();
      const delta = target.getBoundingClientRect().top - scroller.getBoundingClientRect().top - JUMP_GAP;
      if (Math.abs(delta) >= 1) scroller.scrollTop += delta;
      if (target !== flashed) flashMessage((flashed = target));
      frame += 1;
      if (frame < ALIGN_FRAMES) request = window.requestAnimationFrame(align);
      else stop();
    };
    stopAligning.current = stop;
    for (const type of USER_INPUT) scroller.addEventListener(type, stop, { passive: true });
    align();
  };

  /** Moves the open preview by `delta` messages. */
  const step = (delta: number) => {
    const target = results[selected + delta];
    if (!target || !delta) return;
    direction.current = delta > 0 ? "up" : "down";
    if (search) return setSearch({ ...search, selected: target.id });
    if (!hover) return;
    setHover({ ...hover, id: target.id, slid: true });
    if (rootRef.current?.contains(document.activeElement)) setTabId(target.id);
  };

  const show = (id: string, slot: number) => {
    if (search || (hover?.id === id && hover.slot === slot)) return;
    direction.current = null;
    setHover({ id, slot, ids: hover && !hover.slid ? hover.ids : lines.map((item) => item?.id ?? null), slid: hover?.slid ?? false });
  };

  const openSearch = (id: string | null) => {
    const from = id ?? active;
    if (!from) return;
    searchHeight.current = null;
    direction.current = null;
    setHover(null);
    setSearch({ query: "", selected: from, opener: from });
  };

  const closeSearch = () => {
    if (!search) return;
    setSearch(null);
    setTabId(search.opener);
    pendingFocus.current = search.opener;
    quietFocus.current = true;
  };

  useEffect(() => {
    const id = pendingFocus.current;
    if (!id) return;
    pendingFocus.current = null;
    tickOf(id)?.focus({ preventScroll: true });
    quietFocus.current = false;
  });

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const measure = () => setArea({ width: root.clientWidth, height: root.clientHeight });
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    measure();
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    let timer = 0;
    const read = () => {
      if (clicked.current) {
        setActiveId(clicked.current);
        clicked.current = null;
        return;
      }
      const edge = scroller.getBoundingClientRect().top;
      const nodes = new Map(Array.from(scroller.querySelectorAll<HTMLElement>('[id^="msg-"]'), (node) => [node.id, node]));
      const tops = itemsRef.current.map((item) => {
        const node = nodes.get(`msg-${item.id}`);
        return node ? node.getBoundingClientRect().top - edge : Infinity;
      });
      const atBottom = scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop <= 8;
      setActiveId(itemsRef.current[activeIndex(tops, atBottom)]?.id ?? null);
      setTabId(null);
    };
    const onScroll = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(read, SCROLL_REST_MS);
    };
    // A jump that moved nothing must not decide the current line after the user scrolls on.
    const forget = () => (clicked.current = null);
    for (const type of USER_INPUT) scroller.addEventListener(type, forget, { passive: true });
    scroller.addEventListener("scroll", onScroll, { passive: true });
    // Opening a chat or loading its messages fires no scroll event, so measure once here too.
    onScroll();
    return () => {
      window.clearTimeout(timer);
      scroller.removeEventListener("scroll", onScroll);
      for (const type of USER_INPUT) scroller.removeEventListener(type, forget);
    };
  }, [scrollRef, hidden, items.length]);

  useEffect(() => () => stopAligning.current(), []);

  // Re-attached every render so the handlers read the current preview.
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !open) return;
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey) return;
      event.preventDefault();
      const state = wheel.current;
      const delta = event.deltaY;
      if (event.timeStamp - state.at > 140 || Math.sign(delta) !== Math.sign(state.sum)) state.sum = 0;
      state.at = event.timeStamp;
      state.sum += delta;
      const moves = Math.abs(delta) >= 100 ? Math.sign(delta) * Math.round(Math.abs(delta) / 100) : Math.trunc(state.sum / 48);
      if (!moves) return;
      state.sum = 0;
      step(moves);
    };
    // Arrows from the composer or the chat move the preview; a slash menu has already called preventDefault.
    const onKey = (event: KeyboardEvent) => {
      const move = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
      const target = event.target as Node;
      if (!move || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (target !== document.body && !root.parentElement?.contains(target)) return;
      event.preventDefault();
      step(move);
    };
    const onPointerDown = (event: PointerEvent) => {
      // The lines count as inside: closing on their pointerdown would swap the message under the click.
      if (search && !root.contains(event.target as Node)) setSearch(null);
    };
    root.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      root.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  });

  useLayoutEffect(() => {
    const panel = previewRef.current;
    const height = rootRef.current?.clientHeight ?? 0;
    const row = panel?.querySelector<HTMLElement>("[data-current]");
    if (!panel || !height) return;
    panel.style.maxHeight = `${height - 8}px`;
    let top: number;
    // The search panel keeps its first position so the input does not move while typing.
    if (search) top = (height - (searchHeight.current ??= panel.offsetHeight)) / 2;
    else {
      const y = (height - lines.length * RAIL_PITCH) / 2 + waveY((hover?.slot ?? 0) + 0.5, lines.length);
      top = y - (row ? row.offsetTop + row.offsetHeight / 2 : 0);
    }
    panel.style.top = `${Math.max(4, Math.min(top, height - panel.offsetHeight - 4))}px`;
  });

  const onTickKey = (event: ReactKeyboardEvent, id: string) => {
    const at = position(items, id);
    if (event.altKey && event.key === "ArrowDown") {
      event.preventDefault();
      return openSearch(id);
    }
    if (event.key === "Escape") return setHover(null);
    const to = { ArrowUp: at - 1, ArrowDown: at + 1, Home: 0, End: items.length - 1 }[event.key];
    if (to === undefined || search) return;
    event.preventDefault();
    if (hover) return step(to - selected);
    const next = items[to];
    if (!next) return;
    setTabId(next.id);
    pendingFocus.current = next.id;
  };

  const onInputKey = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (!search) return;
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      step(event.key === "ArrowDown" ? 1 : -1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (chosen) jump(chosen.id);
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (search.query) setSearch({ ...search, query: "", selected: search.opener });
      else closeSearch();
    }
  };

  let rows: RailMessage[] = [];
  if (chosen) {
    let before = Math.min(selected, 3);
    let after = Math.min(results.length - selected - 1, 3);
    if (search) {
      const count = Math.min(results.length - 1, 12);
      before = Math.min(selected, Math.max(6, count - (results.length - 1 - selected)));
      after = count - before;
    }
    rows = results.slice(selected - before, selected + after + 1);
  }
  const query = search?.query ?? "";

  const row = (item: RailMessage) => {
    const at = results.indexOf(item);
    const option = search ? { role: "option", id: `${uid}-${item.id}`, "aria-selected": item === chosen } : {};
    if (item !== chosen) {
      const distance = Math.abs(at - selected);
      return (
        <UnstyledButton
          key={item.id}
          {...option}
          tabIndex={-1}
          onClick={() => jump(item.id)}
          className={cn(
            "block h-7 w-full shrink-0 truncate rounded-md px-3 text-left text-footnote text-foreground/75 hover:bg-surface-2",
            !search && distance === 2 && "opacity-90",
            !search && distance >= 3 && "opacity-83",
          )}
        >
          <Marked text={messageLabel(item)} query={query} lead={24} />
        </UnstyledButton>
      );
    }
    return (
      <Tooltip key={item.id}>
        <TooltipTrigger asChild>
          <UnstyledButton
            {...option}
            data-current=""
            tabIndex={-1}
            onClick={() => jump(item.id)}
            className="my-0.5 block w-full shrink-0 rounded-md bg-selected px-3 py-3 text-left"
          >
            <span className="line-clamp-2 text-body font-semibold text-foreground">
              <Marked text={messageLabel(item)} query={query} lead={42} />
            </span>
            {item.reply || search ? (
              <span className="mt-1 flex items-end gap-2 text-footnote text-foreground/75">
                <span className="line-clamp-2 min-w-0 flex-1">{item.reply}</span>
                {search ? <small className="text-caption tabular-nums">{`${position(items, item.id) + 1}/${items.length}`}</small> : null}
              </span>
            ) : null}
          </UnstyledButton>
        </TooltipTrigger>
        <TooltipContent side="left">{messageAge(item.createdAt, Date.now())}</TooltipContent>
      </Tooltip>
    );
  };

  return (
    <div
      ref={rootRef}
      data-message-rail=""
      className="pointer-events-none absolute inset-x-0 top-0 z-(--z-raised) bottom-[var(--dock-h,0px)]"
      // Clicks inside the rail never take focus away from the composer.
      onMouseDown={(event) => {
        if (!(event.target instanceof HTMLInputElement)) event.preventDefault();
      }}
      onMouseLeave={() => setHover(null)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setHover(null);
      }}
    >
      {hidden ? null : (
        <div
          role="toolbar"
          aria-label="Your messages"
          aria-orientation="vertical"
          // 8 px keeps the click area off the scrollbar; 20 px wide keeps the lines off the chat text.
          className="pointer-events-auto absolute top-1/2 w-5 -translate-y-1/2"
          style={{ right: "calc(var(--insw, 0px) + 8px)" }}
        >
          {open ? (
            <div className="absolute inset-x-0 bottom-full flex flex-col items-center pb-1">
              {search ? null : (
                <IconButton label="Filter your messages" className="self-end" size={24} showTooltip tooltipSide="left" onClick={() => openSearch(active)}>
                  <Search aria-hidden />
                </IconButton>
              )}
              <span data-before="" className="text-caption tabular-nums text-muted-foreground">{selected < 0 ? 0 : selected}</span>
            </div>
          ) : null}
          {lines.map((item, slot) => {
            if (!item) return <div key={slot} style={{ height: RAIL_PITCH }} />;
            const depth = waveDepth(slot, lines.length);
            const isLit = item.id === lit;
            const at = position(items, item.id);
            return (
              <UnstyledButton
                key={slot}
                data-tick={item.id}
                tabIndex={item.id === tabStop ? 0 : -1}
                aria-label={`Message ${at + 1} of ${items.length}: ${messageLabel(item)}`}
                aria-current={item.id === active ? "true" : undefined}
                onMouseMove={() => show(item.id, slot)}
                onFocus={() => {
                  if (!quietFocus.current) show(item.id, slot);
                }}
                onKeyDown={(event) => onTickKey(event, item.id)}
                onClick={() => jump(item.id)}
                className="flex w-full items-center justify-center"
                style={{ height: open ? waveY(slot + 1, lines.length) - waveY(slot, lines.length) : RAIL_PITCH }}
              >
                <span
                  aria-hidden
                  className={cn(
                    "block h-0.5 rounded-xs bg-foreground transition-[width,opacity] duration-(--duration-fast) ease-(--ease-standard) motion-reduce:transition-none",
                    open ? (isLit ? "w-5 opacity-100" : "w-4") : isLit ? "w-2.5 opacity-55" : "w-2 opacity-18",
                  )}
                  style={open && !isLit ? { opacity: depth * depth * 0.65, transform: `scaleX(${depth})` } : undefined}
                />
              </UnstyledButton>
            );
          })}
          {open ? (
            <div data-after="" className="absolute inset-x-0 top-full pt-1 text-center text-caption tabular-nums text-muted-foreground">
              {Math.max(0, results.length - selected - 1)}
            </div>
          ) : null}
        </div>
      )}
      {!hidden && open ? (
        <div
          ref={previewRef}
          data-rail-preview=""
          role={search ? "dialog" : undefined}
          aria-label={search ? "Your messages" : undefined}
          className={cn(
            "pointer-events-auto absolute left-4 ml-auto flex max-w-120 flex-col overflow-hidden rounded-card border bg-surface shadow-popover animate-in fade-in-0 slide-in-from-right-1 motion-reduce:animate-none",
            search ? "border-border-strong" : "border-border",
          )}
          // Touches the lines, so moving the pointer across does not leave the rail.
          style={{ right: "calc(var(--insw, 0px) + 28px)" }}
        >
          {search ? (
            <div className="flex h-11 shrink-0 items-center gap-1 border-b border-border pr-2 pl-3">
              <input
                autoFocus
                role="combobox"
                aria-expanded="true"
                aria-controls={`${uid}-list`}
                aria-activedescendant={chosen ? `${uid}-${chosen.id}` : undefined}
                aria-label="Filter your messages"
                autoComplete="off"
                placeholder="Filter your messages"
                value={search.query}
                onChange={(event) => setSearch({ ...search, query: event.target.value, selected: search.opener })}
                onKeyDown={onInputKey}
                className="min-w-0 flex-1 bg-transparent text-body text-foreground outline-none placeholder:text-muted-foreground"
              />
              {search.query ? (
                <span role="status" aria-label={`${results.length} of ${items.length}`} className="text-footnote tabular-nums text-muted-foreground">
                  {`${results.length}/${items.length}`}
                </span>
              ) : null}
              <IconButton label="Previous match" size={24} aria-disabled={selected <= 0} onClick={() => step(-1)}>
                <ChevronUp aria-hidden />
              </IconButton>
              <IconButton label="Next match" size={24} aria-disabled={selected >= results.length - 1} onClick={() => step(1)}>
                <ChevronDown aria-hidden />
              </IconButton>
              <IconButton label="Close" size={24} onClick={closeSearch}>
                <X aria-hidden />
              </IconButton>
            </div>
          ) : null}
          {search && !results.length ? <div className="p-6 text-center text-footnote text-muted-foreground">No messages match</div> : null}
          <div className="min-h-0 overflow-y-auto">
            <TooltipProvider>
              <div
                key={chosen?.id}
                id={`${uid}-list`}
                role={search ? "listbox" : undefined}
                aria-label={search ? "Your messages" : undefined}
                className={cn(
                  // `relative` keeps the current row's offsetTop stable while the list is transformed.
                  "relative flex flex-col px-1.5 py-2 motion-reduce:animate-none",
                  direction.current && "animate-in fade-in-0",
                  direction.current === "up" && "slide-in-from-bottom-6",
                  direction.current === "down" && "slide-in-from-top-6",
                )}
              >
                {rows.map(row)}
              </div>
            </TooltipProvider>
          </div>
        </div>
      ) : null}
    </div>
  );
}
