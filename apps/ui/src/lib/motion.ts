/** Konstanta motion (4.7). Satu-satunya tempat angka durasi/easing framer boleh berada; CSS memakai var di styles.css. */
export const DURATION_FAST = 150;
export const DURATION_BASE = 250;
export const STAGGER = 30;
/** Pudar judul percakapan yang menunggu input (L7.4); sama dengan `--title-fade-duration` di styles.css. */
export const TITLE_FADE_DURATION = 1200;

/** Versi detik untuk framer-motion. */
export const DURATION_FAST_S = DURATION_FAST / 1000;
export const DURATION_BASE_S = DURATION_BASE / 1000;
export const STAGGER_S = STAGGER / 1000;

/** Sama dengan `--ease-standard` di styles.css: cubic-bezier(.2,0,0,1). */
export const EASE_STANDARD: [number, number, number, number] = [0.2, 0, 0, 1];

/** Spring tanpa overshoot. */
export const SPRING_NO_BOUNCE = { type: "spring", bounce: 0, duration: DURATION_BASE_S } as const;

export const TWEEN_FAST = { duration: DURATION_FAST_S, ease: EASE_STANDARD } as const;
export const TWEEN_BASE = { duration: DURATION_BASE_S, ease: EASE_STANDARD } as const;
export const NO_MOTION = { duration: 0 } as const;
