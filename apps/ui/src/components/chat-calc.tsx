import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import katex from "katex";
import { RotateCcw } from "lucide-react";
import { CalcScenarioTable, CalcScenarioTabs, CalcToolbar } from "@/components/chat-calc-tools";
import { IconButton } from "@/components/icon-button";
import { useI18n } from "@/lib/i18n";
import { CalcContext, useCalc, type CalcContextValue, type CalcScenarioView } from "@/lib/calc/context";
import { MAX_SERIES } from "@/lib/calc/functions";
import { substitutionLatex } from "@/lib/calc/substitution";
import {
  compileModel,
  defaultInputs,
  evaluateModel,
  scenarioInputs,
  setInputSeries,
  setInputUnit,
  setInputValue,
  unitChoices,
} from "@/lib/calc/engine";
import { valueText } from "@/lib/calc/display";
import { isIncompleteCalcInput, parseCalcInput, sanitizeCalcInput } from "@/lib/calc/format";
import { extractCalcFence, latexVariableIds, parseCalcModel, resolveValueId } from "@/lib/calc/parse";
import { hasCalcMarkup, type CalcStatus } from "@/lib/calc/tokens";
import type { CalcInputs, CalcModel } from "@/lib/calc/types";
import { cn } from "@/lib/utils";
import { NativeSelect, UnstyledButton } from "@/components/ui/unstyled";

/**
 * Rumus interaktif (Phase 309). `ChatCalcScope` memegang model + masukan satu jawaban; `InteractiveEquation` menampilkan
 * rumus KaTeX dengan variabel yang bisa diklik (atau dipilih lewat chip yang bisa difokus), dan `BoundValue` memperbarui
 * angka di kalimat. Perhitungan murni di klien lewat `safe-math`; tidak ada panggilan jaringan.
 */

/** Tab skenario maksimum (awal + skenario model + buatan pengguna). */
const MAX_SCENARIO_TABS = 6;

type Workspace = {
  /** Isi blok calc yang memiliki ruang kerja ini; blok berubah (mis. regenerasi) = ruang kerja dibuang. */
  fence: string;
  /** Skenario aktif. */
  index: number;
  /** Masukan yang diubah pengguna per indeks skenario (belum diubah = nilai dari model). */
  overrides: Record<number, CalcInputs>;
  customCount: number;
};

export function ChatCalcScope({
  text,
  streaming,
  children,
}: {
  /** Seluruh teks markdown jawaban ini (semua segmen), tempat blok ```calc berada. */
  text: string;
  streaming: boolean;
  children: ReactNode;
}) {
  const fence = useMemo(() => (text.includes("```calc") ? extractCalcFence(text) : null), [text]);
  const parsed = useMemo(() => (fence === null ? null : parseCalcModel("```calc\n" + fence + "\n```")), [fence]);
  const model = parsed?.ok ? parsed.model : null;
  const compiled = useMemo(() => {
    if (!model) return null;
    const result = compileModel(model);
    return result.ok ? result.compiled : null;
  }, [model]);
  // Ruang kerja pengguna untuk satu blok: skenario aktif, perubahan per skenario (indeks), dan jumlah skenario buatan sendiri.
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const active = workspace && workspace.fence === fence ? workspace : null;
  const baseInputs = useMemo(() => (compiled ? defaultInputs(compiled.model) : {}), [compiled]);
  // Skenario dari model (indeks 1..n) lalu skenario buatan pengguna; indeks 0 = nilai awal model.
  const scenarioBases = useMemo(
    () => [baseInputs, ...(model?.scenarios ?? []).map((scenario) => scenarioInputs(baseInputs, scenario))],
    [baseInputs, model],
  );
  const customCount = active?.customCount ?? 0;
  const scenarioInputsList = useMemo(
    () =>
      Array.from({ length: scenarioBases.length + customCount }, (_, index) => active?.overrides[index] ?? scenarioBases[index] ?? baseInputs),
    [active, baseInputs, customCount, scenarioBases],
  );
  const scenarioResultsList = useMemo(
    () => (compiled ? scenarioInputsList.map((item) => evaluateModel(compiled, item)) : []),
    [compiled, scenarioInputsList],
  );
  const activeIndex = Math.min(active?.index ?? 0, scenarioInputsList.length - 1);
  const inputs = scenarioInputsList[activeIndex] ?? baseInputs;
  const results = useMemo(() => scenarioResultsList[activeIndex] ?? {}, [activeIndex, scenarioResultsList]);
  const scenarios = useMemo<CalcScenarioView[]>(
    () =>
      scenarioInputsList.map((item, index) => ({
        key: index === 0 ? "base" : (model?.scenarios?.[index - 1]?.id ?? `custom-${index}`),
        label: index === 0 ? null : (model?.scenarios?.[index - 1]?.label ?? null),
        custom: index >= scenarioBases.length,
        inputs: item,
        results: scenarioResultsList[index] ?? {},
      })),
    [model, scenarioBases.length, scenarioInputsList, scenarioResultsList],
  );
  const dirty = active !== null && (customCount > 0 || Object.keys(active.overrides).length > 0);
  const status: CalcStatus = compiled ? "ready" : streaming ? "pending" : "unavailable";

  // Semua perubahan masukan berlaku pada skenario aktif.
  const editActive = useCallback(
    (change: (current: CalcInputs) => CalcInputs) => {
      if (fence === null) return;
      setWorkspace((current) => {
        const base: Workspace = current?.fence === fence ? current : { fence, index: 0, overrides: {}, customCount: 0 };
        const index = Math.min(base.index, scenarioBases.length + base.customCount - 1);
        const from = base.overrides[index] ?? scenarioBases[index] ?? baseInputs;
        return { ...base, index, overrides: { ...base.overrides, [index]: change(from) } };
      });
    },
    [baseInputs, fence, scenarioBases],
  );
  const setValue = useCallback((id: string, next: number | null) => editActive((current) => setInputValue(current, id, next)), [editActive]);
  const setUnit = useCallback(
    (id: string, symbol: string) => {
      if (compiled) editActive((current) => setInputUnit(compiled.model, current, id, symbol));
    },
    [compiled, editActive],
  );
  const setSeries = useCallback(
    (id: string, next: Array<number | null>) => editActive((current) => setInputSeries(current, id, next)),
    [editActive],
  );
  const reset = useCallback(() => setWorkspace(null), []);
  const selectScenario = useCallback(
    (index: number) => {
      if (fence === null) return;
      setWorkspace((current) => {
        const base: Workspace = current?.fence === fence ? current : { fence, index: 0, overrides: {}, customCount: 0 };
        return index >= 0 && index < scenarioBases.length + base.customCount ? { ...base, index } : base;
      });
    },
    [fence, scenarioBases.length],
  );
  const addScenario = useCallback(() => {
    if (fence === null) return;
    setWorkspace((current) => {
      const base: Workspace = current?.fence === fence ? current : { fence, index: 0, overrides: {}, customCount: 0 };
      if (scenarioBases.length + base.customCount >= MAX_SCENARIO_TABS) return base;
      const from = base.overrides[base.index] ?? scenarioBases[base.index] ?? baseInputs;
      const created = scenarioBases.length + base.customCount;
      return { ...base, index: created, customCount: base.customCount + 1, overrides: { ...base.overrides, [created]: from } };
    });
  }, [baseInputs, fence, scenarioBases]);
  const removeScenario = useCallback(
    (index: number) => {
      setWorkspace((current) => {
        if (!current || current.fence !== fence || index < scenarioBases.length || index >= scenarioBases.length + current.customCount) return current;
        // Skenario buatan setelahnya bergeser satu tempat ke depan.
        const overrides: Record<number, CalcInputs> = {};
        for (const [key, value] of Object.entries(current.overrides)) {
          const position = Number(key);
          if (position < index) overrides[position] = value;
          else if (position > index) overrides[position - 1] = value;
        }
        return { ...current, index: 0, overrides, customCount: current.customCount - 1 };
      });
    },
    [fence, scenarioBases.length],
  );

  const value = useMemo<CalcContextValue>(
    () => ({
      status,
      model,
      compiled,
      inputs,
      results,
      dirty,
      setValue,
      setUnit,
      setSeries,
      reset,
      scenarios,
      activeScenario: activeIndex,
      selectScenario,
      addScenario,
      removeScenario,
    }),
    [status, model, compiled, inputs, results, dirty, setValue, setUnit, setSeries, reset, scenarios, activeIndex, selectScenario, addScenario, removeScenario],
  );
  // Jawaban tanpa penanda rumus tidak membutuhkan konteks sama sekali.
  if (!hasCalcMarkup(text)) return <>{children}</>;
  return <CalcContext.Provider value={value}>{children}</CalcContext.Provider>;
}

/**
 * Angka terikat di kalimat: ikut berubah saat pengguna mengganti nilai pada rumus. `fallback` = teks cadangan dari token
 * `[[val:id|nilai]]`, ditampilkan selama model belum siap atau bila model tidak tersedia (angka tidak pernah hilang).
 */
export function BoundValue({ id, fallback = "" }: { id: string; fallback?: string }) {
  const calc = useCalc();
  const { t } = useI18n();
  if (!calc) return fallback ? <>{fallback}</> : null;
  if (!calc.model || !calc.compiled) {
    if (fallback) return <>{fallback}</>;
    return calc.status === "pending" ? <span className="text-muted-foreground">…</span> : null;
  }
  // Prosa ditulis untuk skenario Awal (indeks 0): berpindah tab skenario hanya mengubah kartu, bukan angka di kalimat.
  const baseView = calc.scenarios[0];
  const results = baseView?.results ?? calc.results;
  const inputs = baseView?.inputs ?? calc.inputs;
  // Id sinonim yang ditulis model (mis. `pinjaman` untuk `p_pokok`) dipetakan server lewat `model.aliases`.
  const resolvedId = resolveValueId(calc.model, id);
  const result = results[resolvedId];
  // id tidak ada di model (model salah menulis token): pakai teks cadangan; tanpa itu tampilkan penanda, bukan lubang senyap.
  if (!result) {
    return fallback ? <>{fallback}</> : <span className="text-muted-foreground" data-calc-value-missing={id}>—</span>;
  }
  return (
    <span
      data-calc-value={resolvedId}
      title={t("bot.calcBoundHint")}
      className={cn(
        "rounded-sm bg-accent/10 px-1 font-semibold tabular-nums",
        result.status !== "ok" && "text-muted-foreground",
      )}
    >
      {valueText(calc.model, resolvedId, inputs, result)}
    </span>
  );
}

const VAR_REF = /@\{([a-z][a-z0-9_]{0,23})\}/g;

function renderEquationHtml(latex: string, model: CalcModel): string {
  const symbols = new Map(model.variables.map((variable) => [variable.id, variable.symbol]));
  const injected = latex.replace(VAR_REF, (_, id: string) => `\\htmlData{var=${id}}{${symbols.get(id) ?? id}}`);
  try {
    return katex.renderToString(injected, {
    displayMode: true,
    throwOnError: true,
    // Hanya \htmlData yang kami suntikkan sendiri; latex dari model sudah ditolak bila memuat perintah html/href/url.
    trust: (context) => context.command === "\\htmlData",
    strict: "ignore",
    maxSize: 20,
    maxExpand: 200,
    });
  } catch {
    // latex rusak (mis. backslash model tidak di-escape): tanpa rumus gambar; chip variabel tetap bisa dipakai.
    return "";
  }
}

/** Baris substitusi angka hidup di bawah rumus (KaTeX tanpa penanda variabel); selalu mengikuti masukan terkini. */
function renderSubstitutionHtml(latex: string): string {
  try {
    return katex.renderToString(latex, { displayMode: true, throwOnError: true, trust: false, strict: "ignore", maxSize: 20, maxExpand: 200 });
  } catch {
    return "";
  }
}

/** Satu persamaan sebagai kartu mandiri (kompatibel dengan token lama `[[calc:id]]`). */
export function InteractiveEquation({ id }: { id: string }) {
  return <InteractiveSolution ids={[id]} />;
}

/**
 * Kartu solusi bertahap (Calc v2, Gerbang 3): satu atau beberapa persamaan berurutan (`[[calc:e1,e2,e3]]`) dalam SATU kartu.
 * Tiap langkah menampilkan rumus dengan variabel yang bisa diklik dan baris substitusi angka hidup; chip variabel digabung
 * dan editor nilai dipakai bersama. Hasil dan angka terikat ikut berubah saat masukan diubah.
 */
export function InteractiveSolution({ ids }: { ids: string[] }) {
  const calc = useCalc();
  const { t } = useI18n();
  const regionId = useId();
  const [selected, setSelected] = useState<string | null>(null);
  const rootRef = useRef<HTMLElement>(null);
  const model = calc?.model ?? null;
  const equations = useMemo(
    () => (model ? ids.flatMap((id) => model.equations.filter((item) => item.id === id)) : []),
    [ids, model],
  );
  const formulas = useMemo(
    () => (model ? equations.map((equation) => renderEquationHtml(equation.latex, model)) : []),
    [equations, model],
  );
  const substitutions = useMemo(
    () =>
      model && calc
        ? equations.map((equation) => {
            const latex = substitutionLatex(equation, model, calc.inputs, calc.results);
            return latex ? renderSubstitutionHtml(latex) : "";
          })
        : [],
    [equations, model, calc],
  );

  // Tandai variabel terpilih dan variabel hasil (tidak bisa diubah) di dalam HTML KaTeX (DOM hasil dangerouslySetInnerHTML).
  const derivedIds = calc?.compiled?.derived;
  useEffect(() => {
    rootRef.current?.querySelectorAll<HTMLElement>("[data-var]").forEach((element) => {
      const variableId = element.dataset.var ?? "";
      if (variableId === selected) element.setAttribute("data-selected", "");
      else element.removeAttribute("data-selected");
      if (derivedIds?.has(variableId)) element.setAttribute("data-derived", "");
      else element.removeAttribute("data-derived");
    });
  }, [selected, formulas, derivedIds]);

  if (!calc) return null;
  if (!calc.model || !calc.compiled || equations.length === 0) {
    return calc.status === "pending" ? (
      <div aria-hidden="true" className="my-3 h-14 animate-pulse rounded-xl bg-surface-2/60" />
    ) : null;
  }
  const currentModel = calc.model;
  const variableIds = [...new Set(equations.flatMap((equation) => latexVariableIds(equation.latex)))];
  const variables = variableIds.flatMap((variableId) => {
    const variable = currentModel.variables.find((item) => item.id === variableId);
    return variable ? [variable] : [];
  });
  const selectedVariable = variables.find((variable) => variable.id === selected) ?? null;
  const derived = calc.compiled.derived;
  const targetIds = equations.map((equation) => equation.target);

  return (
    <section
      ref={rootRef}
      data-calc-equation={equations.map((equation) => equation.id).join(",")}
      aria-label={t("bot.calcRegion")}
      className="calc-eq my-3"
      onClick={(event) => {
        const target = (event.target as HTMLElement).closest<HTMLElement>("[data-var]");
        const variableId = target?.dataset.var;
        // Variabel hasil dihitung dari rumus; tidak bisa dipilih untuk diubah.
        if (variableId && !derived.has(variableId))
          setSelected((current) => (current === variableId ? null : variableId));
      }}
    >
      <CalcScenarioTabs />
      {equations.map((equation, index) => (
        <div key={equation.id} data-calc-step={index + 1} className={cn(equations.length > 1 && "calc-step")}>
          {equations.length > 1 && (
            <span aria-hidden="true" className="calc-step-number">
              {index + 1}
            </span>
          )}
          {formulas[index] && (
            <div
              className="calc-formula"
              // KaTeX menghasilkan HTML dari latex yang sudah divalidasi; hanya \htmlData sendiri yang dipercaya.
              dangerouslySetInnerHTML={{ __html: formulas[index] }}
            />
          )}
          {substitutions[index] && (
            <div
              className="calc-substitution"
              aria-label={t("bot.calcSubstitution")}
              dangerouslySetInnerHTML={{ __html: substitutions[index] }}
            />
          )}
        </div>
      ))}
      <ul className="mt-4 flex flex-wrap gap-1.5 p-0" style={{ listStyle: "none" }} aria-label={t("bot.calcVariables")}>
        {variables.map((variable) => {
          const result = calc.results[variable.id];
          const isDerived = derived.has(variable.id);
          const content = (
            <>
              <span className="text-muted-foreground">{variable.label || variable.id}</span>
              <span className={cn("tabular-nums", result?.status !== "ok" && "text-muted-foreground")}>
                = {valueText(currentModel, variable.id, calc.inputs, result)}
              </span>
            </>
          );
          return (
            <li key={variable.id} style={{ listStyle: "none", margin: 0 }}>
              {isDerived ? (
                // Hasil hitungan: hanya ditampilkan, tidak bisa diklik/diubah.
                <span className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-accent/40 bg-accent/10 px-2.5 text-footnote font-semibold">
                  {content}
                </span>
              ) : (
                <UnstyledButton
                  type="button"
                  aria-pressed={selected === variable.id}
                  aria-controls={regionId}
                  onClick={() => setSelected((current) => (current === variable.id ? null : variable.id))}
                  className={cn(
                    "inline-flex min-h-8 items-center gap-1 rounded-lg border bg-surface px-2.5 text-footnote transition-colors",
                    "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent/50",
                    selected === variable.id ? "border-accent/60 bg-accent/5" : "border-border",
                  )}
                >
                  {content}
                </UnstyledButton>
              )}
            </li>
          );
        })}
      </ul>
      <CalcScenarioTable resultIds={targetIds} />
      <CalcToolbar targetIds={targetIds} onApplied={() => setSelected(null)} />
      <div id={regionId} aria-live="polite">
        {selectedVariable && <VariableEditor key={`${selectedVariable.id}:${calc.activeScenario}`} variableId={selectedVariable.id} />}
        {variables.some((variable) => calc.results[variable.id]?.status === "error") && (
          <p role="alert" className="mt-2 text-footnote text-destructive-text">
            {t("bot.calcError")}
          </p>
        )}
        {variables.some((variable) => calc.results[variable.id]?.status === "missing") && !selectedVariable && (
          <p className="mt-2 text-footnote text-muted-foreground">{t("bot.calcFillHint")}</p>
        )}
      </div>
    </section>
  );
}

/** Editor nilai variabel MASUKAN (variabel hasil tidak bisa diubah). Ikon reset di kiri kolom isian muncul setelah ada perubahan. */
function VariableEditor({ variableId }: { variableId: string }) {
  const calc = useCalc();
  if (calc?.model?.variables.find((item) => item.id === variableId)?.values) return <SeriesEditor variableId={variableId} />;
  return <ScalarEditor variableId={variableId} />;
}

/** Editor deret (Calc v2 2b): satu kolom per elemen; tambah/hapus elemen sampai 30 data, sel kosong = belum terisi. */
function SeriesEditor({ variableId }: { variableId: string }) {
  const calc = useCalc();
  const { t } = useI18n();
  const variable = calc?.model?.variables.find((item) => item.id === variableId);
  const input = calc?.inputs[variableId];
  const unit = input?.unit;
  const cells = input?.values;
  const [texts, setTexts] = useState<string[]>(() => (cells ?? []).map((cell) => (cell === null ? "" : formatEditable(cell))));
  const [invalidIndex, setInvalidIndex] = useState<number | null>(null);
  // Ganti satuan mengonversi seluruh elemen di engine; kolom teks mengikuti nilai baru.
  useEffect(() => {
    setTexts((calc?.inputs[variableId]?.values ?? []).map((cell) => (cell === null ? "" : formatEditable(cell))));
    setInvalidIndex(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unit, variableId]);
  if (!calc || !variable || !input || !cells) return null;
  const choices = unitChoices(variable);

  const commit = (nextTexts: string[]) => {
    setTexts(nextTexts);
    let invalid: number | null = null;
    const parsed = nextTexts.map((text, index) => {
      if (isIncompleteCalcInput(text)) return null;
      const value = parseCalcInput(text);
      if (value === null && invalid === null) invalid = index;
      return value;
    });
    setInvalidIndex(invalid);
    calc.setSeries(variableId, parsed);
  };

  return (
    <div className="mt-2 space-y-2 rounded-lg border border-border p-2">
      <div className="flex flex-wrap items-center gap-2">
        {calc.dirty && (
          <IconButton
            label={t("bot.calcReset")}
            size="md"
            showTooltip
            onClick={() => {
              calc.reset();
              setTexts((variable.values ?? []).map((cell) => formatEditable(cell)));
              setInvalidIndex(null);
            }}
          >
            <RotateCcw aria-hidden="true" />
          </IconButton>
        )}
        <span className="text-footnote text-muted-foreground">
          {variable.label || variable.id} ({variable.shape ? `${variable.shape[0]}×${variable.shape[1]}` : texts.length})
        </span>
        {choices.length > 1 && (
          <NativeSelect
            aria-label={t("bot.calcUnit")}
            value={input.unit ?? choices[0]}
            onChange={(event) => calc.setUnit(variableId, event.target.value)}
            className="min-h-9 rounded-md border border-border bg-background px-2 text-body text-foreground focus-quiet outline-none transition-colors focus:border-accent"
          >
            {choices.map((choice) => (
              <option key={choice} value={choice}>
                {choice}
              </option>
            ))}
          </NativeSelect>
        )}
        {choices.length <= 1 && variable.unit && <span className="text-body text-muted-foreground">{variable.unit}</span>}
      </div>
      <div
        className={variable.shape ? "grid gap-1.5" : "flex flex-wrap gap-1.5"}
        style={variable.shape ? { gridTemplateColumns: `repeat(${variable.shape[1]}, minmax(0, 1fr))` } : undefined}
      >
        {texts.map((text, index) => (
          <label key={index} className={cn("flex flex-col gap-0.5 text-caption text-muted-foreground", !variable.shape && "w-24")}>
            <span className="tabular-nums">
              {variable.shape
                ? `${Math.floor(index / variable.shape[1]) + 1},${(index % variable.shape[1]) + 1}`
                : index + 1}
            </span>
            <input
              inputMode="text"
              autoComplete="off"
              value={text}
              aria-invalid={invalidIndex === index || undefined}
              aria-label={`${variable.label || variable.id} ${index + 1}`}
              onChange={(event) => commit(texts.map((current, i) => (i === index ? sanitizeCalcInput(event.target.value) : current)))}
              className={cn(
                "min-h-9 w-full rounded-md border border-border bg-background px-2 text-body tabular-nums text-foreground",
                "focus-quiet outline-none transition-colors focus:border-accent",
                invalidIndex === index && "border-destructive focus:border-destructive",
              )}
            />
          </label>
        ))}
      </div>
      <div className="flex items-center gap-2">
        {!variable.shape && (
        <>
        <UnstyledButton
          type="button"
          disabled={texts.length >= MAX_SERIES}
          onClick={() => commit([...texts, ""])}
          className="rounded-md border border-border px-2.5 py-1 text-footnote text-foreground transition-colors hover:bg-surface-2 disabled:opacity-40"
        >
          {t("bot.calcSeriesAdd")}
        </UnstyledButton>
        <UnstyledButton
          type="button"
          disabled={texts.length <= 1}
          onClick={() => commit(texts.slice(0, -1))}
          className="rounded-md border border-border px-2.5 py-1 text-footnote text-foreground transition-colors hover:bg-surface-2 disabled:opacity-40"
        >
          {t("bot.calcSeriesRemove")}
        </UnstyledButton>
        </>
        )}
        {invalidIndex !== null && (
          <p role="alert" className="text-footnote text-destructive-text">
            {t("bot.calcInvalidNumber")}
          </p>
        )}
      </div>
    </div>
  );
}

function ScalarEditor({ variableId }: { variableId: string }) {
  const calc = useCalc();
  const { t } = useI18n();
  const inputRef = useRef<HTMLInputElement>(null);
  const variable = calc?.model?.variables.find((item) => item.id === variableId);
  const input = calc?.inputs[variableId];
  const [text, setText] = useState(() => (input?.value === null || input?.value === undefined ? "" : formatEditable(input.value)));
  const [invalid, setInvalid] = useState(false);
  useEffect(() => {
    inputRef.current?.focus();
  }, []);
  // Ganti satuan mengonversi angka di engine; kolom teks mengikuti nilai baru.
  const unit = input?.unit;
  useEffect(() => {
    const value = calc?.inputs[variableId]?.value;
    setText(value === null || value === undefined ? "" : formatEditable(value));
    setInvalid(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unit, variableId]);
  if (!calc || !variable || !input) return null;
  const choices = unitChoices(variable);

  return (
    <div className="mt-2 flex flex-wrap items-end gap-2 rounded-lg border border-border p-2">
      {calc.dirty && (
        <IconButton
          label={t("bot.calcReset")}
          size="md"
          showTooltip
          onClick={() => {
            // Reset kembali ke nilai & satuan awal model; sinkronkan kolom isian dengan nilai awal variabel ini.
            calc.reset();
            setText(variable.value === null ? "" : formatEditable(variable.value));
            setInvalid(false);
          }}
        >
          <RotateCcw aria-hidden="true" />
        </IconButton>
      )}
      <label className="flex min-w-0 flex-1 flex-col gap-1 text-footnote text-muted-foreground">
        <span className="truncate">{variable.label || variable.id}</span>
        <input
          ref={inputRef}
          inputMode="text"
          autoComplete="off"
          value={text}
          aria-invalid={invalid || undefined}
          onChange={(event) => {
            const next = sanitizeCalcInput(event.target.value);
            setText(next);
            // "", "-", "." dan "-." sedang diketik: kosongkan nilai tanpa menandai salah.
            if (isIncompleteCalcInput(next)) {
              setInvalid(false);
              calc.setValue(variableId, null);
              return;
            }
            const parsed = parseCalcInput(next);
            setInvalid(parsed === null);
            if (parsed !== null) calc.setValue(variableId, parsed);
          }}
          className={cn(
            "min-h-9 rounded-md border border-border bg-background px-2 text-body tabular-nums text-foreground",
            // Tanpa cahaya/ring: fokus ditandai perubahan warna border saja.
            "focus-quiet outline-none transition-colors focus:border-accent",
            invalid && "border-destructive focus:border-destructive",
          )}
        />
      </label>
      {choices.length > 1 ? (
        <label className="flex flex-col gap-1 text-footnote text-muted-foreground">
          <span>{t("bot.calcUnit")}</span>
          <NativeSelect
            value={input.unit ?? choices[0]}
            onChange={(event) => {
              calc.setUnit(variableId, event.target.value);
              // Angka yang tampil dikonversi oleh engine; sinkronkan kolom teks dengan nilai baru.
              setInvalid(false);
            }}
            className="min-h-9 rounded-md border border-border bg-background px-2 text-body text-foreground focus-quiet outline-none transition-colors focus:border-accent"
          >
            {choices.map((choice) => (
              <option key={choice} value={choice}>
                {choice}
              </option>
            ))}
          </NativeSelect>
        </label>
      ) : (
        variable.unit && <span className="pb-2 text-body text-muted-foreground">{variable.unit}</span>
      )}
      {invalid && (
        <p role="alert" className="basis-full text-footnote text-destructive-text">
          {t("bot.calcInvalidNumber")}
        </p>
      )}
    </div>
  );
}

/** Angka untuk kolom edit: tanpa pemisah ribuan, koma desimal, presisi penuh yang wajar. */
function formatEditable(value: number): string {
  return String(Number(value.toPrecision(10)));
}
