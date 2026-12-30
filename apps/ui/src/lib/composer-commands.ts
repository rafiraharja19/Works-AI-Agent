import { CalendarClock, ChartColumn, FilePlus, Hand, Layers, Lightbulb, ListOrdered, MessageSquare, MessagesSquare, Minimize2, Cpu, Paperclip, Plug, Target, Zap, type LucideIcon, Package } from "lucide-react";

/** Satu daftar perintah composer (38.1, rencana-composer-slash-chip §3). `skills` menyusul di 38.1b; kelompok baru cukup menambah nama. */
export type CommandGroup = "openers" | "commands" | "mode" | "works" | "plugins" | "skills" | "models";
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
  /** Petunjuk di kolom selagi argumennya kosong. */
  placeholder?: string;
  /** Hanya baris daftar model: logo penyedia. */
  providerId?: string;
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
  slash("compact", "summarize earlier messages", Minimize2, "task", { placeholder: "What to keep in focus (optional)" }),
  slash("model", "choose the model for this chat", Cpu, "model"),
  slash("learn", "learn a skill from a folder or web page", Lightbulb, "task", { requiresArg: true, placeholder: "Folder or web page address" }),
  slash("goal", "keep working until a goal is done", Target, "task", { requiresArg: true, placeholder: "What should be finished?" }),
  slash("bg", "run a task in the background", Layers, "task", { requiresArg: true, placeholder: "What should run in the background?" }),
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
    ...plugins.map((item): ComposerCommand => ({ id: item.command, name: item.command, description: item.description, icon: Plug, group: "plugins", combine: "task", insertText: `${item.command} `, placeholder: "Anything to add? (optional)" })),
  ];
}

/** Judul kelompok menu, sesuai urutan tampil. */
export const MENU_GROUPS: Array<[ComposerCommand["group"], string]> = [
  ["models", "Choose a model"],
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

export type ComposerChip = { start: number; end: number; command: ComposerCommand; /** Ganti nama di chip. */ label?: string; /** Model yang diketik. */ arg?: string; providerId?: string };

const clashes = (a: ComposerCommand, b: ComposerCommand) =>
  [[a, b], [b, a]].some(
    ([x, y]) =>
      (x!.id === "bg" && (y!.combine === "mode" || y!.combine === "model")) ||
      (x!.combine === "skill" && ["learn", "compact", "btw"].includes(y!.id)),
  );

const chipEnd = (text: string, end: number) => (text[end] === " " ? end + 1 : end);

/**
 * Deretan chip mode, model, dan tugas di awal pesan (§3): satu per jenis, yang bentrok tetap teks, tugas menutup deretan karena
 * sisanya argumennya. `/model` tanpa nama belum chip tetapi tidak memutus deretan. `end` mencakup satu spasi sesudahnya.
 */
function frontChips(text: string, commands: ComposerCommand[]): ComposerChip[] {
  const chips: ComposerChip[] = [];
  let pos = 0;
  for (const token of tokenizeComposer(text, commands)) {
    if (token.type !== "command" || token.start < pos) continue;
    const { command } = token;
    if (text.slice(pos, token.start).trim() || command.insertText === undefined || !command.combine || command.combine === "skill") break;
    if (chips.some((chip) => chip.command.combine === command.combine || clashes(chip.command, command))) break;
    let end = token.end;
    let arg: string | undefined;
    if (command.combine === "model") {
      const name = /^[ \t]+([^\s/]\S*)(?=\s)/.exec(text.slice(end));
      if (!name) {
        if (!/^\s/.test(text.slice(end))) break;
        pos = end;
        continue;
      }
      end += name[0].length;
      arg = name[1];
    }
    if (!/^\s/.test(text.slice(end))) break;
    pos = chipEnd(text, end);
    const label = arg && `/model: ${/^(auto|default)$/i.test(arg) ? "Auto" : arg}`;
    chips.push({ start: token.start, end: pos, command, label, arg });
    if (command.combine === "task") break;
  }
  return chips;
}

/** Perintah pertama yang dijalankan parser bila teks ini dikirim. */
export const composerChip = (text: string, commands: ComposerCommand[]): ComposerChip | null => frontChips(text, commands)[0] ?? null;

/**
 * Semua chip pesan: deretan di awal dan skill di mana saja, tanpa ganda. Skill yang tidak bisa dipakai bersama perintahnya
 * tetap teks, supaya tidak ada chip yang diam-diam dibuang saat kirim.
 */
export function composerChips(text: string, commands: ComposerCommand[]): ComposerChip[] {
  const chips = frontChips(text, commands);
  const front = chips.map((chip) => chip.command);
  const seen = new Set<string>();
  for (const token of tokenizeComposer(text, commands)) {
    if (token.type !== "command" || token.command.combine !== "skill" || seen.size === MAX_SKILLS) continue;
    const after = text.slice(token.end);
    if (seen.has(token.command.id) || !/^\s/.test(after) || front.some((command) => clashes(command, token.command))) continue;
    seen.add(token.command.id);
    chips.push({ start: token.start, end: chipEnd(text, token.end), command: token.command });
  }
  return chips.sort((a, b) => a.start - b.start);
}

const isSetting = (chip: ComposerChip) => chip.command.combine === "mode" || chip.command.combine === "model";
const isSkill = (chip: ComposerChip) => chip.command.combine === "skill";
const withoutChips = (text: string, chips: ComposerChip[]) => chips.reduceRight((rest, chip) => rest.slice(0, chip.start) + rest.slice(chip.end), text);

/** Tugas yang argumennya masih kosong: petunjuknya tampil, dan bila wajib Send nonaktif (§3 butir 4). */
export function emptyArg(text: string, commands: ComposerCommand[]): ComposerCommand | null {
  const chips = composerChips(text, commands);
  const job = chips.find((chip) => chip.command.placeholder);
  if (!job) return null;
  const skills = chips.filter((chip) => isSkill(chip) && chip.start >= job.end);
  return withoutChips(text, skills).slice(job.end).trim() ? null : job.command;
}

/** Setelan yang diterapkan sebelum pesan, sisa pesannya, dan alasan bila gabungannya tidak bisa dikirim (§3). */
export function splitSettings(draft: string, commands: ComposerCommand[]): { mode?: string; model?: string; rest: string; blocked?: string } {
  const settings = frontChips(`${draft} `, commands).filter(isSetting);
  const last = settings.at(-1);
  const mode = settings.find((chip) => chip.command.combine === "mode")?.command.id;
  const model = settings.find((chip) => chip.command.combine === "model")?.arg;
  const rest = last ? draft.slice(last.end).trimStart() : draft;
  const blocked = /^\s*\/model\s+\//i.test(rest)
    ? "Choose a model or remove /model."
    : !last
      ? undefined
      : /^\/(plan|manual|auto)(\s|$)|^\/model\s+\S/i.test(rest)
        ? "Use only one mode and one model per message."
        : /^\/bg(\s|$)/i.test(rest)
          ? "/bg can't be combined with a mode or model. Remove one of them."
          : undefined;
  return { ...(mode && { mode }), ...(model && { model }), rest, ...(blocked && { blocked }) };
}

/**
 * Teks dari luar ketikan (tempel, saran, draf, suara): setelan yang ikut terkirim harus sudah tampil sebagai chip, jadi beri
 * spasi penutup bila itu yang belum ada.
 */
export function revealSettings(text: string, commands: ComposerCommand[]): string {
  const count = (value: string) => frontChips(value, commands).filter(isSetting).length;
  return count(`${text} `) > count(text) ? `${text} ` : text;
}

/** Bentuk terkirim: chip skill menjadi namanya tanpa `/`, namanya dikirim terpisah lewat `skills` (38.1b). */
export function outgoingText(value: string, chips: ComposerChip[]): { text: string; skills: string[] } {
  const chosen = chips.filter((chip) => chip.command.combine === "skill");
  const text = chosen.reduceRight((rest, chip) => rest.slice(0, chip.start) + rest.slice(chip.start + 1), value);
  return { text: text.trim(), skills: chosen.map((chip) => chip.command.name.slice(1)) };
}

/** Skill yang ikut terkirim; `draft` = isi kolom semula; `applied` = setelan yang sudah diterapkan pesan ini. */
export type ChosenSkills = { names: string[]; draft: string; applied?: string };

export type MenuItem = { command: ComposerCommand; disabled?: string; replaces?: string };

const chipName = (chip: ComposerChip) => (chip.label ?? chip.command.name).slice(1);

/**
 * Isi menu di posisi ini. Di tengah pesan hanya skill (mode, model, dan tugas selalu di depan); kalimat pembuka, `/btw`, dan item
 * Works butuh sisa pesan kosong. Yang bentrok tampil redup beserta alasannya, yang akan mengganti diberi catatan.
 */
export function menuItems(commands: ComposerCommand[], value: string, { start, query }: MenuQuery): MenuItem[] {
  const caret = start + query.length + 1;
  const before = value.slice(0, start);
  const rest = value.slice(caret).replace(/^ /, "");
  const chips = composerChips(before + value.slice(caret), commands);
  const front = chips.filter((chip) => !isSkill(chip));
  const chosen = chips.filter(isSkill).map((chip) => chip.command);
  const atFront = !withoutChips(before, composerChips(before, commands)).trim();
  const items: MenuItem[] = [];
  for (const command of filterCommands(commands, query)) {
    if (command.group === "skills") {
      const job = front.find((chip) => clashes(chip.command, command));
      let disabled: string | undefined;
      if (chosen.some((item) => item.id === command.id)) disabled = "Already added";
      else if (job) disabled = `Not available with ${job.command.name}`;
      else if (front.length && composerChips(before + command.insertText + rest, commands).filter((chip) => !isSkill(chip)).length < front.length)
        disabled = `Not available before ${front[0]!.command.name}`;
      else if (chosen.length >= MAX_SKILLS) disabled = `Up to ${MAX_SKILLS} skills per message`;
      items.push({ command, disabled });
      continue;
    }
    if (!atFront) continue;
    const needsEmpty = command.insertText === undefined || command.group === "openers" || command.group === "works";
    if (needsEmpty && (before.trim() || rest.trim())) continue;
    // `/model` tetap bisa dipilih: ia membuka daftar untuk mengganti model.
    if (command.combine !== "model" && front.some((chip) => chip.command.id === command.id)) {
      items.push({ command, disabled: "Already added" });
      continue;
    }
    const result = combineCommand([...front.map((chip) => chip.command), ...chosen], command);
    if ("disabled" in result) items.push({ command, disabled: result.disabled });
    else {
      const replaced = front.find((chip) => chip.command.combine === result.replaces?.combine);
      items.push({ command, replaces: replaced && chipName(replaced) });
    }
  }
  return items;
}

const ORDER: CombineKind[] = ["mode", "model", "task"];

/** Pilihan menu: skill di posisi kursor; mode, model, dan tugas pindah ke depan dan mengganti yang sejenis. */
export function applyCommand(value: string, commands: ComposerCommand[], start: number, end: number, command: ComposerCommand): { value: string; caret: number } {
  const insert = command.insertText ?? "";
  const before = value.slice(0, start);
  const after = insert.endsWith(" ") ? value.slice(end).replace(/^ /, "") : value.slice(end);
  const { combine } = command;
  if (!combine || combine === "skill") return { value: before + insert + after, caret: start + insert.length };
  const base = before + after;
  const front = frontChips(base, commands);
  const rest = base.slice(front.at(-1)?.end ?? 0).trimStart();
  const pieces = front
    .filter((chip) => chip.command.combine !== combine)
    .map((chip) => ({ kind: chip.command.combine!, text: `${base.slice(chip.start, chip.end).trimEnd()} ` }));
  pieces.push({ kind: combine, text: insert });
  pieces.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
  // `/model` tanpa nama membuka daftar: caret tinggal di sana, dengan spasi agar ketikan tidak menempel ke chip berikutnya.
  if (combine === "model" && insert === command.name + " ") {
    const at = pieces.findIndex((piece) => piece.text === insert);
    const head = pieces.slice(0, at + 1).map((piece) => piece.text).join("");
    const tail = pieces.slice(at + 1).map((piece) => piece.text).join("") + rest;
    return { value: head + (tail ? " " : "") + tail, caret: head.length };
  }
  const prefix = pieces.map((piece) => piece.text).join("");
  return { value: prefix + rest, caret: prefix.length };
}

/** `/model <ketikan>` tepat sebelum caret dengan hanya chip di depannya: daftar model terbuka di menu yang sama. */
export function modelQuery(value: string, caret: number, commands: ComposerCommand[]): MenuQuery | null {
  const match = /(?<!\S)\/model ([^\s]*)$/i.exec(value.slice(0, caret));
  if (!match) return null;
  const before = value.slice(0, match.index);
  return withoutChips(before, composerChips(before, commands)).trim() ? null : { start: match.index, query: match[1]!.toLocaleLowerCase() };
}

/** Baris daftar model; `Auto` selalu pertama. */
export function modelItems(models: Array<{ id: string; provider: string; providerId: string }>, value: string, { start, query }: MenuQuery, commands: ComposerCommand[]): MenuItem[] {
  const current = frontChips(value.slice(0, start) + value.slice(start + "/model ".length + query.length), commands).find((chip) => chip.command.combine === "model");
  const row = (id: string, name: string, description: string, providerId?: string): ComposerCommand => ({ id: `model:${id}`, name, description, providerId, icon: Cpu, group: "models", combine: "model", insertText: `/model ${id} ` });
  const rows = [row("auto", "Auto", "Works picks the model"), ...models.map((model) => row(model.id, model.id, model.provider, model.providerId))];
  return filterCommands(rows, query).map((command) => (current && command.id === `model:${current.arg}` ? { command, disabled: "Already added" } : { command, replaces: current && chipName(current) }));
}

/** Aturan §3: redup dengan alasan, atau bisa dipilih dengan (mungkin) perintah yang diganti. */
export function combineCommand(active: ComposerCommand[], next: ComposerCommand): { disabled: string } | { replaces?: ComposerCommand } {
  if (!next.combine) return {};
  const replaces = next.combine === "skill" ? undefined : active.find((item) => item.combine === next.combine);
  const blocker = active.find((item) => item !== replaces && clashes(item, next));
  return blocker ? { disabled: `Not available with ${blocker.name}` } : { replaces };
}
