import { useId } from "react";
import { cn } from "@/lib/utils";

/** Path huruf W: sama persis dengan `apps/desktop/assets/icon.svg` (dijaga `logo-loader.test.tsx`). */
export const LOGO_W_PATH = "M250 290 L380 730 L512 440 L644 730 L774 290";

// Mockup 14b `#splash`: putar 360° + lompat 14 px, siklus 1,2 dtk; reduced motion = denyut opasitas saja.
const KEYFRAMES = `
@keyframes logo-loader-spin{0%{transform:translateY(0) rotateY(0)}50%{transform:translateY(-14px) rotateY(180deg)}100%{transform:translateY(0) rotateY(360deg)}}
@keyframes logo-loader-shadow{0%,100%{transform:scale(1);opacity:.25}50%{transform:scale(.6);opacity:.12}}
@keyframes logo-loader-pulse{0%,100%{opacity:1}50%{opacity:.45}}`;

/** Loader logo untuk muat halaman penuh (works-design.md Lampiran A A6). Bagian kecil tetap memakai `Spinner`. */
export function LogoLoader({ label = "Loading page…", className }: { label?: string; className?: string }) {
  const gradient = useId();
  return (
    <div role="status" className={cn("flex flex-col items-center justify-center gap-3", className)}>
      <style>{KEYFRAMES}</style>
      <div className="relative size-16 [perspective:240px]">
        <svg
          viewBox="0 0 1024 1024"
          aria-hidden="true"
          className="size-full motion-safe:animate-[logo-loader-spin_1.2s_var(--ease-standard)_infinite] motion-reduce:animate-[logo-loader-pulse_1.2s_ease-in-out_infinite]"
        >
          <defs>
            <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="var(--accent)" />
              <stop offset="1" stopColor="var(--primary)" />
            </linearGradient>
          </defs>
          <rect width="1024" height="1024" rx="230" fill={`url(#${gradient})`} />
          <path d={LOGO_W_PATH} fill="none" stroke="white" strokeWidth="112" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span
          aria-hidden="true"
          className="absolute -bottom-3 left-1/2 h-2 w-10 -translate-x-1/2 rounded-full bg-foreground motion-safe:animate-[logo-loader-shadow_1.2s_var(--ease-standard)_infinite] motion-reduce:hidden"
        />
      </div>
      <span className="sr-only">{label}</span>
    </div>
  );
}
