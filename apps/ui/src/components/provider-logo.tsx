import type { ReactNode } from "react";
import { Bot } from "lucide-react";
import { cn } from "@/lib/utils";
import anthropicSvg from "@/assets/logos/anthropic.svg?raw";
import geminiPng from "@/assets/logos/gemini.png";
import mistralPng from "@/assets/logos/mistral.png";
import ollamaSvg from "@/assets/logos/ollama.svg?raw";
import openaiSvg from "@/assets/logos/openai.svg?raw";
import openrouterSvg from "@/assets/logos/openrouter.svg?raw";
import xaiSvg from "@/assets/logos/xai.svg?raw";
import braveSvg from "@/assets/logos/brave.svg?raw";
import chromeSvg from "@/assets/logos/chrome.svg?raw";
import edgeSvg from "@/assets/logos/edge.svg?raw";
import firefoxSvg from "@/assets/logos/firefox.svg?raw";
import githubSvg from "@/assets/logos/github.svg?raw";
import gitlabSvg from "@/assets/logos/gitlab.svg?raw";
import gmailSvg from "@/assets/logos/gmail.svg?raw";
import googleSvg from "@/assets/logos/google.svg?raw";
import linearSvg from "@/assets/logos/linear.svg?raw";
import dockerSvg from "@/assets/logos/docker.svg?raw";
import gitSvg from "@/assets/logos/git.svg?raw";
import powershellSvg from "@/assets/logos/powershell.svg?raw";
import tailscaleSvg from "@/assets/logos/tailscale.svg?raw";
import wslSvg from "@/assets/logos/wsl.svg?raw";
import lmstudioSvg from "@/assets/logos/lmstudio.svg?raw";
import ponytailSvg from "@/assets/logos/ponytail.svg?raw";
import cavemanSvg from "@/assets/logos/caveman.svg?raw";
import notionSvg from "@/assets/logos/notion.svg?raw";
import playwrightSvg from "@/assets/logos/playwright.svg?raw";
import slackSvg from "@/assets/logos/slack.svg?raw";
import supabaseSvg from "@/assets/logos/supabase.svg?raw";
import tavilySvg from "@/assets/logos/tavily.svg?raw";
import telegramSvg from "@/assets/logos/telegram.svg?raw";
import whatsappSvg from "@/assets/logos/whatsapp.svg?raw";
import hermesPng from "@/assets/logos/hermes.png";
import antigravityPng from "@/assets/logos/antigravity.png";
import openclawPng from "@/assets/logos/openclaw.png";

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
  lmstudio: { colored: false, svg: lmstudioSvg },
  openrouter: { colored: false, svg: openrouterSvg },
};

/**
 * Logo 16×16 px per `provider_id` (25d.3, 30.5). Urutan: logo resmi lokal, ikon generik untuk provider dikenal tanpa
 * logo resmi, huruf awal di kotak netral untuk provider lain. Tanpa permintaan jaringan dan tanpa hex.
 */
function OfficialMark({ id, official, className, size = "md" }: { id: string; official: OfficialLogo; className?: string; size?: "sm" | "md" }) {
  const base = cn("inline-grid shrink-0 place-items-center", size === "sm" ? "icon-sm" : "icon-md");
  if (official.src) {
    return (
      <span data-provider-logo={id} data-provider-logo-kind="img" aria-hidden="true" className={cn(base, className)}>
        <img src={official.src} alt="" draggable={false} className="size-full object-contain" />
      </span>
    );
  }
  return (
    <span
      data-provider-logo={id}
      data-provider-logo-kind="svg"
      aria-hidden="true"
      className={cn(base, "text-foreground [&>svg]:size-full", className)}
      dangerouslySetInnerHTML={{ __html: (official.svg ?? "").replace(/>\s+</g, "><").trim() }}
    />
  );
}

/** Logo produk/layanan pihak ketiga (MCP, plugin, konektor, kartu Connect, token layanan; Fase 30.5b). Kunci = id merek huruf kecil. */
export const BRAND_LOGOS: Record<string, OfficialLogo> = {
  github: { colored: false, svg: githubSvg },
  gitlab: { colored: true, svg: gitlabSvg },
  notion: { colored: true, svg: notionSvg },
  slack: { colored: true, svg: slackSvg },
  linear: { colored: false, svg: linearSvg },
  supabase: { colored: true, svg: supabaseSvg },
  telegram: { colored: false, svg: telegramSvg },
  whatsapp: { colored: false, svg: whatsappSvg },
  google: { colored: true, svg: googleSvg },
  gmail: { colored: true, svg: gmailSvg },
  tavily: { colored: true, svg: tavilySvg },
  brave: { colored: true, svg: braveSvg },
  playwright: { colored: true, svg: playwrightSvg },
  chrome: { colored: true, svg: chromeSvg },
  edge: { colored: true, svg: edgeSvg },
  firefox: { colored: true, svg: firefoxSvg },
  hermes: { colored: true, src: hermesPng },
  openclaw: { colored: true, src: openclawPng },
  claude: { colored: true, svg: anthropicSvg },
  codex: { colored: false, svg: openaiSvg },
  gemini: { colored: true, src: geminiPng },
  antigravity: { colored: true, src: antigravityPng },
  powershell: { colored: true, svg: powershellSvg },
  git: { colored: true, svg: gitSvg },
  wsl: { colored: true, svg: wslSvg },
  ollama: { colored: false, svg: ollamaSvg },
  lmstudio: { colored: false, svg: lmstudioSvg },
  ponytail: { colored: false, svg: ponytailSvg },
  caveman: { colored: true, svg: cavemanSvg },
  docker: { colored: false, svg: dockerSvg },
  tailscale: { colored: false, svg: tailscaleSvg },
};

/** Alias id/nama -> kunci `BRAND_LOGOS` (cocok persis, huruf kecil). */
const BRAND_ALIASES: Record<string, string> = {
  "claude-code": "claude",
  claude_code_oauth_token: "claude",
  "gemini-cli": "gemini",
  pwsh: "powershell",
  "git-bash": "git",
  ubuntu: "wsl",
  tavily_api_key: "tavily",
  brave_api_key: "brave",
  "brave-search": "brave",
  "google-drive": "google",
  "microsoft-edge": "edge",
  "google-chrome": "chrome",
  "mozilla-firefox": "firefox",
};

function brandKey(name: string): string {
  const key = normalizeProviderId(name);
  return Object.hasOwn(BRAND_ALIASES, key) ? BRAND_ALIASES[key]! : key;
}

export function hasBrandLogo(name: string): boolean {
  return Object.hasOwn(BRAND_LOGOS, brandKey(name));
}

/** Logo produk bila `name` dikenal; selain itu `fallback` (mis. ikon generik yang sudah ada). Dekoratif (`aria-hidden`). */
export function BrandLogo({ name, className, size, fallback = null }: { name: string; className?: string; size?: "sm" | "md"; fallback?: ReactNode }) {
  const id = brandKey(name);
  const official = Object.hasOwn(BRAND_LOGOS, id) ? BRAND_LOGOS[id] : undefined;
  if (!official) return <>{fallback}</>;
  return <OfficialMark id={id} official={official} className={className} size={size} />;
}

export function ProviderLogo({
  providerId,
  className,
  fallbackVariant = "bot",
}: {
  providerId: string;
  className?: string;
  fallbackVariant?: "bot" | "initial";
}) {
  const normalized = normalizeProviderId(providerId);
  const base = "inline-grid icon-md shrink-0 place-items-center";
  const official = KNOWN_SET.has(normalized) ? OFFICIAL_LOGOS[normalized as keyof typeof OFFICIAL_LOGOS] : undefined;
  if (official) return <OfficialMark id={normalized} official={official} className={className} />;
  if (KNOWN_SET.has(normalized) && fallbackVariant === "bot") {
    return (
      <span data-provider-logo={normalized} data-provider-logo-kind="generic" aria-hidden="true" className={cn(base, "text-muted-foreground", className)}>
        <Bot className="icon-md" />
      </span>
    );
  }
  return (
    <span
      data-provider-logo={normalized || "unknown"}
      data-provider-logo-kind={KNOWN_SET.has(normalized) ? "initial" : "fallback"}
      aria-hidden="true"
      className={cn(base, "select-none rounded-sm bg-surface text-micro font-semibold leading-none text-muted-foreground", className)}
    >
      {fallbackInitial(providerId)}
    </span>
  );
}
