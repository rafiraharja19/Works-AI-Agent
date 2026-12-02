import { useId, useMemo, useState } from "react";
import { Plus, Target, X } from "lucide-react";
import { IconButton } from "@/components/icon-button";
import { useCalc, type CalcScenarioView } from "@/lib/calc/context";
import { valueText } from "@/lib/calc/display";
import { formatWithUnit, isIncompleteCalcInput, parseCalcInput, sanitizeCalcInput } from "@/lib/calc/format";
import { solvableInputs, solveForInput } from "@/lib/calc/solver";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";

/**
 * Alat bantu di kartu rumus (Calc v2 Gerbang 4): tab + tabel perbandingan skenario, dan solver balik "cari nilai".
 * Semua berjalan di klien di atas konteks `ChatCalcScope`; tidak ada panggilan jaringan.
 */

/** Nama tab: awal / nama dari model / "Skenario B, C, …" untuk buatan pengguna (huruf menurut urutan di antara skenario buatan). */
function scenarioLabel(views: CalcScenarioView[], index: number): string {
  const view = views[index];
  if (view.label) return view.label;
  if (!view.custom) return "Original";
  const ordinal = views.slice(0, index).filter((item) => item.custom).length;
  return `Scenario ${String.fromCharCode(66 + ordinal)}`;
}

/** Tab skenario di atas kartu; hanya muncul bila ada lebih dari satu skenario. */
export function CalcScenarioTabs() {
  const calc = useCalc();
  if (!calc || calc.scenarios.length < 2) return null;
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2">
      <SegmentedControl
        label="Scenarios"
        value={String(calc.activeScenario)}
        options={calc.scenarios.map((view, index) => ({ value: String(index), label: scenarioLabel(calc.scenarios, index) }))}
        onChange={(next) => calc.selectScenario(Number(next))}
      />
      {calc.scenarios.length < 6 && (
        <IconButton label="Add scenario" size="md" showTooltip onClick={() => calc.addScenario()}>
          <Plus aria-hidden="true" />
        </IconButton>
      )}
      {calc.scenarios[calc.activeScenario]?.custom && (
        <IconButton label="Remove this scenario" size="md" showTooltip onClick={() => calc.removeScenario(calc.activeScenario)}>
          <X aria-hidden="true" />
        </IconButton>
      )}
    </div>
  );
}

/** Tabel perbandingan: masukan yang berbeda antar skenario + hasil kartu ini. */
export function CalcScenarioTable({ resultIds }: { resultIds: string[] }) {
  const calc = useCalc();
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
      <table className="w-full border-collapse text-control">
        <caption className="sr-only">Scenario comparison</caption>
        <thead>
          <tr>
            <th scope="col" className="border-t-[0.5px] border-border px-3.5 py-[7px]" />
            {views.map((view, index) => (
              <th
                key={view.key}
                scope="col"
                className={cn(
                  "whitespace-nowrap border-t-[0.5px] border-border px-3.5 py-[7px] text-right text-footnote font-semibold text-muted-foreground",
                  calc.activeScenario === index && "text-accent-link",
                )}
              >
                {scenarioLabel(views, index)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className={cn("border-t-[0.5px] border-border", row.kind === "result" && "font-semibold")}>
              <th scope="row" className="whitespace-nowrap px-3.5 py-[7px] text-left text-footnote font-normal text-muted-foreground">
                {row.label}
              </th>
              {row.cells.map((cell, index) => (
                <td key={views[index].key} className={cn("whitespace-nowrap px-3.5 py-[7px] text-right tabular-nums", calc.activeScenario === index && "bg-accent/12")}>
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
  const panelId = useId();
  const [open, setOpen] = useState(false);
  if (!calc?.model || !calc.compiled) return null;
  const solvable = targetIds.filter((id) => solvableInputs(calc.compiled!, id).length > 0);
  const canAdd = calc.scenarios.length < 6;
  if (solvable.length === 0 && !canAdd) return null;
  return (
    <div className="mt-2.5 flex flex-col">
      <div className="flex flex-wrap gap-2">
        {solvable.length > 0 && (
          <Button variant="secondary" size="sm" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((value) => !value)}>
            <Target aria-hidden="true" />
            Find a value
          </Button>
        )}
        {canAdd && (
          <Button variant="secondary" size="sm" onClick={() => calc.addScenario()}>
            <Plus aria-hidden="true" />
            Compare scenarios
          </Button>
        )}
      </div>
      <div id={panelId}>{open && solvable.length > 0 && <SolverPanel targetIds={solvable} onApplied={onApplied} />}</div>
    </div>
  );
}

type SolveMessage = { kind: "ok" | "error"; text: string };

function SolverPanel({ targetIds, onApplied }: { targetIds: string[]; onApplied: () => void }) {
  const calc = useCalc();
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
      setMessage({ kind: "error", text: "Enter a valid number." });
      return;
    }
    const outcome = solveForInput(compiled, calc.inputs, { inputId: selectedInput, targetId: target, goal: parsed });
    if (outcome.status === "ok") {
      calc.setValue(selectedInput, outcome.value);
      onApplied();
      const unit = calc.inputs[selectedInput]?.unit ?? null;
      setMessage({
        kind: "ok",
        text: `${labelOf(selectedInput)} set to ${formatWithUnit(outcome.value, unit)} so that ${labelOf(target)} = ${formatWithUnit(parsed, targetUnit)}.`,
      });
      return;
    }
    setMessage({
      kind: "error",
      text: outcome.status === "missing" ? "Fill in the other empty variables first." : `No value of ${labelOf(selectedInput)} near the current one makes ${labelOf(target)} reach that goal (the current value is not negative, so only 0 and above is searched). Try another goal or variable.`,
    });
  };

  return (
    <form
      className="mt-2.5 flex flex-wrap items-end gap-2 border-t-[0.5px] border-border pt-2.5"
      onSubmit={(event) => {
        event.preventDefault();
        solve();
      }}
    >
      {targetIds.length > 1 && (
        <label className="flex min-w-0 flex-col gap-1 text-footnote text-muted-foreground">
          <span>Result to reach</span>
          <Select
            aria-label="Result to reach"
            value={target}
            onValueChange={(next) => {
              setTargetId(next);
              setMessage(null);
            }}
            options={targetIds.map((id) => ({ value: id, label: labelOf(id) }))}
            className="min-w-24"
          />
        </label>
      )}
      <label className="flex min-w-0 flex-col gap-1 text-footnote text-muted-foreground">
        <span className="truncate">{`Goal for ${labelOf(target)}`}</span>
        <input
          inputMode="text"
          autoComplete="off"
          value={goalText}
          onChange={(event) => {
            setGoalText(sanitizeCalcInput(event.target.value));
            setMessage(null);
          }}
          className="h-8 w-36 rounded-control border border-emphasis bg-background px-2 text-body tabular-nums text-foreground outline-none transition-colors focus:border-accent"
        />
      </label>
      {targetUnit && <span className="pb-2 text-body text-muted-foreground">{targetUnit}</span>}
      <label className="flex min-w-0 flex-col gap-1 text-footnote text-muted-foreground">
        <span>Variable to change</span>
        <Select
          aria-label="Variable to change"
          value={selectedInput}
          onValueChange={(next) => {
            setInputId(next);
            setMessage(null);
          }}
          options={candidates.map((id) => ({ value: id, label: labelOf(id) }))}
          className="min-w-24"
        />
      </label>
      <Button type="submit" variant="primary" size="sm">
        Solve
      </Button>
      <p
        role={message?.kind === "error" ? "alert" : "status"}
        className={cn("basis-full text-footnote", message?.kind === "error" ? "text-destructive-text" : "text-muted-foreground")}
      >
        {message?.text}
      </p>
    </form>
  );
}
