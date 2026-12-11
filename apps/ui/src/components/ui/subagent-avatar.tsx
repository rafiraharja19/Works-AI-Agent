import {
  Bell, Book, Bookmark, Bot, Brain, Bug, Calculator, Calendar, ChartColumn, Clock, Cloud, Code, Compass, Cpu, Database, Eye, FileText, Flag,
  FlaskConical, Folder, GitBranch, Globe, Heart, House, Image, KeyRound, Languages, Lightbulb, ListChecks, Lock, Mail, MapPin, MessageSquare,
  Microscope, Music, Package, Palette, PenLine, Pencil, Receipt, Rocket, Search, Settings, ShieldCheck, ShoppingCart, Sparkles, SquareTerminal,
  Star, User, Video, Wrench, Zap, type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

// Kunci = nama ikon Tabler di `lib/subagent-icons.json` (+ nama Lucide lama yang masih sah di DB); nilai = padanan Lucide.
const ICONS: Record<string, LucideIcon> = {
  robot: Bot, brain: Brain, bulb: Lightbulb, code: Code, "terminal-2": SquareTerminal, bug: Bug, search: Search, world: Globe, "file-text": FileText,
  folder: Folder, database: Database, "chart-bar": ChartColumn, calendar: Calendar, mail: Mail, message: MessageSquare, pencil: Pencil,
  "shield-check": ShieldCheck, lock: Lock, key: KeyRound, bolt: Zap, flask: FlaskConical, microscope: Microscope, book: Book, palette: Palette,
  photo: Image, music: Music, video: Video, "map-pin": MapPin, compass: Compass, rocket: Rocket, tool: Wrench, settings: Settings, cpu: Cpu,
  cloud: Cloud, package: Package, "git-branch": GitBranch, checklist: ListChecks, clock: Clock, bell: Bell, star: Star, heart: Heart, flag: Flag,
  bookmark: Bookmark, user: User, home: House, writing: PenLine, language: Languages, calculator: Calculator, receipt: Receipt,
  "shopping-cart": ShoppingCart,
  bot: Bot, "pen-line": PenLine, eye: Eye, "list-checks": ListChecks, globe: Globe, sparkles: Sparkles,
};

// Mockup `.av.res/.cod/.rev/.wri`; violet memakai token `--status-pro-*` (keputusan pemilik, PR 366).
const TINTS: Record<string, string> = {
  blue: "bg-accent-soft text-accent",
  green: "bg-status-success-bg text-status-success-text",
  amber: "bg-status-warning-bg text-status-warning-text",
  violet: "bg-status-pro-bg text-status-pro-text",
  neutral: "bg-surface text-muted-foreground",
};

// Mockup `@keyframes pl`: opasitas 1 → .35 di tengah siklus 1,4 dtk.
const KEYFRAMES = "@keyframes subagent-avatar-run{50%{opacity:.35}}";

export interface SubagentAvatarProps {
  /** Nama subagen: jadi label aksesibel. */
  name: string;
  /** Nama ikon dari L1.1; kosong/tak dikenal = `bot`. */
  icon?: string | null;
  /** `blue`/`green`/`amber`/`violet`/`neutral`; kosong/tak dikenal = `neutral`. */
  tint?: string | null;
  /** Sedang bekerja: berdenyut (mati saat reduced motion). */
  running?: boolean;
  className?: string;
}

/** Avatar subagen 22 px (mockup `.av`). Radius = `rounded-md` (8): token terdekat dari 6 px mockup; tak ada token 6 dan lint melarang `rounded-[`. */
export function SubagentAvatar({ name, icon, tint, running = false, className }: SubagentAvatarProps) {
  const Icon = (icon ? ICONS[icon] : undefined) ?? Bot;
  const tone = (tint ? TINTS[tint] : undefined) ?? TINTS.neutral;
  return (
    <span
      role="img"
      aria-label={name}
      data-running={running ? "" : undefined}
      className={cn(
        "flex size-[22px] shrink-0 items-center justify-center rounded-md",
        tone,
        running && "motion-safe:animate-[subagent-avatar-run_1.4s_ease-in-out_infinite]",
        className,
      )}
    >
      {running && <style>{KEYFRAMES}</style>}
      <Icon aria-hidden="true" className="size-[13px]" />
    </span>
  );
}
