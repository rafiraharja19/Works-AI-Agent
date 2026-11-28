import { useId } from "react";
import { cn } from "@/lib/utils";

/** Nama tampilan grup provider untuk judul kelompok di menu model (25d.3, mockup D4). */
const PROVIDER_LABELS: Record<string, string> = {
  gemini: "Google Gemini",
  openai: "OpenAI",
  anthropic: "Anthropic",
  ollama: "Ollama (local)",
  lmstudio: "LM Studio (local)",
  llamacpp: "llama.cpp (local)",
  jan: "Jan (local)",
  vllm: "vLLM (local)",
  openrouter: "OpenRouter",
  groq: "Groq",
  deepseek: "DeepSeek",
  mistral: "Mistral",
  xai: "xAI",
  cerebras: "Cerebras",
  together: "Together AI",
  fireworks: "Fireworks AI",
};

/** Palet cadangan gelap jenuh (kontras >= 4.5:1 dengan teks putih) untuk provider tanpa SVG khusus. */
const FALLBACK_COLORS = [
  "#3b5bdb",
  "#0c8599",
  "#2b8a3e",
  "#c2255c",
  "#5f3dc4",
  "#b45309",
  "#495057",
];

function normalizeProviderId(providerId: string): string {
  return providerId.trim().toLowerCase();
}

export function providerGroupLabel(providerId: string): string {
  const key = normalizeProviderId(providerId);
  if (PROVIDER_LABELS[key]) return PROVIDER_LABELS[key];
  const cleaned = providerId.trim();
  return cleaned || "Other";
}

function fallbackColor(providerId: string): string {
  let hash = 0;
  for (let i = 0; i < providerId.length; i += 1) {
    hash = (hash * 31 + providerId.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_COLORS[hash % FALLBACK_COLORS.length]!;
}

function fallbackInitial(providerId: string): string {
  const match = providerId.trim().match(/[a-zA-Z0-9]/);
  return match ? match[0]!.toUpperCase() : "?";
}

/**
 * Daftar `provider_id` yang memiliki SVG lokal bawaan (tanpa mengunduh dari jaringan).
 * Provider di luar daftar ini dirender sebagai huruf awal di kotak berwarna.
 */
export const KNOWN_PROVIDER_LOGOS = [
  "gemini",
  "openai",
  "anthropic",
  "ollama",
  "openrouter",
  "groq",
  "deepseek",
  "mistral",
  "xai",
  "lmstudio",
  "cerebras",
  "together",
  "fireworks",
  "llamacpp",
  "jan",
  "vllm",
] as const;

type KnownProvider = (typeof KNOWN_PROVIDER_LOGOS)[number];

const KNOWN_SET = new Set<string>(KNOWN_PROVIDER_LOGOS);

export function hasProviderSvg(providerId: string): boolean {
  return KNOWN_SET.has(normalizeProviderId(providerId));
}

function KnownSvg({ provider, gradientId }: { provider: KnownProvider; gradientId: string }) {
  switch (provider) {
    case "gemini":
      return (
        <svg viewBox="0 0 16 16" className="icon-md" aria-hidden="true" focusable="false">
          <defs>
            <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#4285f4" />
              <stop offset="52%" stopColor="#9b72cb" />
              <stop offset="100%" stopColor="#d96570" />
            </linearGradient>
          </defs>
          <rect width="16" height="16" rx="4" fill={`url(#${gradientId})`} />
          <path d="M8 2.6C8.55 5.45 10.55 7.45 13.4 8C10.55 8.55 8.55 10.55 8 13.4C7.45 10.55 5.45 8.55 2.6 8C5.45 7.45 7.45 5.45 8 2.6Z" fill="#ffffff" />
        </svg>
      );
    case "openai":
      return (
        <svg viewBox="0 0 16 16" className="icon-md" aria-hidden="true" focusable="false">
          <rect width="16" height="16" rx="4" fill="#0d0d0d" />
          <rect x="0.35" y="0.35" width="15.3" height="15.3" rx="3.65" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="0.7" />
          <circle cx="8" cy="8" r="4.1" fill="none" stroke="#ffffff" strokeWidth="1.35" />
          <circle cx="8" cy="8" r="1.5" fill="none" stroke="#ffffff" strokeWidth="1.1" />
          <path d="M8 3.9V6.5M11.55 5.95L9.3 7.25M11.55 10.05L9.3 8.75M8 12.1V9.5M4.45 10.05L6.7 8.75M4.45 5.95L6.7 7.25" stroke="#ffffff" strokeWidth="1.05" strokeLinecap="round" />
        </svg>
      );
    case "anthropic":
      return (
        <svg viewBox="0 0 16 16" className="icon-md" aria-hidden="true" focusable="false">
          <rect width="16" height="16" rx="4" fill="#d97757" />
          <path d="M6.4 4.1H7.95L11.25 11.9H9.65L8.95 10.1H5.55L4.85 11.9H3.3L6.4 4.1ZM7.25 6.05L6.05 8.9H8.45L7.25 6.05Z" fill="#ffffff" />
          <path d="M9.6 4.1H11.05L13.15 11.9H11.7L9.6 4.1Z" fill="#ffffff" fillOpacity="0.88" />
        </svg>
      );
    case "ollama":
      return (
        <svg viewBox="0 0 16 16" className="icon-md" aria-hidden="true" focusable="false">
          <rect width="16" height="16" rx="4" fill="#ffffff" />
          <rect x="0.35" y="0.35" width="15.3" height="15.3" rx="3.65" fill="none" stroke="rgba(17,17,17,0.2)" strokeWidth="0.7" />
          <path d="M5.4 3.4C5.4 2.9 6.2 2.9 6.4 3.6L6.9 5.3C7.25 5.18 7.62 5.12 8 5.12C8.38 5.12 8.75 5.18 9.1 5.3L9.6 3.6C9.8 2.9 10.6 2.9 10.6 3.4L10.75 6.1C11.6 6.85 12.1 7.95 12.1 9.2C12.1 11.35 10.3 12.7 8 12.7C5.7 12.7 3.9 11.35 3.9 9.2C3.9 7.95 4.4 6.85 5.25 6.1L5.4 3.4Z" fill="#111111" />
          <circle cx="6.55" cy="8.85" r="0.85" fill="#ffffff" />
          <circle cx="9.45" cy="8.85" r="0.85" fill="#ffffff" />
          <path d="M7.15 10.45C7.45 10.8 8.55 10.8 8.85 10.45" stroke="#ffffff" strokeWidth="0.9" strokeLinecap="round" fill="none" />
        </svg>
      );
    case "openrouter":
      return (
        <svg viewBox="0 0 16 16" className="icon-md" aria-hidden="true" focusable="false">
          <rect width="16" height="16" rx="4" fill="#6467f2" />
          <path d="M3.5 8H6.8L9.6 5.2H12.3M10.8 3.8L12.5 5.2L10.8 6.6M6.8 8L9.6 10.8H12.3M10.8 9.4L12.5 10.8L10.8 12.2" fill="none" stroke="#ffffff" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "groq":
      return (
        <svg viewBox="0 0 16 16" className="icon-md" aria-hidden="true" focusable="false">
          <rect width="16" height="16" rx="4" fill="#f55036" />
          <path d="M11.35 6.2A3.75 3.75 0 1 0 11.75 8.2H8.4" fill="none" stroke="#ffffff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M11.75 8.2V11.2" stroke="#ffffff" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case "deepseek":
      return (
        <svg viewBox="0 0 16 16" className="icon-md" aria-hidden="true" focusable="false">
          <rect width="16" height="16" rx="4" fill="#4d6bfe" />
          <path d="M3.4 9.5C4.5 6.1 7.6 4.7 10.6 5.6C11.9 6 12.8 7.1 12.8 8.5C12.8 10.3 11.1 11.5 8.8 11.5H5.2C4.2 11.5 3.2 10.6 3.4 9.5Z" fill="#ffffff" />
          <circle cx="9.6" cy="7.8" r="0.8" fill="#4d6bfe" />
        </svg>
      );
    case "mistral":
      return (
        <svg viewBox="0 0 16 16" className="icon-md" aria-hidden="true" focusable="false">
          <rect width="16" height="16" rx="4" fill="#fa520f" />
          <path d="M3.5 4.2H5.6V6.2H3.5ZM10.4 4.2H12.5V6.2H10.4ZM3.5 6.2H7.4V8.2H3.5ZM8.6 6.2H12.5V8.2H8.6ZM3.5 8.2H5.6V11.8H3.5ZM7 8.2H9V10.2H7ZM10.4 8.2H12.5V11.8H10.4Z" fill="#ffffff" />
        </svg>
      );
    case "xai":
      return (
        <svg viewBox="0 0 16 16" className="icon-md" aria-hidden="true" focusable="false">
          <rect width="16" height="16" rx="4" fill="#111111" />
          <rect x="0.35" y="0.35" width="15.3" height="15.3" rx="3.65" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="0.7" />
          <path d="M4.3 4.1H6.2L11.7 11.9H9.8L4.3 4.1ZM10.1 4.1H11.8L6 11.9H4.3L10.1 4.1Z" fill="#ffffff" />
        </svg>
      );
    case "lmstudio":
      return (
        <svg viewBox="0 0 16 16" className="icon-md" aria-hidden="true" focusable="false">
          <rect width="16" height="16" rx="4" fill="#4338ca" />
          <path d="M8 3.2L12.2 5.6V10.4L8 12.8L3.8 10.4V5.6L8 3.2Z" fill="none" stroke="#ffffff" strokeWidth="1.35" strokeLinejoin="round" />
          <path d="M8 8V12.8M8 8L12.2 5.6M8 8L3.8 5.6" stroke="#ffffff" strokeWidth="1.15" strokeLinecap="round" />
        </svg>
      );
    case "cerebras":
      return (
        <svg viewBox="0 0 16 16" className="icon-md" aria-hidden="true" focusable="false">
          <rect width="16" height="16" rx="4" fill="#f15a29" />
          <path d="M11.2 5.4A3.8 3.8 0 1 0 11.2 10.6" fill="none" stroke="#ffffff" strokeWidth="1.7" strokeLinecap="round" />
          <circle cx="9.6" cy="8" r="1.2" fill="#ffffff" />
        </svg>
      );
    case "together":
      return (
        <svg viewBox="0 0 16 16" className="icon-md" aria-hidden="true" focusable="false">
          <rect width="16" height="16" rx="4" fill="#0f6fff" />
          <circle cx="5.4" cy="5.8" r="1.5" fill="#ffffff" />
          <circle cx="10.6" cy="5.8" r="1.5" fill="#ffffff" />
          <circle cx="8" cy="10.6" r="1.5" fill="#ffffff" />
          <path d="M5.4 5.8H10.6L8 10.6Z" fill="none" stroke="#ffffff" strokeWidth="1.1" strokeLinejoin="round" />
        </svg>
      );
    case "fireworks":
      return (
        <svg viewBox="0 0 16 16" className="icon-md" aria-hidden="true" focusable="false">
          <rect width="16" height="16" rx="4" fill="#6d28d9" />
          <path d="M8 3.2V12.8M3.85 5.6L12.15 10.4M12.15 5.6L3.85 10.4" stroke="#ffffff" strokeWidth="1.45" strokeLinecap="round" />
        </svg>
      );
    case "llamacpp":
      return (
        <svg viewBox="0 0 16 16" className="icon-md" aria-hidden="true" focusable="false">
          <rect width="16" height="16" rx="4" fill="#374151" />
          <path d="M4.2 5.5L6.8 8L4.2 10.5M8.2 10.5H11.8" fill="none" stroke="#ffffff" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "jan":
      return (
        <svg viewBox="0 0 16 16" className="icon-md" aria-hidden="true" focusable="false">
          <rect width="16" height="16" rx="4" fill="#2563eb" />
          <path d="M9.8 4.2V9.4A2.2 2.2 0 0 1 5.6 10.3" fill="none" stroke="#ffffff" strokeWidth="1.7" strokeLinecap="round" />
        </svg>
      );
    case "vllm":
      return (
        <svg viewBox="0 0 16 16" className="icon-md" aria-hidden="true" focusable="false">
          <rect width="16" height="16" rx="4" fill="#1d4ed8" />
          <path d="M4.2 4.6L8 11.6L11.8 4.6" fill="none" stroke="#ffffff" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
  }
}

/**
 * Logo lokal 16×16 px per `provider_id` (25d.3, mockup D4).
 * Provider yang dikenal dirender dengan SVG lokal tanpa permintaan jaringan; provider lain
 * jatuh ke huruf awal di kotak berwarna deterministik.
 */
export function ProviderLogo({ providerId, className }: { providerId: string; className?: string }) {
  const gradientId = useId();
  const normalized = normalizeProviderId(providerId);
  if (KNOWN_SET.has(normalized)) {
    return (
      <span
        data-provider-logo={normalized}
        data-provider-logo-kind="svg"
        aria-hidden="true"
        className={cn("inline-grid icon-md shrink-0 place-items-center overflow-hidden rounded-sm", className)}
      >
        <KnownSvg provider={normalized as KnownProvider} gradientId={gradientId} />
      </span>
    );
  }
  const initial = fallbackInitial(providerId);
  return (
    <span
      data-provider-logo={normalized || "unknown"}
      data-provider-logo-kind="fallback"
      aria-hidden="true"
      className={cn("inline-grid icon-md shrink-0 select-none place-items-center rounded-sm text-micro font-semibold leading-none", className)}
      style={{ backgroundColor: fallbackColor(normalized || "unknown"), color: "#ffffff" }}
    >
      {initial}
    </span>
  );
}
