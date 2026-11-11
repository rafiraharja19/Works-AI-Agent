import { useState } from "react";
import { Card } from "@/components/kit";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { getAppearance, setAppearance, type Appearance } from "@/lib/appearance";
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
    </div>
  );
}
