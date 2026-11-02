import { Search } from "lucide-react";
import { useI18n } from "@/lib/i18n";

/** Label sumber pencarian lokal. Pill "Works" untuk jawaban AI dihapus di 14b.10a-3 (D-pill). */
export function AiLabel() {
  const { t } = useI18n();
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-border bg-accent/10 px-2 py-1 text-footnote font-semibold text-foreground">
      <Search className="icon-sm" aria-hidden="true" />
      {t("bot.localSearchLabel")}
    </span>
  );
}
