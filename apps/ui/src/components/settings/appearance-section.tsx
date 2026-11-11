import { useState } from "react";
import { Card } from "@/components/kit";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { getAppearance, setAppearance, type Appearance } from "@/lib/appearance";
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

/** Pane Appearance: berdiri sendiri agar mudah dipindah ke daftar pane Settings (14.3-g). */
export function AppearanceSection() {
  const [theme, setTheme] = useState<ThemeChoice>(getThemeChoice);
  const [textSize, setSize] = useState<Appearance["textSize"]>(() => getAppearance().textSize);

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
    </div>
  );
}
