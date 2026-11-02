import { useId, useMemo, useState } from "react";
import { Plus, Search, Target, X } from "lucide-react";
import { IconButton } from "@/components/icon-button";
import { useI18n, type Translate } from "@/lib/i18n";
import { useCalc, type CalcScenarioView } from "@/lib/calc/context";
import { valueText } from "@/lib/calc/display";
import { formatWithUnit, isIncompleteCalcInput, parseCalcInput, sanitizeCalcInput } from "@/lib/calc/format";
import { solvableInputs, solveForInput } from "@/lib/calc/solver";
import { cn } from "@/lib/utils";
import { NativeSelect, UnstyledButton } from "@/components/ui/unstyled";

/**
 * Alat bantu di kartu rumus (Calc v2 Gerbang 4): tab + tabel perbandingan skenario, dan solver balik "cari nilai".
 * Semua berjalan di klien di atas konteks `ChatCalcScope`; tidak ada panggilan jaringan.
 */

/** Nama tab: awal / nama dari model / "Skenario B, C, …" untuk buatan pengguna (huruf menurut urutan di antara skenario buatan). */
function scenarioLabel(views: CalcScenarioView[], index: number, t: Translate): string {
  const view = views[index];
  if (view.label) return view.label;
  if (!view.custom) return t("bot.calcScenarioBase");
  const ordinal = views.slice(0, index).filter((item) => item.custom).length;
  return t("bot.calcScenarioN", { letter: String.fromCharCode(66 + ordinal) });
}

const buttonClass = cn(
  "inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-footnote text-foreground transition-colors",
  "hover:border-accent/50 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent/50",
);

/** Tab skenario di atas kartu; hanya muncul bila ada lebih dari satu skenario. */
export function CalcScenarioTabs() {
  const calc = useCalc();
  const { t } = useI18n();
  if (!calc || calc.scenarios.length < 2) return null;
  return (
    <div className="mb-3 flex flex-wrap items-center gap-1.5">
      <div role="tablist" aria-label={t("bot.calcScenarios")} className="flex flex-wrap gap-1.5">
        {calc.scenarios.map((view, index) => (
          <UnstyledButton
            key={view.key}
            type="button"
            role="tab"
            aria-selected={calc.activeScenario === index}
            onClick={() => calc.selectScenario(index)}
            className={cn(
              buttonClass,
              calc.activeScenario === index && "border-accent/60 bg-accent/10 font-semibold",
            )}
          >
            {scenarioLabel(calc.scenarios, index, t)}
          </UnstyledButton>
        ))}
      </div>
      {calc.scenarios[calc.activeScenario]?.custom && (
        <IconButton label={t("bot.calcScenarioRemove")} size="md" showTooltip onClick={() => calc.removeScenario(calc.activeScenario)}>
          <X aria-hidden="true" />
        </IconButton>
      )}
    </div>
  );
}

/** Tabel perbandingan: masukan yang berbeda antar skenario + hasil kartu ini. */
export function CalcScenarioTable({ resultIds }: { resultIds: string[] }) {
  const calc = useCalc();
  const { t } = useI18n();
  const model = calc?.model ?? null;
  const views = useMemo(() => calc?.scenarios ?? [], [calc?.scenarios]);
  const rows = useMemo(() => {
    if (!model || views.length < 2) return [];
    const derived = new Set(model.equations.map((equation) => equation.target));
    const text = (view: CalcScenarioView, id: string) => valueText(model, id, view.inputs, view.results[id]);
    const changedInputs = model.variables
      .filter((variable) => !derived.has(variable.id) && views.some((view) => text(view, variable.id) !== text(views[0], variable.id)))
      .map((variable) => ({ id: variable.id, label: variable.label || variable.id, kind: "input" as const }));
    const results = resultIds.flatMap((id) => {
      const variable = model.variables.find((item) => item.id === id);
      return variable ? [{ id, label: variable.label || id, kind: "result" as const }] : [];
    });
    return [...changedInputs, ...results].map((row) => ({ ...row, cells: views.map((view) => text(view, row.id)) }));
  }, [model, resultIds, views]);
  if (!calc || views.length < 2 || rows.length === 0) return null;
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full border-collapse text-footnote">
        <caption className="sr-only">{t("bot.calcScenarioCompare")}</caption>
        <thead>
          <tr>
            <th scope="col" className="px-2 py-1.5 text-left font-normal text-muted-foreground" />
            {views.map((view, index) => (
              <th
                key={view.key}
                scope="col"
                className={cn(
                  "px-2 py-1.5 text-right font-semibold",
                  calc.activeScenario === index && "bg-accent/10",
                )}
              >
                {scenarioLabel(views, index, t)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className={cn("border-t border-border", row.kind === "result" && "font-semibold")}>
              <th scope="row" className="px-2 py-1.5 text-left font-normal text-muted-foreground">
                {row.label}
              </th>
              {row.cells.map((cell, index) => (
                <td key={views[index].key} className={cn("px-2 py-1.5 text-right tabular-nums", calc.activeScenario === index && "bg-accent/10")}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Tombol alat (cari nilai, bandingkan skenario) + panel solver. `targetIds` = variabel hasil yang tampil di kartu. */
export function CalcToolbar({ targetIds, onApplied }: { targetIds: string[]; onApplied: () => void }) {
  const calc = useCalc();
  const { t } = useI18n();
  const panelId = useId();
  const [open, setOpen] = useState(false);
  if (!calc?.model || !calc.compiled) return null;
  const solvable = targetIds.filter((id) => solvableInputs(calc.compiled!, id).length > 0);
  const canAdd = calc.scenarios.length < 6;
  if (solvable.length === 0 && !canAdd) return null;
  return (
    <div className="mt-3 flex flex-col gap-2">
      <div className="flex flex-wrap gap-1.5">
        {solvable.length > 0 && (
          <UnstyledButton type="button" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((value) => !value)} className={buttonClass}>
            <Target aria-hidden="true" className="size-3.5" />
            {t("bot.calcSolveOpen")}
          </UnstyledButton>
        )}
        {canAdd && (
          <UnstyledButton type="button" onClick={() => calc.addScenario()} className={buttonClass}>
            <Plus aria-hidden="true" className="size-3.5" />
            {t("bot.calcScenarioAdd")}
          </UnstyledButton>
        )}
      </div>
      <div id={panelId}>{open && solvable.length > 0 && <SolverPanel targetIds={solvable} onApplied={onApplied} />}</div>
    </div>
  );
}

type SolveMessage = { kind: "ok" | "error"; text: string };

function SolverPanel({ targetIds, onApplied }: { targetIds: string[]; onApplied: () => void }) {
  const calc = useCalc();
  const { t } = useI18n();
  const [targetId, setTargetId] = useState(targetIds[targetIds.length - 1]);
  const [inputId, setInputId] = useState<string | null>(null);
  const [goalText, setGoalText] = useState("");
  const [message, setMessage] = useState<SolveMessage | null>(null);
  if (!calc?.model || !calc.compiled) return null;
  const model = calc.model;
  const compiled = calc.compiled;
  const target = targetIds.includes(targetId) ? targetId : targetIds[targetIds.length - 1];
  const candidates = solvableInputs(compiled, target);
  const selectedInput = inputId && candidates.includes(inputId) ? inputId : candidates[0];
  const labelOf = (id: string) => model.variables.find((variable) => variable.id === id)?.label || id;
  const targetUnit = calc.inputs[target]?.unit ?? model.variables.find((variable) => variable.id === target)?.unit ?? null;

  const solve = () => {
    const parsed = isIncompleteCalcInput(goalText) ? null : parseCalcInput(goalText);
    if (parsed === null || !selectedInput) {
      setMessage({ kind: "error", text: t("bot.calcInvalidNumber") });
      return;
    }
    const outcome = solveForInput(compiled, calc.inputs, { inputId: selectedInput, targetId: target, goal: parsed });
    if (outcome.status === "ok") {
      calc.setValue(selectedInput, outcome.value);
      onApplied();
      const unit = calc.inputs[selectedInput]?.unit ?? null;
      setMessage({
        kind: "ok",
        text: t("bot.calcSolveDone", {
          input: labelOf(selectedInput),
          value: formatWithUnit(outcome.value, unit),
          target: labelOf(target),
          goal: formatWithUnit(parsed, targetUnit),
        }),
      });
      return;
    }
    setMessage({
      kind: "error",
      text: outcome.status === "missing" ? t("bot.calcSolveMissing") : t("bot.calcSolveNoRoot", { input: labelOf(selectedInput), target: labelOf(target) }),
    });
  };

  return (
    <form
      className="flex flex-wrap items-end gap-2 rounded-lg border border-border p-2"
      onSubmit={(event) => {
        event.preventDefault();
        solve();
      }}
    >
      {targetIds.length > 1 && (
        <label className="flex min-w-0 flex-col gap-1 text-footnote text-muted-foreground">
          <span>{t("bot.calcSolveTarget")}</span>
          <NativeSelect
            value={target}
            onChange={(event) => {
              setTargetId(event.target.value);
              setMessage(null);
            }}
            className="min-h-9 rounded-md border border-border bg-background px-2 text-body text-foreground focus-quiet outline-none transition-colors focus:border-accent"
          >
            {targetIds.map((id) => (
              <option key={id} value={id}>
                {labelOf(id)}
              </option>
            ))}
          </NativeSelect>
        </label>
      )}
      <label className="flex min-w-0 flex-col gap-1 text-footnote text-muted-foreground">
        <span className="truncate">{t("bot.calcSolveGoal", { target: labelOf(target) })}</span>
        <input
          inputMode="text"
          autoComplete="off"
          value={goalText}
          onChange={(event) => {
            setGoalText(sanitizeCalcInput(event.target.value));
            setMessage(null);
          }}
          className="min-h-9 w-36 rounded-md border border-border bg-background px-2 text-body tabular-nums text-foreground focus-quiet outline-none transition-colors focus:border-accent"
        />
      </label>
      {targetUnit && <span className="pb-2 text-body text-muted-foreground">{targetUnit}</span>}
      <label className="flex min-w-0 flex-col gap-1 text-footnote text-muted-foreground">
        <span>{t("bot.calcSolveInput")}</span>
        <NativeSelect
          value={selectedInput}
          onChange={(event) => {
            setInputId(event.target.value);
            setMessage(null);
          }}
          className="min-h-9 rounded-md border border-border bg-background px-2 text-body text-foreground focus-quiet outline-none transition-colors focus:border-accent"
        >
          {candidates.map((id) => (
            <option key={id} value={id}>
              {labelOf(id)}
            </option>
          ))}
        </NativeSelect>
      </label>
      <UnstyledButton type="submit" className={cn(buttonClass, "min-h-9 border-accent/50 bg-accent/10 font-semibold")}>
        <Search aria-hidden="true" className="size-3.5" />
        {t("bot.calcSolveRun")}
      </UnstyledButton>
      <p
        role={message?.kind === "error" ? "alert" : "status"}
        className={cn("basis-full text-footnote", message?.kind === "error" ? "text-destructive-text" : "text-muted-foreground")}
      >
        {message?.text}
      </p>
    </form>
  );
}
