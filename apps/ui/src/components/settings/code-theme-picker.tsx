import { useState } from "react";
import { CodeView } from "@/components/code-view";
import { Combobox } from "@/components/ui/select";
import { getAppearance, setAppearance } from "@/lib/appearance";
import { CODE_THEMES, type CodeThemeMode } from "@/lib/code-themes";

/** Pratinjau 9.10 (mockup appearance-tema-*): fungsi `greet()` dengan diff 1 baris, nomor gutter 1, 2, 2, 3 seperti mockup. */
const PREVIEW_CODE = [
  "function greet(name: string) {",
  '  return "Hello, " + name;',
  "  return `Hello, ${name}!`;",
  "}",
].join("\n");
const PREVIEW_KINDS = ["context", "remove", "add", "context"] as const;
const PREVIEW_LABELS = [1, 2, 2, 3] as const;

const COLUMNS: { mode: CodeThemeMode; label: string; field: "codeThemeLight" | "codeThemeDark" }[] = [
  { mode: "light", label: "Light code theme", field: "codeThemeLight" },
  { mode: "dark", label: "Dark code theme", field: "codeThemeDark" },
];

/** Dua pemilih tema kode (terang dan gelap terpisah) dengan pratinjau; pilihan langsung disimpan. */
export function CodeThemePicker() {
  const [chosen, setChosen] = useState(() => {
    const a = getAppearance();
    return { codeThemeLight: a.codeThemeLight, codeThemeDark: a.codeThemeDark };
  });
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {COLUMNS.map(({ mode, label, field }) => {
        const options = CODE_THEMES.filter((t) => t.mode === mode).map((t) => ({ value: t.id, label: t.label }));
        return (
          <div key={mode} className="min-w-0 space-y-2">
            <span className="block text-footnote text-muted-foreground">{label}</span>
            <Combobox
              aria-label={label}
              value={chosen[field]}
              options={options}
              searchPlaceholder="Search themes"
              searchIcon
              onValueChange={(id) => {
                const next = setAppearance({ [field]: id });
                setChosen({ codeThemeLight: next.codeThemeLight, codeThemeDark: next.codeThemeDark });
              }}
            />
            <CodeView
              code={PREVIEW_CODE}
              language="typescript"
              variant="card"
              fontSize="12px"
              rowKinds={PREVIEW_KINDS}
              lineLabels={PREVIEW_LABELS}
              previewTheme={{ id: chosen[field], mode }}
              label={`${label} preview`}
            />
          </div>
        );
      })}
    </div>
  );
}
