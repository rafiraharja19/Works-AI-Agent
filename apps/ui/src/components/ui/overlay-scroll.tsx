import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

type Thumb = { top: number; height: number };

/**
 * Scroll container whose native scrollbar is hidden. A thin line is drawn over
 * the content instead, so the scroll indicator never takes layout width.
 */
export function OverlayScroll({
  children,
  className = "",
  deps,
  thumbClassName = "bg-accent/60",
}: {
  children: ReactNode;
  className?: string;
  /** Changes when the content size may have changed (e.g. list length). */
  deps?: unknown;
  thumbClassName?: string;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [thumb, setThumb] = useState<Thumb | null>(null);
  const [active, setActive] = useState(false);

  const measure = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const { scrollTop, scrollHeight, clientHeight } = el;
    if (scrollHeight <= clientHeight + 1) {
      setThumb(null);
      return;
    }
    const height = Math.max(24, (clientHeight * clientHeight) / scrollHeight);
    const top = (scrollTop / (scrollHeight - clientHeight)) * (clientHeight - height);
    setThumb({ top, height });
  }, []);

  useEffect(() => {
    measure();
  }, [measure, deps]);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [measure]);

  useEffect(
    () => () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
    },
    [],
  );

  const handleScroll = () => {
    measure();
    setActive(true);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setActive(false), 900);
  };

  return (
    <div className="group/overlay relative flex min-h-0 flex-1 flex-col">
      <div
        ref={scrollerRef}
        onScroll={handleScroll}
        className={`min-h-0 flex-1 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${className}`}
      >
        {children}
      </div>
      {thumb && (
        <div
          aria-hidden="true"
          style={{ top: thumb.top, height: thumb.height }}
          className={`pointer-events-none absolute right-0.5 w-0.5 rounded-full ${thumbClassName} transition-opacity duration-(--duration-fast) ease-(--ease-standard) group-hover/overlay:opacity-100 ${
            active ? "opacity-100" : "opacity-0"
          }`}
        />
      )}
    </div>
  );
}
