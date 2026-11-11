import { useId, useState } from "react";
import { Card } from "@/components/kit";
import { CodeThemePicker } from "@/components/settings/code-theme-picker";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { SwitchRow } from "@/components/ui/switch";
import { APPEARANCE_FIELDS, CODE_FONT_PATTERN, getAppearance, setAppearance, type Appearance } from "@/lib/appearance";
import { getUiSize, setUiSize, type UiSize } from "@/lib/ui-size";
import { getThemeChoice, setThemeChoice, type ThemeChoice } from "@/lib/theme";

const THEME_OPTIONS = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
] as const satisfies readonly { value: ThemeChoice; label: string }[];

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

/** Pane Appearance: berdiri sendiri agar mudah dipindah ke daftar pane Settings (14.3-g). */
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
  const [motion, setMotion] = useState<Appearance["motion"]>(() => getAppearance().motion);

  return (
    <div className="space-y-4">
      <Card title="Theme" description="System follows your Windows setting. Light and Dark stay fixed.">
        <SegmentedControl
          label="Theme"
          value={theme}
          options={THEME_OPTIONS}
          onChange={(next) => {
            setThemeChoice(next);
            setTheme(next);
          }}
        />
      </Card>
      <Card title="Interface text size" description="Sidebar, toolbar, menus and cards. Chat text has its own setting.">
        <SegmentedControl
          label="Interface text size"
          variant="inbox"
          value={uiSize}
          options={UI_SIZE_OPTIONS}
          onChange={(next) => {
            setUiSize(next);
            setUi(next);
          }}
        />
      </Card>
      <Card title="Transcript text size" description="Answers, your messages and the composer: 12, 14, 16 or 18 px.">
        <SegmentedControl
          label="Transcript text size"
          variant="inbox"
          value={textSize}
          options={TEXT_SIZE_OPTIONS}
          onChange={(next) => {
            setAppearance({ textSize: next });
            setSize(next);
          }}
        />
      </Card>
      <Card title="Transcript width" description="Message column, dock and composer: 672, 768 or 896 px.">
        <SegmentedControl
          label="Transcript width"
          variant="inbox"
          value={chatWidth}
          options={CHAT_WIDTH_OPTIONS}
          onChange={(next) => {
            setAppearance({ chatWidth: next });
            setWidth(next);
          }}
        />
      </Card>
      <Card title="Interface font" description="Sidebar, menus, Settings and the composer.">
        <Select
          aria-label="Interface font"
          value={uiFont}
          options={[...UI_FONT_OPTIONS]}
          onValueChange={(next) => {
            const value = next as Appearance["uiFont"];
            setAppearance({ uiFont: value });
            setUiFont(value);
          }}
        />
      </Card>
      <Card title="Response font" description="How the assistant's answers are set.">
        <Select
          aria-label="Response font"
          value={responseFont}
          options={[...RESPONSE_FONT_OPTIONS]}
          onValueChange={(next) => {
            const value = next as Appearance["responseFont"];
            setAppearance({ responseFont: value });
            setResponseFont(value);
          }}
        />
      </Card>
      <Card title="Code theme" description="Light and Dark are set separately; the app theme decides which one applies.">
        <CodeThemePicker />
      </Card>
      <Card title="Show line numbers" description="In code blocks, diffs, files and command output.">
        <SwitchRow
          label="Show line numbers"
          checked={showLineNumbers}
          onCheckedChange={(next) => {
            setAppearance({ showLineNumbers: next });
            setShowLineNumbers(next);
          }}
        />
      </Card>
      <Card title="Code font" description="Installed fonts only. Empty uses JetBrains Mono.">
        <input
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
          className={`input-field w-full max-w-xs ${codeFontBad ? "border-destructive bg-status-danger-bg" : ""}`}
        />
        {codeFontBad ? (
          <p id={codeFontErrId} role="alert" className="mt-2 text-footnote text-destructive-text">
            Use letters, digits, spaces, “-”, “,” and quotes only. Works keeps the default font until this is fixed.
          </p>
        ) : null}
      </Card>
      <Card title="Code font size" description="Applies to open files, diffs, code blocks and command output.">
        <Select
          aria-label="Code font size"
          value={codeFontSize}
          options={CODE_SIZE_OPTIONS}
          onValueChange={(next) => {
            const value = next as Appearance["codeFontSize"];
            setAppearance({ codeFontSize: value });
            setCodeFontSize(value);
          }}
        />
      </Card>
      <Card title="Motion" description="System follows your operating system. Reduced turns animations off; Full keeps them on.">
        <SegmentedControl
          label="Motion"
          variant="inbox"
          value={motion}
          options={MOTION_OPTIONS}
          onChange={(next) => {
            setAppearance({ motion: next });
            setMotion(next);
          }}
        />
      </Card>
    </div>
  );
}
