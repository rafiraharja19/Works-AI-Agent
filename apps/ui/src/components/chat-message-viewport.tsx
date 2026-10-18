import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

/** Isi tetap di DOM: Ctrl+F/anchor tidak bergantung pada virtualisasi. */
export function ChatMessageViewport({
  children,
  active = false,
}: {
  children: ReactNode;
  active?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number>();
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      const measured = entry.borderBoxSize?.[0]?.blockSize ?? entry.contentRect.height;
      // Elemen yang dilewati layout dapat melaporkan nol/ukuran placeholder.
      if (measured > 0)
        setHeight((previous) =>
          Math.abs((previous ?? 0) - measured) > 1 ? Math.ceil(measured) : previous,
        );
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return (
    <div
      ref={ref}
      data-chat-viewport=""
      style={
        active
          ? undefined
          : ({
              contentVisibility: "auto",
              containIntrinsicSize: `auto ${height ?? 800}px`,
            } as CSSProperties)
      }
    >
      {children}
    </div>
  );
}
