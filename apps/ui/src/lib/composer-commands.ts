import { CalendarClock, ChartColumn, FilePlus, Hand, Layers, Lightbulb, ListOrdered, MessageSquare, MessagesSquare, Minimize2, Cpu, Paperclip, Plug, Target, Zap, type LucideIcon, Package } from "lucide-react";

/** Satu daftar perintah composer (38.1, rencana-composer-slash-chip §3). `skills` menyusul di 38.1b; kelompok baru cukup menambah nama. */
export type CommandGroup = "openers" | "commands" | "mode" | "works" | "plugins" | "skills";
/** Kategori gabungan §3; tanpa `combine` entri bukan chip (kalimat pembuka, item Works). */
export type CombineKind = "mode" | "model" | "task" | "skill";

export type ComposerCommand = {
  /** Kunci penangan di composer. */
  id: string;
  name: string;
  description: string;
  icon: LucideIcon;
  group: CommandGroup;
  combine?: CombineKind;
  requiresArg?: true;
  /** Teks yang ditulis ke kolom; tanpa ini entri menjalankan fiturnya langsung. */
  insertText?: string;
};

const opener = (id: string, name: string, insertText: string): ComposerCommand => ({ id, name, description: "", icon: MessageSquare, group: "openers", insertText });
const slash = (id: string, description: string, icon: LucideIcon, combine: CombineKind, extra: Partial<ComposerCommand> = {}): ComposerCommand => ({
  id,
  name: `/${id}`,
  description,
  icon,
  group: combine === "mode" || combine === "model" ? "mode" : "commands",
  combine,
  insertText: `/${id} `,
  ...extra,
});
/** Item KB-6: baru tampil setelah composer memberi penangannya (38.2). */
const works = (id: string, name: string, description: string, icon: LucideIcon): ComposerCommand => ({ id, name, description, icon, group: "works" });

/** Urutan = urutan menu. */
export const COMPOSER_COMMANDS: ComposerCommand[] = [
  opener("reminder", "Create a reminder", "Remind me tomorrow at 9am to "),
  opener("reminders", "My personal reminders", "What personal reminders of mine are still pending?"),
  opener("explain", "Explain something", "Explain about "),
  slash("btw", "side question", MessagesSquare, "task", { insertText: undefined }),
  slash("compact", "summarize earlier messages", Minimize2, "task"),
  slash("model", "choose the model for this chat", Cpu, "model"),
  slash("learn", "learn a skill from a folder or web page", Lightbulb, "task", { requiresArg: true }),
  slash("goal", "keep working until a goal is done", Target, "task", { requiresArg: true }),
  slash("bg", "run a task in the background", Layers, "task", { requiresArg: true }),
  slash("plan", "research and plan, change nothing", ListOrdered, "mode"),
  slash("manual", "ask before every risky action", Hand, "mode"),
  slash("auto", "run safe actions on its own", Zap, "mode"),
  works("add-files", "Add files", "Attach files to this message", Paperclip),
  works("usage", "Usage", "See token and cost usage", ChartColumn),
  works("new-document", "New document", "Start a new document", FilePlus),
  works("schedule-task", "Schedule a task", "Run a task on a schedule", CalendarClock),
];

export const commandLabel = (command: ComposerCommand) => (command.description && command.group !== "works" ? `${command.name}: ${command.description}` : command.name);

/**
 * Entri yang boleh tampil: kalimat pembuka dan skill selalu; lainnya hanya bila penangannya ada. Di web remote semua perintah
 * disembunyikan karena rutenya (mode, model, goal, bg, learn, compact, side chat, plugin) tidak ada di `remote_access.ALLOWED`;
 * skill tetap karena `GET /api/skills` dan stream chat ada di sana.
 */
export function availableCommands(
  handlers: Record<string, unknown>,
  {
    plugins = [],
    skills = [],
    remote = false,
  }: { plugins?: Array<{ command: string; description: string }>; skills?: Array<{ name: string; description: string }>; remote?: boolean } = {},
): ComposerCommand[] {
  const builtIn = COMPOSER_COMMANDS.filter((command) => command.group === "openers" || (!remote && handlers[command.id]));
  // Nama yang sama dengan perintah bawaan tetap milik perintah (parser menjalankannya lebih dulu).
  const chosen = skills.filter((skill) => !builtIn.some((command) => command.name === `/${skill.name}`)).map(skillCommand);
  if (remote) return [...builtIn, ...chosen];
  return [
    ...builtIn,
    ...chosen,
    ...plugins.map((item): ComposerCommand => ({ id: item.command, name: item.command, description: item.description, icon: Plug, group: "plugins", combine: "task", insertText: `${item.command} ` })),
  ];
}

/** Judul kelompok menu, sesuai urutan tampil. */
export const MENU_GROUPS: Array<[ComposerCommand["group"], string]> = [
  ["commands", "Commands"],
  ["mode", "Mode & model"],
  ["works", "Works"],
  ["skills", "Skills"],
  ["plugins", "Plugins"],
  ["openers", "Suggestions"],
];
const groupRank = (command: ComposerCommand) => MENU_GROUPS.findIndex(([group]) => group === command.group);

export type MenuQuery = { start: number; query: string };

/** `/kata` yang sedang diketik tepat sebelum caret, di awal pesan atau setelah spasi/chip. URL dan path tidak cocok. */
export function menuQuery(value: string, caret: number): MenuQuery | null {
  const match = /(?<!\S)\/([^\s/]*)$/.exec(value.slice(0, caret));
  return match ? { start: match.index, query: match[1]!.toLocaleLowerCase() } : null;
}

/** Isi menu: cocok nama atau deskripsi; urut kelompok, atau saat mencari yang berawalan kata itu dulu. */
export function filterCommands(commands: ComposerCommand[], query: string): ComposerCommand[] {
  const starts = (command: ComposerCommand) => Number(!command.name.replace(/^\//, "").toLocaleLowerCase().startsWith(query));
  return commands
    .filter((command) => commandLabel(command).toLocaleLowerCase().includes(query))
    .sort((a, b) => (query ? starts(a) - starts(b) : 0) || groupRank(a) - groupRank(b));
}

export const MAX_SKILLS = 5; // sama dengan `MAX_CHOSEN` di server (38.1b).

export const skillCommand = (skill: { name: string; description: string }): ComposerCommand => ({
  id: `skill:${skill.name}`,
  name: `/${skill.name}`,
  description: skill.description,
  icon: Package,
  group: "skills",
  combine: "skill",
  insertText: `/${skill.name} `,
});

export type ComposerToken = { type: "text"; value: string } | { type: "command"; command: ComposerCommand; start: number; end: number };

/** Pecah teks menjadi teks biasa dan nama perintah yang dikenal (diapit awal/akhir/spasi). Argumen tetap diurai `parse*Command`. */
export function tokenizeComposer(text: string, commands: ComposerCommand[]): ComposerToken[] {
  const tokens: ComposerToken[] = [];
  let last = 0;
  for (const match of text.matchAll(/(?<!\S)\/\S+/g)) {
    const command = commands.find((item) => item.name.toLowerCase() === match[0].toLowerCase());
    if (!command) continue;
    if (match.index > last) tokens.push({ type: "text", value: text.slice(last, match.index) });
    last = match.index + match[0].length;
    tokens.push({ type: "command", command, start: match.index, end: last });
  }
  if (last < text.length) tokens.push({ type: "text", value: text.slice(last) });
  return tokens;
}

export type ComposerChip = { start: number; end: number; command: ComposerCommand };

/**
 * 38.2a: perintah yang dijalankan parser bila teks ini dikirim — nama di awal pesan diikuti spasi; mode harus sendirian.
 * `end` mencakup satu spasi agar chip dan spasinya terhapus sebagai satu kesatuan.
 */
export function composerChip(text: string, commands: ComposerCommand[]): ComposerChip | null {
  const [first, second] = tokenizeComposer(text, commands);
  const token = first?.type === "text" && !first.value.trim() ? second : first;
  if (token?.type !== "command" || token.command.insertText === undefined || token.command.combine === "skill") return null;
  const after = text.slice(token.end);
  if (!/^\s/.test(after) || (token.command.combine === "mode" && after.trim())) return null;
  return { start: token.start, end: after.startsWith(" ") ? token.end + 1 : token.end, command: token.command };
}

const clashes = (a: ComposerCommand, b: ComposerCommand) =>
  [[a, b], [b, a]].some(
    ([x, y]) =>
      (x!.id === "bg" && (y!.combine === "mode" || y!.combine === "model")) ||
      (x!.combine === "skill" && ["learn", "compact", "btw"].includes(y!.id)),
  );

/**
 * Semua chip pesan: perintah di awal (bila ada) dan skill di mana saja, tanpa ganda. Skill yang tidak bisa dipakai bersama
 * perintahnya tetap teks, supaya tidak ada chip yang diam-diam dibuang saat kirim.
 */
export function composerChips(text: string, commands: ComposerCommand[]): ComposerChip[] {
  const main = composerChip(text, commands);
  const chips = main ? [main] : [];
  if (main && skillBlocker(main.command)) return chips;
  const seen = new Set<string>();
  for (const token of tokenizeComposer(text, commands)) {
    if (token.type !== "command" || token.command.combine !== "skill" || seen.size === MAX_SKILLS) continue;
    const after = text.slice(token.end);
    if (seen.has(token.command.id) || !/^\s/.test(after)) continue;
    seen.add(token.command.id);
    chips.push({ start: token.start, end: after.startsWith(" ") ? token.end + 1 : token.end, command: token.command });
  }
  return chips.sort((a, b) => a.start - b.start);
}

/** shortcut: gabungan skill dengan mode/model belum ada sampai 38.2b2, jadi untuk sementara ikut ditolak. */
const skillBlocker = (command: ComposerCommand) =>
  command.combine === "mode" || command.combine === "model" || ["learn", "compact", "btw"].includes(command.id);

/** Bentuk terkirim: chip skill menjadi namanya tanpa `/`, namanya dikirim terpisah lewat `skills` (38.1b). */
export function outgoingText(value: string, chips: ComposerChip[]): { text: string; skills: string[] } {
  const chosen = chips.filter((chip) => chip.command.combine === "skill");
  const text = chosen.reduceRight((rest, chip) => rest.slice(0, chip.start) + rest.slice(chip.start + 1), value);
  return { text: text.trim(), skills: chosen.map((chip) => chip.command.name.slice(1)) };
}

/** Skill yang ikut terkirim; `draft` = isi kolom semula. */
export type ChosenSkills = { names: string[]; draft: string };

export type MenuItem = { command: ComposerCommand; disabled?: string };

/**
 * Isi menu di posisi ini. Di tengah pesan hanya skill; perintah hanya ditawarkan bila sesudah dipilih benar-benar menjadi
 * chip (kalimat pembuka, `/btw`, dan item Works butuh sisa pesan kosong). Yang bentrok tampil redup beserta alasannya.
 */
export function menuItems(commands: ComposerCommand[], value: string, { start, query }: MenuQuery): MenuItem[] {
  const caret = start + query.length + 1;
  const before = value.slice(0, start);
  const rest = value.slice(caret).replace(/^ /, "");
  const base = before + value.slice(caret);
  const chips = composerChips(base, commands);
  const main = composerChip(base, commands)?.command;
  const chosen = chips.filter((chip) => chip.command.combine === "skill").map((chip) => chip.command);
  const items: MenuItem[] = [];
  for (const command of filterCommands(commands, query)) {
    if (command.group === "skills") {
      let disabled: string | undefined;
      if (chosen.some((item) => item.id === command.id)) disabled = "Already added";
      else if (main && skillBlocker(main)) disabled = `Not available with ${main.name}`;
      else if (main && !composerChip(before + command.insertText + rest, commands)) disabled = `Not available before ${main.name}`;
      else if (chosen.length >= MAX_SKILLS) disabled = `Up to ${MAX_SKILLS} skills per message`;
      items.push({ command, disabled });
      continue;
    }
    if (before.trim()) continue;
    const blocker = skillBlocker(command) ? chosen[0] : undefined;
    const needsEmpty = command.insertText === undefined || command.group === "openers" || command.group === "works";
    if (needsEmpty ? rest.trim() : !composerChip(command.insertText + rest, commands)) continue;
    items.push({ command, disabled: blocker ? `Not available with ${blocker.name}` : undefined });
  }
  return items;
}

/** Aturan §3: redup dengan alasan, atau bisa dipilih dengan (mungkin) perintah yang diganti. */
export function combineCommand(active: ComposerCommand[], next: ComposerCommand): { disabled: string } | { replaces?: ComposerCommand } {
  if (!next.combine) return {};
  const replaces = next.combine === "skill" ? undefined : active.find((item) => item.combine === next.combine);
  const blocker = active.find((item) => item !== replaces && clashes(item, next));
  return blocker ? { disabled: `Not available with ${blocker.name}` } : { replaces };
}
