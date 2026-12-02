import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Monitor, Moon, Sun, Sunrise } from "lucide-react";
import { CodeThemePicker } from "@/components/settings/code-theme-picker";
import { PaneCard, PaneHeading, Row } from "@/components/kit";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Combobox, Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { APPEARANCE_FIELDS, CODE_FONT_PATTERN, codeFontCss, getAppearance, setAppearance, type Appearance } from "@/lib/appearance";
import { loadMonospaceFonts } from "@/lib/local-fonts";
import { getUiSize, setUiSize, type UiSize } from "@/lib/ui-size";
import { getThemeChoice, setThemeChoice, type ThemeChoice } from "@/lib/theme";

const THEME_OPTIONS = [
  { value: "system", label: "System", icon: <Monitor aria-hidden="true" className="size-4" /> },
  { value: "light", label: "Light", icon: <Sun aria-hidden="true" className="size-4" /> },
  { value: "dark", label: "Dark", icon: <Moon aria-hidden="true" className="size-4" /> },
  { value: "tasku-light", label: "Tasku light", icon: <Sunrise aria-hidden="true" className="size-4" /> },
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

const SETTINGS_SIZE_OPTIONS = [
  { value: "small", label: "Small" },
  { value: "medium", label: "Medium" },
  { value: "large", label: "Large" },
] as const satisfies readonly { value: Appearance["settingsSize"]; label: string }[];

const CARD_SIZE_OPTIONS = [
  { value: "small", label: "Small" },
  { value: "default", label: "Default" },
  { value: "large", label: "Large" },
] as const satisfies readonly { value: Appearance["cardSize"]; label: string }[];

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

/** Pane Appearance (14b.21g): urutan, label, dan deskripsi mengikuti mockup `appearance`; berdiri sendiri agar mudah dipindah ke daftar pane Settings. */
export function AppearanceSection() {
  const [theme, setTheme] = useState<ThemeChoice>(getThemeChoice);
  const [uiSize, setUi] = useState<UiSize>(getUiSize);
  const [textSize, setSize] = useState<Appearance["textSize"]>(() => getAppearance().textSize);
  const [chatWidth, setWidth] = useState<Appearance["chatWidth"]>(() => getAppearance().chatWidth);
  const [settingsSize, setSettingsSize] = useState<Appearance["settingsSize"]>(() => getAppearance().settingsSize);
  const [cardSize, setCardSize] = useState<Appearance["cardSize"]>(() => getAppearance().cardSize);
  const [uiFont, setUiFont] = useState<Appearance["uiFont"]>(() => getAppearance().uiFont);
  const [responseFont, setResponseFont] = useState<Appearance["responseFont"]>(() => getAppearance().responseFont);
  const [codeFontSize, setCodeFontSize] = useState<Appearance["codeFontSize"]>(() => getAppearance().codeFontSize);
  const [codeFont, setCodeFont] = useState(() => getAppearance().codeFont);
  const [showLineNumbers, setShowLineNumbers] = useState(() => getAppearance().showLineNumbers);
  const [installedFonts, setInstalledFonts] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    void loadMonospaceFonts().then((fonts) => live && setInstalledFonts(fonts));
    return () => {
      live = false;
    };
  }, []);
  const codeFontOptions = useMemo(() => {
    const options = [{ value: "", label: "Default (JetBrains Mono)", fontFamily: "var(--font-mono)" }];
    for (const name of installedFonts) options.push({ value: name, label: name, fontFamily: codeFontCss(name) });
    // Nilai tersimpan yang tidak ada di daftar (font dicabut; tanpa API daftar kosong dan tanda dihilangkan) tetap tampil sebagai pilihan terpilih.
    if (codeFont && !installedFonts.includes(codeFont)) options.push({ value: codeFont, label: installedFonts.length ? `${codeFont} (not installed)` : codeFont, fontFamily: codeFontCss(codeFont) });
    return options;
  }, [installedFonts, codeFont]);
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
        <Row label="Card size" description="Size of cards in chat. Code blocks follow Code font size.">
          <SegmentedControl
            label="Card size"
            variant="pane"
            value={cardSize}
            options={CARD_SIZE_OPTIONS}
            onChange={(next) => {
              setAppearance({ cardSize: next });
              setCardSize(next);
            }}
          />
        </Row>
        <Row label="Settings size" description="Settings window: 760 × 520, 900 × 600 or 1100 × 760 px.">
          <SegmentedControl
            label="Settings size"
            variant="pane"
            value={settingsSize}
            options={SETTINGS_SIZE_OPTIONS}
            onChange={(next) => {
              setAppearance({ settingsSize: next });
              setSettingsSize(next);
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
        <Row label="Code font" description="Installed monospace fonts only.">
          <Combobox
            aria-label="Code font"
            className={`${SELECT_CLASS} w-72`}
            selectorIcon
            searchIcon
            searchPlaceholder="Search fonts…"
            value={codeFont}
            options={codeFontOptions}
            onValueChange={(value) => {
              setCodeFont(value);
              setAppearance({ codeFont: CODE_FONT_PATTERN.test(value) ? value : "" });
            }}
          />
        </Row>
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
    </div>
  );
}

/** Re-ekspor untuk pemakai lama (notifications-section); komponen aslinya di kit.tsx (11.2d). */
export { PaneCard, Row };
