import { useId, useState, type ReactNode } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { CodeView } from "@/components/code-view";
import { CodeThemePicker } from "@/components/settings/code-theme-picker";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { APPEARANCE_FIELDS, CODE_FONT_PATTERN, getAppearance, setAppearance, type Appearance } from "@/lib/appearance";
import { getUiSize, setUiSize, type UiSize } from "@/lib/ui-size";
import { getThemeChoice, setThemeChoice, type ThemeChoice } from "@/lib/theme";

const THEME_OPTIONS = [
  { value: "system", label: "System", icon: <Monitor aria-hidden="true" className="size-4" /> },
  { value: "light", label: "Light", icon: <Sun aria-hidden="true" className="size-4" /> },
  { value: "dark", label: "Dark", icon: <Moon aria-hidden="true" className="size-4" /> },
] as const satisfies readonly { value: ThemeChoice; label: string; icon: ReactNode }[];

const TEXT_SIZE_OPTIONS = [
  { value: "xs", label: "Very small" },
  { value: "sm", label: "Small" },
  { value: "md", label: "Medium" },
  { value: "lg", label: "Large" },
] as const satisfies readonly { value: Appearance["textSize"]; label: string }[];

const CHAT_WIDTH_OPTIONS = [
  { value: "narrow", label: "Narrow" },
  { value: "medium", label: "Medium" },
  { value: "wide", label: "Wide" },
] as const satisfies readonly { value: Appearance["chatWidth"]; label: string }[];

const SANS_STACK = "var(--font-sans)";
const SYSTEM_STACK = 'ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

const UI_FONT_OPTIONS = [
  { value: "default", label: "Default (Inter)", fontFamily: SANS_STACK },
  { value: "system", label: "System UI", fontFamily: SYSTEM_STACK },
  { value: "serif", label: "Serif", fontFamily: "var(--font-serif)" },
] as const satisfies readonly { value: Appearance["uiFont"]; label: string; fontFamily: string }[];

const RESPONSE_FONT_OPTIONS = [
  { value: "serif", label: "Serif", description: "Default", fontFamily: "var(--font-serif)" },
  { value: "match", label: "Match interface", fontFamily: SANS_STACK },
  { value: "sans", label: "Sans", fontFamily: SANS_STACK },
  { value: "system", label: "System", fontFamily: SYSTEM_STACK },
] as const satisfies readonly { value: Appearance["responseFont"]; label: string; description?: string; fontFamily: string }[];

const MOTION_OPTIONS = [
  { value: "system", label: "System" },
  { value: "reduced", label: "Reduced" },
  { value: "full", label: "Full" },
] as const satisfies readonly { value: Appearance["motion"]; label: string }[];

const CODE_SIZE_OPTIONS = APPEARANCE_FIELDS.codeFontSize.values
  .map(Number)
  .sort((a, b) => a - b)
  .map((px) => ({ value: String(px), label: `${px} px`, description: px === 13 ? "Default" : undefined }));

const UI_SIZE_OPTIONS = [
  { value: "small", label: "Small" },
  { value: "default", label: "Default" },
  { value: "large", label: "Large" },
] as const satisfies readonly { value: UiSize; label: string }[];

const SELECT_CLASS = "min-w-40 text-footnote";

/** Contoh kartu "Line highlight" (mockup appearance-sorotan): baris 3-5 rentang, baris 7 baris fokus. */
const HIGHLIGHT_CODE = [
  "function greet(name: string) {",
  "  const who = name.trim();",
  "  if (!who) {",
  '    return "Hello!";',
  "  }",
  "  return `Hello, ${who}!`;",
  "  log(who);",
  "}",
].join("\n");

/** Satu baris pane (mockup `.r`): label dan deskripsi di kiri, kontrol di kanan, garis pemisah di atas kecuali baris pertama. */
function Row({ label, description, htmlFor, children }: { label: string; description?: string; htmlFor?: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-2.5 border-t-[0.5px] border-border px-3.5 py-[9px] text-callout first:border-t-0">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <label htmlFor={htmlFor} className="text-foreground">
          {label}
        </label>
        {description ? <span className="text-footnote leading-[1.45] text-muted-foreground">{description}</span> : null}
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-1.5">{children}</div>
    </div>
  );
}

const PaneCard = ({ children, id }: { children: ReactNode; id?: string }) => (
  <div id={id} className="mb-3 overflow-hidden rounded-xl border-[0.5px] border-border bg-card">
    {children}
  </div>
);
const PaneHeading = ({ children }: { children: ReactNode }) => <h2 className="px-1 pb-1.5 pt-0.5 text-footnote font-medium text-muted-foreground">{children}</h2>;

/** Pane Appearance (14b.21g): urutan, label, dan deskripsi mengikuti mockup `appearance`; berdiri sendiri agar mudah dipindah ke daftar pane Settings. */
export function AppearanceSection() {
  const [theme, setTheme] = useState<ThemeChoice>(getThemeChoice);
  const [uiSize, setUi] = useState<UiSize>(getUiSize);
  const [textSize, setSize] = useState<Appearance["textSize"]>(() => getAppearance().textSize);
  const [chatWidth, setWidth] = useState<Appearance["chatWidth"]>(() => getAppearance().chatWidth);
  const [uiFont, setUiFont] = useState<Appearance["uiFont"]>(() => getAppearance().uiFont);
  const [responseFont, setResponseFont] = useState<Appearance["responseFont"]>(() => getAppearance().responseFont);
  const [codeFontSize, setCodeFontSize] = useState<Appearance["codeFontSize"]>(() => getAppearance().codeFontSize);
  const [codeFont, setCodeFont] = useState(() => getAppearance().codeFont);
  const [showLineNumbers, setShowLineNumbers] = useState(() => getAppearance().showLineNumbers);
  const codeFontBad = !CODE_FONT_PATTERN.test(codeFont);
  const codeFontErrId = useId();
  const codeFontId = useId();
  const [motion, setMotion] = useState<Appearance["motion"]>(() => getAppearance().motion);

  return (
    <div>
      <PaneHeading>General</PaneHeading>
      <PaneCard>
        <Row label="Theme">
          <SegmentedControl
            label="Theme"
            variant="pane"
            value={theme}
            options={THEME_OPTIONS}
            onChange={(next) => {
              setThemeChoice(next);
              setTheme(next);
            }}
          />
        </Row>
        <Row label="Interface font" description="Sidebar, menus, Settings and the composer.">
          <Select
            aria-label="Interface font"
            className={SELECT_CLASS}
            selectorIcon
            value={uiFont}
            options={[...UI_FONT_OPTIONS]}
            onValueChange={(next) => {
              const value = next as Appearance["uiFont"];
              setAppearance({ uiFont: value });
              setUiFont(value);
            }}
          />
        </Row>
        <Row label="Interface text size" description="Sidebar, toolbar, menus and cards. Chat text has its own setting.">
          <SegmentedControl
            label="Interface text size"
            variant="pane"
            value={uiSize}
            options={UI_SIZE_OPTIONS}
            onChange={(next) => {
              setUiSize(next);
              setUi(next);
            }}
          />
        </Row>
        <Row label="Response font" description="How the assistant's answers are set.">
          <Select
            aria-label="Response font"
            className={SELECT_CLASS}
            selectorIcon
            value={responseFont}
            options={[...RESPONSE_FONT_OPTIONS]}
            onValueChange={(next) => {
              const value = next as Appearance["responseFont"];
              setAppearance({ responseFont: value });
              setResponseFont(value);
            }}
          />
        </Row>
        <Row label="Transcript text size" description="Answers, your messages and the composer: 12, 14, 16 or 18 px.">
          <SegmentedControl
            label="Transcript text size"
            variant="pane"
            value={textSize}
            options={TEXT_SIZE_OPTIONS}
            onChange={(next) => {
              setAppearance({ textSize: next });
              setSize(next);
            }}
          />
        </Row>
        <Row label="Transcript width" description="Message column, dock and composer: 672, 768 or 896 px.">
          <SegmentedControl
            label="Transcript width"
            variant="pane"
            value={chatWidth}
            options={CHAT_WIDTH_OPTIONS}
            onChange={(next) => {
              setAppearance({ chatWidth: next });
              setWidth(next);
            }}
          />
        </Row>
        <Row label="Motion" description="System follows your operating system.">
          <SegmentedControl
            label="Motion"
            variant="pane"
            value={motion}
            options={MOTION_OPTIONS}
            onChange={(next) => {
              setAppearance({ motion: next });
              setMotion(next);
            }}
          />
        </Row>
      </PaneCard>
      <PaneHeading>Code</PaneHeading>
      <PaneCard id="codeCard">
        <div className="px-3.5 py-3">
          <CodeThemePicker />
        </div>
        <Row label="Show line numbers" description="In code blocks, diffs, files and command output.">
          <Switch
            aria-label="Show line numbers"
            checked={showLineNumbers}
            onCheckedChange={(next) => {
              setAppearance({ showLineNumbers: next });
              setShowLineNumbers(next);
            }}
          />
        </Row>
        <Row label="Code font" description="Installed fonts only. Empty uses JetBrains Mono." htmlFor={codeFontId}>
          <input
            id={codeFontId}
            type="text"
            value={codeFont}
            placeholder="JetBrains Mono"
            aria-label="Code font"
            aria-invalid={codeFontBad}
            aria-describedby={codeFontBad ? codeFontErrId : undefined}
            spellCheck={false}
            maxLength={120}
            onChange={(event) => {
              const value = event.target.value;
              setCodeFont(value);
              // Nilai tidak valid tidak disimpan: Works memakai font bawaan sampai diperbaiki.
              setAppearance({ codeFont: CODE_FONT_PATTERN.test(value) ? value : "" });
            }}
            className={`input-field h-[30px] w-[200px] px-2.5 text-footnote ${codeFontBad ? "border-destructive! bg-status-danger-bg!" : ""}`}
          />
        </Row>
        {codeFontBad ? (
          <p id={codeFontErrId} role="alert" className="px-3.5 pb-2.5 text-footnote leading-normal text-destructive-text">
            Use letters, digits, spaces, “-”, “,” and quotes only. Works keeps the default font until this is fixed.
          </p>
        ) : null}
        <Row label="Code font size" description="Applies to open files, diffs, code blocks, command output, and the terminal.">
          <Select
            aria-label="Code font size"
            className={SELECT_CLASS}
            selectorIcon
            value={codeFontSize}
            options={CODE_SIZE_OPTIONS}
            onValueChange={(next) => {
              const value = next as Appearance["codeFontSize"];
              setAppearance({ codeFontSize: value });
              setCodeFontSize(value);
            }}
          />
        </Row>
      </PaneCard>
      <PaneHeading>Line highlight</PaneHeading>
      <PaneCard>
        <p className="px-3.5 pt-3 text-footnote leading-normal text-muted-foreground">
          Lines 3–5 are highlighted (range). Line 7 is the focus line, drawn the same way. The highlight colour comes from the code theme: Claude Light or Claude Dark, following the app theme.
        </p>
        <div className="px-3.5 py-3">
          <CodeView code={HIGHLIGHT_CODE} language="typescript" variant="card" fontSize="12px" highlightLines={[3, 4, 5, 7]} label="Line highlight preview" />
        </div>
      </PaneCard>
    </div>
  );
}
