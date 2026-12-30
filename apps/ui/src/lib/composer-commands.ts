import { CalendarClock, ChartColumn, FilePlus, Hand, Layers, Lightbulb, ListOrdered, MessageSquare, MessagesSquare, Minimize2, Cpu, Paperclip, Plug, Target, Zap, type LucideIcon } from "lucide-react";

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
 * Entri yang boleh tampil: kalimat pembuka selalu; lainnya hanya bila penangannya ada. Di web remote semua perintah disembunyikan
 * karena rutenya (mode, model, goal, bg, learn, compact, side chat, plugin) tidak ada di `remote_access.ALLOWED`.
 */
export function availableCommands(
  handlers: Record<string, unknown>,
  { plugins = [], remote = false }: { plugins?: Array<{ command: string; description: string }>; remote?: boolean } = {},
): ComposerCommand[] {
  const builtIn = COMPOSER_COMMANDS.filter((command) => command.group === "openers" || (!remote && handlers[command.id]));
  if (remote) return builtIn;
  return [
    ...builtIn,
    ...plugins.map((item): ComposerCommand => ({ id: item.command, name: item.command, description: item.description, icon: Plug, group: "plugins", combine: "task", insertText: `${item.command} ` })),
  ];
}

/** Isi menu untuk teks kolom: kosong bila bukan pencarian perintah (termasuk path seperti `/home/x` dan argumen yang sudah diketik). */
export function filterCommands(commands: ComposerCommand[], input: string): ComposerCommand[] {
  if (!input.startsWith("/") || input.slice(1).split(/\s/, 1)[0]!.includes("/")) return [];
  const query = input.slice(1).trim().toLocaleLowerCase();
  return commands.filter((command) => commandLabel(command).toLocaleLowerCase().includes(query));
}

export type ComposerToken = { type: "text"; value: string } | { type: "command"; command: ComposerCommand; start: number; end: number };

/** Pecah teks menjadi teks biasa dan nama perintah yang dikenal (diapit awal/akhir/spasi). Argumen tetap diurai `parse*Command`. */
export function tokenizeComposer(text: string, commands: ComposerCommand[]): ComposerToken[] {
  const tokens: ComposerToken[] = [];
  let last = 0;
  for (const match of text.matchAll(/(?<!\S)\/\S+/g)) {
    const command = commands.find((item) => item.name === match[0].toLowerCase());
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
  if (token?.type !== "command" || token.command.insertText === undefined) return null;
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

/** Aturan §3: redup dengan alasan, atau bisa dipilih dengan (mungkin) perintah yang diganti. */
export function combineCommand(active: ComposerCommand[], next: ComposerCommand): { disabled: string } | { replaces?: ComposerCommand } {
  if (!next.combine) return {};
  const replaces = next.combine === "skill" ? undefined : active.find((item) => item.combine === next.combine);
  const blocker = active.find((item) => item !== replaces && clashes(item, next));
  return blocker ? { disabled: `Not available with ${blocker.name}` } : { replaces };
}
