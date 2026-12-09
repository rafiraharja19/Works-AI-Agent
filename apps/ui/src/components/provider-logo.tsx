import { Bot } from "lucide-react";
import { cn } from "@/lib/utils";
import anthropicSvg from "@/assets/logos/anthropic.svg?raw";
import geminiPng from "@/assets/logos/gemini.png";
import mistralPng from "@/assets/logos/mistral.png";
import ollamaSvg from "@/assets/logos/ollama.svg?raw";
import openaiSvg from "@/assets/logos/openai.svg?raw";
import openrouterSvg from "@/assets/logos/openrouter.svg?raw";
import xaiSvg from "@/assets/logos/xai.svg?raw";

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

function normalizeProviderId(providerId: string): string {
  return providerId.trim().toLowerCase();
}

export function providerGroupLabel(providerId: string): string {
  const key = normalizeProviderId(providerId);
  if (PROVIDER_LABELS[key]) return PROVIDER_LABELS[key];
  const cleaned = providerId.trim();
  return cleaned || "Other";
}

function fallbackInitial(providerId: string): string {
  const match = providerId.trim().match(/[a-zA-Z0-9]/);
  return match ? match[0]!.toUpperCase() : "?";
}

/**
 * Daftar `provider_id` yang dikenal (tanpa mengunduh dari jaringan). Hanya id di `OFFICIAL_LOGOS` memakai logo resmi; id lain memakai ikon generik netral.
 * Provider di luar daftar ini dirender sebagai huruf awal di kotak netral.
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

const KNOWN_SET = new Set<string>(KNOWN_PROVIDER_LOGOS);

export function hasProviderSvg(providerId: string): boolean {
  return KNOWN_SET.has(normalizeProviderId(providerId));
}

/**
 * Logo lokal per provider (sumber/lisensi: `assets/logos/PROVENANCE.md`, 30.5). `svg` disisipkan inline; `src` berupa PNG.
 * `colored`: warna merek ada di dalam berkas (aset, bukan gaya komponen); selain itu berkas wajib `currentColor` agar
 * mengikuti tema terang/gelap.
 */
export type OfficialLogo = { colored: boolean; svg: string; src?: undefined } | { colored: true; src: string; svg?: undefined };
export const OFFICIAL_LOGOS: Partial<Record<(typeof KNOWN_PROVIDER_LOGOS)[number], OfficialLogo>> = {
  anthropic: { colored: true, svg: anthropicSvg },
  gemini: { colored: true, src: geminiPng },
  mistral: { colored: true, src: mistralPng },
  openai: { colored: false, svg: openaiSvg },
  xai: { colored: false, svg: xaiSvg },
  ollama: { colored: false, svg: ollamaSvg },
  openrouter: { colored: false, svg: openrouterSvg },
};

/**
 * Logo 16×16 px per `provider_id` (25d.3, 30.5). Urutan: logo resmi lokal, ikon generik untuk provider dikenal tanpa
 * logo resmi, huruf awal di kotak netral untuk provider lain. Tanpa permintaan jaringan dan tanpa hex.
 */
export function ProviderLogo({ providerId, className }: { providerId: string; className?: string }) {
  const normalized = normalizeProviderId(providerId);
  const base = "inline-grid icon-md shrink-0 place-items-center";
  const official = KNOWN_SET.has(normalized) ? OFFICIAL_LOGOS[normalized as keyof typeof OFFICIAL_LOGOS] : undefined;
  if (official?.src) {
    return (
      <span data-provider-logo={normalized} data-provider-logo-kind="img" aria-hidden="true" className={cn(base, className)}>
        <img src={official.src} alt="" draggable={false} className="size-full object-contain" />
      </span>
    );
  }
  if (official) {
    return (
      <span
        data-provider-logo={normalized}
        data-provider-logo-kind="svg"
        aria-hidden="true"
        className={cn(base, "text-foreground [&>svg]:size-full", className)}
        dangerouslySetInnerHTML={{ __html: (official.svg ?? "").replace(/>\s+</g, "><").trim() }}
      />
    );
  }
  if (KNOWN_SET.has(normalized)) {
    return (
      <span data-provider-logo={normalized} data-provider-logo-kind="generic" aria-hidden="true" className={cn(base, "text-muted-foreground", className)}>
        <Bot className="icon-md" />
      </span>
    );
  }
  return (
    <span
      data-provider-logo={normalized || "unknown"}
      data-provider-logo-kind="fallback"
      aria-hidden="true"
      className={cn(base, "select-none rounded-sm bg-surface text-micro font-semibold leading-none text-muted-foreground", className)}
    >
      {fallbackInitial(providerId)}
    </span>
  );
}
