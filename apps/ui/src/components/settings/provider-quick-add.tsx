import { useCallback, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { UnstyledButton } from "@/components/ui/unstyled";
import { Badge, inputClass } from "@/components/kit";
import { LocalModelCatalog, useLocalPullState } from "@/components/settings/local-model-catalog";
import { StartLocalButton } from "@/components/settings/start-local-button";
import { isRemoteBrowser } from "@/lib/api";
import { providersApi, type LocalCatalogModel, type ProbeCatalogEntry, type Provider, type ProviderPreset } from "@/lib/settings-api";
import { ProviderLogo } from "@/components/provider-logo";

type Step = 1 | 2 | 3 | "adv";
const SUGGESTED = 3; // probe hanya mengembalikan id model, jadi tanpa data katalog (22.2-e) yang dicentang awal = tiga pertama
const LIST = "mt-2 rounded-control border-hairline";
const OPTION = "flex w-full items-center gap-2 border-t-[0.5px] border-border px-2.5 py-[7px] text-left text-callout hover:bg-surface aria-checked:bg-accent-soft";

const messageOf = (error: unknown) => (error instanceof Error && error.message ? error.message : "Something went wrong. Try again.");

/**
 * Sheet Add provider tiga langkah (22.2-d, mockup-fase-22): pilih provider, sambungkan (probe), pilih model, lalu satu panggilan quick-add.
 * "Advanced…" dan Edit provider memakai form lama lewat `renderForm`.
 */
export function ProviderSheet({
  target,
  onClose,
  renderForm,
}: {
  target: "new" | Provider;
  onClose: () => void;
  renderForm: (options: { initial?: Provider; onDone: () => void; onBack?: () => void }) => ReactNode;
}) {
  const queryClient = useQueryClient();
  const presets = useQuery({ queryKey: ["provider-presets"], queryFn: providersApi.presets });
  const [step, setStep] = useState<Step>(target === "new" ? 1 : "adv");
  const [q, setQ] = useState("");
  const [pickId, setPickId] = useState<string | null>(null);
  const [address, setAddress] = useState("");
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unreachable, setUnreachable] = useState(false); // probe lokal terakhir: tidak ada yang menjawab (tombol Start, 25.2)
  const [models, setModels] = useState<string[]>([]);
  const [probedCatalog, setProbedCatalog] = useState<Record<string, ProbeCatalogEntry>>({});
  const [chosen, setChosen] = useState<string[]>([]);
  const [manual, setManual] = useState("");
  const [refreshingLms, setRefreshingLms] = useState(false);
  const { pull } = useLocalPullState();

  const all = presets.data ?? [];
  const pick = all.find((preset) => preset.id === pickId);
  const localStatus = useQuery({
    queryKey: ["local-runtime-status"],
    queryFn: providersApi.localStatus,
    enabled: step === 3 && pick?.id === "lmstudio",
    retry: false,
  });
  const lmsInstalled = Boolean(localStatus.data?.find((item) => item.preset_id === "lmstudio")?.installed);
  const canDesktopLmStudio = lmsInstalled && !isRemoteBrowser() && Boolean(window.works?.desktop?.openLmStudio);

  const handleOllamaModelReady = useCallback((entry: LocalCatalogModel) => {
    setModels((current) => (current.includes(entry.ref) ? current : [...current, entry.ref]));
    setChosen((current) => (current.includes(entry.ref) ? current : [...current, entry.ref]));
  }, []);

  async function handleOpenLmStudio() {
    const opener = window.works?.desktop?.openLmStudio;
    if (!opener) return;
    setError(null);
    const result = await opener();
    if (!result.ok) {
      setError(result.code === "not_installed" ? "LM Studio is not installed in its usual place." : "Works could not open LM Studio.");
    }
  }

  async function handleRefreshLmStudio(preset: ProviderPreset) {
    if (refreshingLms) return;
    setRefreshingLms(true);
    setError(null);
    try {
      const result = await providersApi.probe({ kind: preset.kind, base_url: address.trim() || preset.base_url, api_key: null });
      if (!result.ok) {
        setError(result.status === "not_reachable" ? "Nothing is answering at this address. Start LM Studio and try again." : result.detail || "Could not refresh models.");
        return;
      }
      setModels(result.models);
      setProbedCatalog(result.catalog ?? {});
      setChosen((current) => {
        const kept = current.filter((id) => result.models.includes(id));
        const added = result.models.filter((id) => !models.includes(id));
        return kept.length || added.length ? [...new Set([...kept, ...added])] : result.models.slice(0, SUGGESTED);
      });
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setRefreshingLms(false);
    }
  }
  const needle = q.trim().toLowerCase();
  const list = all.filter((preset) => preset.name.toLowerCase().includes(needle));
  const groups = [...new Set(list.map((preset) => preset.group))];

  const go = (next: Step) => {
    setError(null);
    setUnreachable(false);
    setStep(next);
  };
  const choose = (preset: ProviderPreset) => {
    setPickId(preset.id);
    setAddress(preset.base_url);
    setKey("");
  };

  async function connect(preset: ProviderPreset) {
    setBusy(true);
    setError(null);
    setUnreachable(false);
    try {
      const result = await providersApi.probe({ kind: preset.kind, base_url: preset.local ? address.trim() : preset.base_url, api_key: preset.local ? null : key.trim() || null });
      if (!result.ok) {
        setUnreachable(result.status === "not_reachable" && preset.local);
        setError(
          result.status === "not_reachable" && preset.local
            ? `Nothing is answering at this address. Start ${preset.name} and try again.`
            : result.status === "key_rejected"
              ? "The provider rejected the key. Check that you copied all of it."
              : result.detail || "The provider did not answer. Try again.",
        );
        return;
      }
      setModels(result.models);
      setProbedCatalog(result.catalog ?? {});
      setChosen(result.models.slice(0, SUGGESTED));
      setManual("");
      go(3);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  }

  async function add(preset: ProviderPreset) {
    const ids = models.length ? chosen : manual.trim() ? [manual.trim()] : [];
    // Harga katalog tidak ditulis ke provider_models (ADR §9.4 D-4); hanya kapabilitas yang diteruskan.
    const list = ids.map((model_id) => {
      const caps = probedCatalog[model_id]?.capabilities;
      const isCloudTag = preset.id === "ollama" && model_id.endsWith("-cloud");
      const price = preset.local && !isCloudTag ? { input_usd_per_mtok: 0, output_usd_per_mtok: 0 } : {};
      return { model_id, ...(caps && Object.keys(caps).length ? { capabilities: caps } : {}), ...price };
    });
    // Preset memaksa alamatnya sendiri; alamat lokal yang diubah pemilik dikirim sebagai isian kustom.
    const custom = preset.local && address.trim() !== preset.base_url;
    setBusy(true);
    setError(null);
    try {
      await providersApi.quickAdd(
        custom
          ? { provider_id: preset.id, kind: preset.kind, name: preset.name, base_url: address.trim(), models: list }
          : { preset_id: preset.id, api_key: preset.local ? null : key.trim(), models: list },
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["providers"] }),
        queryClient.invalidateQueries({ queryKey: ["models"] }),
        queryClient.invalidateQueries({ queryKey: ["setup-status"] }),
      ]);
      onClose();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  }

  const errorBox = error ? (
    <p role="alert" className="mt-2 text-callout text-destructive-text">
      {error}
    </p>
  ) : null;
  const hint = "text-footnote text-muted-foreground";
  const cancel = (
    <Button size={24} variant="secondary" onClick={onClose}>
      Cancel
    </Button>
  );
  const back = (to: Step) => (
    <Button size={24} variant="secondary" disabled={busy} onClick={() => go(to)}>
      Back
    </Button>
  );

  let title = "Add a provider";
  let titleLogoId: string | null = null;
  let sub = "Step 1 of 3 · Choose where the models run";
  let body: ReactNode = null;
  let left: ReactNode = null;
  // Satu tombol utama per langkah (lint: satu primary per berkas); langkah 2 mengirim form lewat atribut `form`.
  let main: { label: string; disabled: boolean; onClick?: () => void; form?: string } = { label: "Continue", disabled: true };

  if (step === 1) {
    body = (
      <>
        <div className="flex items-center gap-2">
          <input type="search" aria-label="Search providers" placeholder="Search providers" className={`${inputClass} min-w-0 flex-1`} value={q} onChange={(event) => setQ(event.target.value)} />
          <span className="shrink-0 text-footnote text-muted-foreground">{`${list.length} of ${all.length}`}</span>
        </div>
        {presets.isLoading ? <Spinner label="Loading providers…" className="mt-3" /> : null}
        {presets.isError ? <p role="alert" className="mt-2 text-callout text-destructive-text">The provider list could not be loaded. Use Advanced to enter one by hand.</p> : null}
        {groups.map((group) => (
          <div key={group} role="radiogroup" aria-label={group} className={LIST}>
            <h4 className="bg-surface px-2.5 py-1.5 text-caption text-muted-foreground">{group}</h4>
            {list
              .filter((preset) => preset.group === group)
              .map((preset) => (
                <UnstyledButton key={preset.id} type="button" role="radio" aria-checked={pickId === preset.id} onClick={() => choose(preset)} className={OPTION}>
                  <ProviderLogo providerId={preset.id} />
                  {preset.name}
                  <span className="ml-auto">{preset.local ? <Badge>Local</Badge> : preset.free_tier ? <Badge tone="good">Free tier</Badge> : null}</span>
                </UnstyledButton>
              ))}
          </div>
        ))}
        {!presets.isLoading && !presets.isError && list.length === 0 ? <p className="mt-3 text-callout text-muted-foreground">No provider matches. Use Advanced to enter one by hand.</p> : null}
      </>
    );
    left = (
      <Button size={24} variant="plain" onClick={() => go("adv")}>
        Advanced…
      </Button>
    );
    main = { label: "Continue", disabled: !pick, onClick: () => pick && go(2) };
  } else if (step === 2 && pick) {
    title = `Connect ${pick.name}`;
    titleLogoId = pick.id;
    sub = `Step 2 of 3 · ${pick.local ? "Check the address" : "Paste your API key"}`;
    body = pick.local ? (
      <form
        id="connect-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (address.trim() && !busy) void connect(pick);
        }}
      >
        <label htmlFor="provider-address" className={hint}>
          Address
        </label>
        <input id="provider-address" className={`${inputClass} mt-1`} value={address} onChange={(event) => setAddress(event.target.value)} inputMode="url" spellCheck={false} />
        <p className={`${hint} mt-1.5`}>No key is needed. Models stay on this computer.</p>
        {errorBox}
        {unreachable ? <StartLocalButton presetId={pick.id} onStarted={() => void connect(pick)} /> : null}
      </form>
    ) : (
      <form
        id="connect-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (key.trim() && !busy) void connect(pick);
        }}
      >
        <label htmlFor="provider-key" className={hint}>
          API key
        </label>
        <input id="provider-key" type="password" autoComplete="off" className={`${inputClass} mt-1`} value={key} onChange={(event) => setKey(event.target.value)} placeholder="Paste the key here" />
        <p className={`${hint} mt-1.5`}>
          The key is encrypted on this computer.{" "}
          {pick.key_page_url ? (
            <a href={pick.key_page_url} target="_blank" rel="noreferrer" className="text-accent-link underline">{`Get a key from ${pick.name}`}</a>
          ) : null}
        </p>
        {errorBox}
      </form>
    );
    left = back(1);
    main = { label: busy ? "Checking…" : "Continue", disabled: busy || !(pick.local ? address.trim() : key.trim()), form: "connect-form" };
  } else if (step === 3 && pick) {
    title = "Choose models";
    sub = models.length ? `Step 3 of 3 · ${pick.name} offers ${models.length} ${models.length === 1 ? "model" : "models"}` : `Step 3 of 3 · ${pick.name} did not list its models`;
    const count = models.length ? chosen.length : manual.trim() ? 1 : 0;
    const formatMoney = (value: number) => (Number.isInteger(value) ? `$${value}` : `$${value.toFixed(Math.min(4, Math.max(2, String(value).split(".")[1]?.length ?? 2)))}`);
    const hasOpenRouterPrice = models.some((id) => probedCatalog[id]?.price_source === "openrouter");
    const hasCatalogPrice = models.some((id) => probedCatalog[id]?.input_usd_per_mtok !== null && probedCatalog[id]?.input_usd_per_mtok !== undefined);
    body = (
      <>
        {models.length ? (
          <div role="group" aria-label="Models" className={LIST}>
            {pick.id === "ollama" ? <h4 className="bg-surface px-2.5 py-1.5 text-caption text-muted-foreground">On this computer</h4> : null}
            {models.map((id) => {
              const on = chosen.includes(id);
              const cat = probedCatalog[id];
              const isCloudTag = pick.id === "ollama" && id.endsWith("-cloud");
              const priceEl = isCloudTag ? (
                <Badge tone="info">Cloud</Badge>
              ) : pick.local ? (
                <span className={hint}>Free</span>
              ) : cat && cat.input_usd_per_mtok !== null && cat.output_usd_per_mtok !== null ? (
                cat.input_usd_per_mtok === 0 && cat.output_usd_per_mtok === 0 ? (
                  <span className={hint}>Free</span>
                ) : (
                  <span className={hint}>{`${formatMoney(cat.input_usd_per_mtok)} / ${formatMoney(cat.output_usd_per_mtok)}`}</span>
                )
              ) : (
                <Badge tone="warn">No price</Badge>
              );
              return (
                <div key={id} className="border-t-[0.5px] border-border py-1.5 first:border-t-0">
                  <Checkbox
                    checked={on}
                    onChange={(value) => setChosen(value ? [...chosen, id] : chosen.filter((item) => item !== id))}
                    label={
                      <span className="flex w-full items-center gap-2">
                        <span className="min-w-0 flex-1 truncate font-mono text-callout">{id}</span>
                        {priceEl}
                      </span>
                    }
                  />
                </div>
              );
            })}
          </div>
        ) : (
          <div>
            <label htmlFor="manual-model" className={hint}>
              Model name
            </label>
            <input id="manual-model" className={`${inputClass} mt-1`} value={manual} onChange={(event) => setManual(event.target.value)} placeholder="Name as the provider spells it" />
          </div>
        )}
        {pick.id === "lmstudio" && canDesktopLmStudio ? (
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <span className={`${hint} min-w-0 flex-1`}>Download models in LM Studio, then refresh this list.</span>
            <Button size={24} variant="secondary" onClick={() => void handleOpenLmStudio()}>
              Open LM Studio
            </Button>
            <Button size={24} variant="secondary" disabled={refreshingLms} onClick={() => void handleRefreshLmStudio(pick)}>
              {refreshingLms ? "Refreshing…" : "Refresh models"}
            </Button>
          </div>
        ) : null}
        {pick.id === "ollama" ? (
          <div className="mt-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-callout font-semibold">Get more</h4>
              {pull?.state === "running" ? <span className={hint}>1 downloading</span> : null}
            </div>
            <LocalModelCatalog mode="sheet" registeredIds={new Set(models)} onModelReady={handleOllamaModelReady} />
          </div>
        ) : null}
        <p className={`${hint} mt-2`}>
          {`${
            pick.local
              ? ""
              : hasOpenRouterPrice
                ? "OpenRouter prices are what OpenRouter charges; buying from a provider directly can cost less. "
                : hasCatalogPrice
                  ? "Prices come from the model catalog and can be changed later under Models. "
                  : "Prices are not known yet; set them later under Models. "
          }The models appear in the model picker. They are not added to any role; you can do that in Roles.`}
        </p>
      </>
    );
    left = back(2);
    main = { label: busy ? "Adding…" : `Add ${count || ""} ${count === 1 ? "model" : "models"}`.replace("  ", " "), disabled: busy || count === 0, onClick: () => void add(pick) };
  } else {
    const editing = target !== "new" ? target : undefined;
    title = editing ? `Edit ${editing.name}` : "Add a provider by hand";
    sub = editing ? "Change how this provider connects" : "Enter the details yourself";
    body = renderForm({ initial: editing, onDone: onClose, onBack: editing ? undefined : () => go(1) });
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent data-sheet="provider" className="flex max-h-[88dvh] max-w-lg flex-col gap-0 p-0">
        <header className="px-4 pb-2 pt-3.5 pr-12">
          <DialogTitle className="inline-flex items-center gap-2 text-headline font-semibold">
            {titleLogoId ? <ProviderLogo providerId={titleLogoId} /> : null}
            {title}
          </DialogTitle>
          <DialogDescription className="mt-0.5 text-footnote text-muted-foreground">{sub}</DialogDescription>
        </header>
        <div className="min-h-0 flex-1 overflow-auto px-4 pb-3 pt-1">{body}</div>
        {step === 3 && error ? (
          <div className="border-t-[0.5px] border-border px-4 py-2">
            <p role="alert" className="text-callout text-destructive-text">
              {error}
            </p>
          </div>
        ) : null}
        {step === "adv" ? null : (
          <footer className="flex items-center gap-2 border-t-[0.5px] border-border px-4 py-2.5">
            {left}
            <span className="ml-auto flex gap-2">
              {cancel}
              <Button size={24} variant="primary" type={main.form ? "submit" : "button"} form={main.form} disabled={main.disabled} onClick={main.onClick}>
                {main.label}
              </Button>
            </span>
          </footer>
        )}
      </DialogContent>
    </Dialog>
  );
}
