import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ChevronRight, Minus, Monitor, Moon, Plus, Sun, Sunrise } from "lucide-react";
import { IconButton } from "@/components/icon-button";
import { ChatBubble, ChatMarkdown } from "@/components/chat-markdown";
import { Button } from "@/components/ui/button";
import { CodeThemePicker } from "@/components/settings/code-theme-picker";
import { FontAutocomplete, type FontOption } from "@/components/settings/font-autocomplete";
import { PaneCard, PaneHeading, Row } from "@/components/kit";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  APPEARANCE_EVENT,
  APPEARANCE_FIELDS,
  CODE_FONT_PATTERN,
  DEFAULT_SANS_FALLBACK,
  TEXT_SIZE_MAX,
  TEXT_SIZE_MIN,
  TEXT_SIZE_PRESETS,
  clampTextSize,
  codeFontCss,
  getAppearance,
  resolveAvailableFont,
  setAppearance,
  textSizePresetFor,
  type Appearance,
  type TextSizePreset,
} from "@/lib/appearance";
import { getBundledFonts, loadMonospaceFonts, loadSystemFonts } from "@/lib/local-fonts";
import { UI_ZOOM_MAX, UI_ZOOM_MIN, UI_ZOOM_STEP, hasUiZoom, setUiZoom, useUiZoom, zoomPercent } from "@/lib/ui-zoom";
import { getThemeChoice, setThemeChoice, type ThemeChoice } from "@/lib/theme";

const THEME_OPTIONS = [
  { value: "system", label: "System", icon: <Monitor aria-hidden="true" className="size-4" /> },
  { value: "light", label: "Light", icon: <Sun aria-hidden="true" className="size-4" /> },
  { value: "dark", label: "Dark", icon: <Moon aria-hidden="true" className="size-4" /> },
  { value: "tasku-light", label: "Tasku light", icon: <Sunrise aria-hidden="true" className="size-4" /> },
] as const satisfies readonly { value: ThemeChoice; label: string; icon: ReactNode }[];

type TextSizeSegment = TextSizePreset | "custom";

const TEXT_SIZE_OPTIONS = [
  { value: "xs", label: "Very small" },
  { value: "sm", label: "Small" },
  { value: "md", label: "Medium" },
  { value: "lg", label: "Large" },
  { value: "custom", label: "Custom" },
] as const satisfies readonly { value: TextSizeSegment; label: string }[];

const CHAT_WIDTH_OPTIONS = [
  { value: "narrow", label: "Narrow" },
  { value: "medium", label: "Medium" },
  { value: "wide", label: "Wide" },
] as const satisfies readonly { value: Appearance["chatWidth"]; label: string }[];

const CARD_SIZE_OPTIONS = [
  { value: "small", label: "Small" },
  { value: "default", label: "Default" },
  { value: "large", label: "Large" },
] as const satisfies readonly { value: Appearance["cardSize"]; label: string }[];

const SANS_STACK = "var(--font-sans)";
const SYSTEM_STACK = 'ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

const UI_FONT_OPTIONS = [
  { value: "default", label: "Default (Geist)", fontFamily: SANS_STACK },
  { value: "system", label: "System UI", fontFamily: SYSTEM_STACK },
  { value: "serif", label: "Serif", fontFamily: "var(--font-serif)" },
] as const satisfies readonly { value: Appearance["uiFont"]; label: string; fontFamily: string }[];

const RESPONSE_FONT_OPTIONS = [
  { value: "serif", label: "Serif", description: "Default", fontFamily: "var(--font-serif)" },
  { value: "match", label: "Match interface", fontFamily: SANS_STACK },
  { value: "sans", label: "Sans", fontFamily: '"Inter Variable", "Inter", sans-serif' },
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

const SELECT_CLASS = "min-w-40 text-footnote";

const ANSWER_OPTIONS = [
  { value: "plain", label: "Plain" },
  { value: "bubble", label: "Bubble" },
] as const satisfies readonly { value: Appearance["answers"]; label: string }[];

/** Contoh langsung untuk Settings › Appearance › Answers: komponen chat asli, jadi mengikuti setelan lewat CSS yang sama. */
function AnswersExample() {
  return (
    <div data-answers-example="" role="group" aria-label="Answers example" className="mx-5 space-y-3 border-t border-border py-4">
      <ChatBubble role="user">What time is tomorrow's meeting?</ChatBubble>
      <ChatBubble role="bot">
        <ChatMarkdown text="10:00, in the Melati room." />
      </ChatBubble>
      <ChatBubble role="user">Remind me 15 minutes before</ChatBubble>
      <ChatBubble role="bot">
        <ChatMarkdown text="Done. I will remind you tomorrow at 09:45." />
      </ChatBubble>
    </div>
  );
}

/** Pane Appearance (14b.21g): urutan, label, dan deskripsi mengikuti mockup `appearance`; berdiri sendiri agar mudah dipindah ke daftar pane Settings. */
export function AppearanceSection() {
  const navigate = useNavigate();
  const [theme, setTheme] = useState<ThemeChoice>(getThemeChoice);
  const zoom = useUiZoom();
  const [textSize, setSize] = useState<number>(() => getAppearance().textSize);
  const [customOpen, setCustomOpen] = useState(() => textSizePresetFor(getAppearance().textSize) === null);
  const [customDraft, setCustomDraft] = useState(() => String(getAppearance().textSize));
  const [chatWidth, setWidth] = useState<Appearance["chatWidth"]>(() => getAppearance().chatWidth);
  const [cardSize, setCardSize] = useState<Appearance["cardSize"]>(() => getAppearance().cardSize);
  const [answers, setAnswers] = useState<Appearance["answers"]>(() => getAppearance().answers);
  const [uiFont, setUiFont] = useState<Appearance["uiFont"]>(() => getAppearance().uiFont);
  const [uiFontFamily, setUiFontFamily] = useState(() => getAppearance().uiFontFamily);
  const [responseFont, setResponseFont] = useState<Appearance["responseFont"]>(() => getAppearance().responseFont);
  const [codeFontSize, setCodeFontSize] = useState<Appearance["codeFontSize"]>(() => getAppearance().codeFontSize);
  const [codeFont, setCodeFont] = useState(() => getAppearance().codeFont);
  const [showLineNumbers, setShowLineNumbers] = useState(() => getAppearance().showLineNumbers);
  const [systemFonts, setSystemFonts] = useState<string[]>([]);
  const [installedMonoFonts, setInstalledMonoFonts] = useState<string[]>([]);
  const [fontsLoading, setFontsLoading] = useState(true);
  useEffect(() => {
    const sync = () => {
      const next = getAppearance();
      setSize(next.textSize);
      setCustomDraft(String(next.textSize));
      if (textSizePresetFor(next.textSize) === null) setCustomOpen(true);
      setWidth(next.chatWidth);
      setCardSize(next.cardSize);
      setAnswers(next.answers);
      setUiFont(next.uiFont);
      setUiFontFamily(next.uiFontFamily);
      setResponseFont(next.responseFont);
      setCodeFontSize(next.codeFontSize);
      setCodeFont(next.codeFont);
      setShowLineNumbers(next.showLineNumbers);
      setMotion(next.motion);
    };
    window.addEventListener(APPEARANCE_EVENT, sync);
    return () => window.removeEventListener(APPEARANCE_EVENT, sync);
  }, []);
  const applyCustomSize = (px: number) => {
    const clamped = clampTextSize(px);
    setAppearance({ textSize: clamped });
    setSize(clamped);
    setCustomDraft(String(clamped));
  };
  const commitDraft = () => {
    const parsed = Number(customDraft.trim());
    if (Number.isFinite(parsed) && parsed > 0) applyCustomSize(parsed);
    else setCustomDraft(String(textSize));
  };
  const textSizeSegment: TextSizeSegment = customOpen || textSizePresetFor(textSize) === null ? "custom" : textSizePresetFor(textSize)!;
  useEffect(() => {
    let live = true;
    void Promise.all([loadSystemFonts(), loadMonospaceFonts()]).then(([allFonts, monoFonts]) => {
      if (!live) return;
      setSystemFonts(allFonts);
      setInstalledMonoFonts(monoFonts);
      setFontsLoading(false);
      // Bila daftar font OS berhasil dimuat dan font tersimpan tidak lagi ada di OS/bundel, jatuh kembali ke bawaan tanpa galat.
      const current = getAppearance();
      const bundledUi = getBundledFonts("ui").map((f) => f.family);
      const bundledCode = getBundledFonts("code").map((f) => f.family);
      const nextUiFamily = resolveAvailableFont(current.uiFontFamily, allFonts, bundledUi);
      const nextCodeFont = resolveAvailableFont(current.codeFont, monoFonts.length > 0 ? monoFonts : allFonts, bundledCode);
      if (nextUiFamily !== current.uiFontFamily || nextCodeFont !== current.codeFont) {
        setAppearance({ uiFontFamily: nextUiFamily, codeFont: nextCodeFont });
        setUiFontFamily(nextUiFamily);
        setCodeFont(nextCodeFont);
      }
    });
    return () => {
      live = false;
    };
  }, []);
  const uiFontOptions = useMemo<FontOption[]>(() => {
    const options: FontOption[] = UI_FONT_OPTIONS.map((opt) => ({
      value: `preset:${opt.value}`,
      label: opt.label,
      fontFamily: opt.fontFamily,
      group: "Presets",
    }));
    const seen = new Set<string>(["inter", "source serif 4"]);
    if (uiFontFamily.toLowerCase() !== "geist") seen.add("geist");
    for (const bundled of getBundledFonts("ui")) {
      const key = bundled.family.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      options.push({
        value: `family:${bundled.family}`,
        label: bundled.label,
        fontFamily: `${codeFontCss(bundled.family)}, ${DEFAULT_SANS_FALLBACK}`,
        group: "Bundled",
      });
    }
    for (const name of systemFonts) {
      if (seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      options.push({
        value: `family:${name}`,
        label: name,
        fontFamily: `${codeFontCss(name)}, ${DEFAULT_SANS_FALLBACK}`,
        group: "System",
      });
    }
    if (uiFontFamily && !seen.has(uiFontFamily.toLowerCase())) {
      options.push({
        value: `family:${uiFontFamily}`,
        label: uiFontFamily,
        fontFamily: `${codeFontCss(uiFontFamily)}, ${DEFAULT_SANS_FALLBACK}`,
        group: "System",
      });
    }
    return options;
  }, [systemFonts, uiFontFamily]);
  const uiFontSelectValue = uiFontFamily ? `family:${uiFontFamily}` : `preset:${uiFont}`;
  const codeFontOptions = useMemo<FontOption[]>(() => {
    const options: FontOption[] = [{ value: "", label: "Default (JetBrains Mono)", fontFamily: "var(--font-mono)", group: "Presets" }];
    const seen = new Set<string>(["jetbrains mono"]);
    for (const bundled of getBundledFonts("code")) {
      const key = bundled.family.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      options.push({ value: bundled.family, label: bundled.label, fontFamily: `${codeFontCss(bundled.family)}, var(--font-mono)`, group: "Bundled" });
    }
    for (const name of installedMonoFonts) {
      if (seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      options.push({ value: name, label: name, fontFamily: `${codeFontCss(name)}, var(--font-mono)`, group: "System" });
    }
    // Tanpa API/IPC (daftar kosong), nilai tersimpan tetap tampil sebagai pilihan terpilih.
    if (codeFont && !seen.has(codeFont.toLowerCase())) {
      options.push({ value: codeFont, label: codeFont, fontFamily: `${codeFontCss(codeFont)}, var(--font-mono)`, group: "System" });
    }
    return options;
  }, [installedMonoFonts, codeFont]);
  const [motion, setMotion] = useState<Appearance["motion"]>(() => getAppearance().motion);

  return (
    <div>
      <PaneHeading>General</PaneHeading>
      <PaneCard>
        <Row label="Theme">
          <span data-testid="theme-icon" aria-hidden="true" className="flex text-muted-foreground">
            {THEME_OPTIONS.find((option) => option.value === theme)?.icon}
          </span>
          <Select
            aria-label="Theme"
            className={SELECT_CLASS}
            value={theme}
            options={[...THEME_OPTIONS]}
            onValueChange={(choice) => {
              const next = choice as ThemeChoice;
              setThemeChoice(next);
              setTheme(next);
            }}
          />
        </Row>
        <Row label="Interface font" description="Sidebar, menus, Settings and the composer.">
          <FontAutocomplete
            aria-label="Interface font"
            className={`${SELECT_CLASS} w-72`}
            searchPlaceholder="Search fonts…"
            value={uiFontSelectValue}
            options={uiFontOptions}
            loading={fontsLoading}
            onValueChange={(next) => {
              if (next.startsWith("family:")) {
                const family = next.slice("family:".length);
                const valid = CODE_FONT_PATTERN.test(family) ? family : "";
                setAppearance({ uiFont: "default", uiFontFamily: valid });
                setUiFont("default");
                setUiFontFamily(valid);
                return;
              }
              const preset = next.slice("preset:".length) as Appearance["uiFont"];
              setAppearance({ uiFont: preset, uiFontFamily: "" });
              setUiFont(preset);
              setUiFontFamily("");
            }}
          />
        </Row>
        {hasUiZoom() && (
          <Row label="UI zoom" description="Everything in the window. Also Ctrl with plus, minus, or 0 to reset.">
            <div className="flex items-center gap-1.5">
              <IconButton label="Zoom out" size={28} variant="plain" disabled={zoom <= UI_ZOOM_MIN} onClick={() => setUiZoom(zoom - UI_ZOOM_STEP)}>
                <Minus aria-hidden="true" />
              </IconButton>
              <span className="w-13 text-center text-footnote tabular-nums">{zoomPercent(zoom)}%</span>
              <IconButton label="Zoom in" size={28} variant="plain" disabled={zoom >= UI_ZOOM_MAX} onClick={() => setUiZoom(zoom + UI_ZOOM_STEP)}>
                <Plus aria-hidden="true" />
              </IconButton>
              <Button variant="secondary" size={24} disabled={zoom === 0} onClick={() => setUiZoom(0)}>
                Reset
              </Button>
            </div>
          </Row>
        )}
        <Row label="Response font" description="How answers are set.">
          <Select
            aria-label="Response font"
            className={SELECT_CLASS}
            value={responseFont}
            options={[...RESPONSE_FONT_OPTIONS]}
            onValueChange={(next) => {
              const value = next as Appearance["responseFont"];
              setAppearance({ responseFont: value });
              setResponseFont(value);
            }}
          />
        </Row>
        <Row label="Transcript text size" description={`Answers, your messages and the composer (${TEXT_SIZE_MIN}–${TEXT_SIZE_MAX} px). Hold Ctrl and scroll to adjust by 1 px.`}>
          <div className="flex flex-col items-end gap-1.5">
            <Select
              aria-label="Transcript text size"
              className={SELECT_CLASS}
              value={textSizeSegment}
              options={[...TEXT_SIZE_OPTIONS]}
              onValueChange={(choice) => {
                const next = choice as TextSizeSegment;
                if (next === "custom") {
                  setCustomOpen(true);
                  setCustomDraft(String(textSize));
                  return;
                }
                const px = TEXT_SIZE_PRESETS[next];
                setCustomOpen(false);
                setAppearance({ textSize: px });
                setSize(px);
                setCustomDraft(String(px));
              }}
            />
            {textSizeSegment === "custom" ? (
              <div className="flex items-center gap-1.5">
                <IconButton
                  label="Decrease transcript text size"
                  variant="secondary"
                  size={28}
                  disabled={textSize <= TEXT_SIZE_MIN}
                  onClick={() => applyCustomSize(textSize - 1)}
                >
                  <Minus aria-hidden="true" />
                </IconButton>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    inputMode="numeric"
                    min={TEXT_SIZE_MIN}
                    max={TEXT_SIZE_MAX}
                    step={1}
                    aria-label="Custom transcript text size"
                    value={customDraft}
                    onChange={(event) => {
                      const raw = event.target.value;
                      setCustomDraft(raw);
                      const parsed = Number(raw);
                      if (raw.trim() !== "" && Number.isInteger(parsed) && parsed >= TEXT_SIZE_MIN && parsed <= TEXT_SIZE_MAX) {
                        setAppearance({ textSize: parsed });
                        setSize(parsed);
                      }
                    }}
                    onBlur={commitDraft}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        commitDraft();
                      }
                    }}
                    className="h-7 w-14 rounded-control border-[0.5px] border-(--border-strong) bg-background px-1.5 text-center text-footnote tabular-nums text-foreground outline-none"
                  />
                  <span className="text-footnote text-muted-foreground">px</span>
                </div>
                <IconButton
                  label="Increase transcript text size"
                  variant="secondary"
                  size={28}
                  disabled={textSize >= TEXT_SIZE_MAX}
                  onClick={() => applyCustomSize(textSize + 1)}
                >
                  <Plus aria-hidden="true" />
                </IconButton>
              </div>
            ) : null}
          </div>
        </Row>
        <Row label="Transcript width" description="Message column, dock and composer: 672, 768 or 896 px.">
          <Select
            aria-label="Transcript width"
            className={SELECT_CLASS}
            value={chatWidth}
            options={[...CHAT_WIDTH_OPTIONS]}
            onValueChange={(choice) => {
              const next = choice as Appearance["chatWidth"];
              setAppearance({ chatWidth: next });
              setWidth(next);
            }}
          />
        </Row>
        <Row label="Answers" description="Bubble puts each answer in a box, like your own messages.">
          <Select
            aria-label="Answers"
            className={SELECT_CLASS}
            value={answers}
            options={[...ANSWER_OPTIONS]}
            onValueChange={(choice) => {
              const next = choice as Appearance["answers"];
              setAppearance({ answers: next });
              setAnswers(next);
            }}
          />
        </Row>
        <AnswersExample />
        <Row label="Card size" description="Size of cards in chat. Code blocks follow Code font size.">
          <Select
            aria-label="Card size"
            className={SELECT_CLASS}
            value={cardSize}
            options={[...CARD_SIZE_OPTIONS]}
            onValueChange={(choice) => {
              const next = choice as Appearance["cardSize"];
              setAppearance({ cardSize: next });
              setCardSize(next);
            }}
          />
        </Row>
        <Row label="Team and bot size in the sidebar" description="Opens in Settings › Sidebar" onClick={() => void navigate({ to: "/settings", search: { section: "sidebar", page: "size" } })}>
          <ChevronRight aria-hidden="true" className="icon-sm text-muted-foreground" />
        </Row>
        <Row label="Motion" description="System follows your operating system.">
          <Select
            aria-label="Motion"
            className={SELECT_CLASS}
            value={motion}
            options={[...MOTION_OPTIONS]}
            onValueChange={(choice) => {
              const next = choice as Appearance["motion"];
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
        <Row label="Code font" description="Bundled and installed monospace fonts.">
          <FontAutocomplete
            aria-label="Code font"
            className={`${SELECT_CLASS} w-72`}
            searchPlaceholder="Search monospace fonts…"
            previewSample="const fn = (x: number) => x !== 0;"
            value={codeFont}
            options={codeFontOptions}
            loading={fontsLoading}
            onValueChange={(value) => {
              const valid = CODE_FONT_PATTERN.test(value) ? value : "";
              setCodeFont(valid);
              setAppearance({ codeFont: valid });
            }}
          />
        </Row>
        <Row label="Code font size" description="Applies to open files, diffs, code blocks, command output, and the terminal.">
          <Select
            aria-label="Code font size"
            className={SELECT_CLASS}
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
