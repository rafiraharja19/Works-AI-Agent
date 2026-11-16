import { useContext, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { Copy, Ellipsis, GitBranch, Lightbulb, ListPlus } from "lucide-react";
import { notify } from "@/lib/notify";
import { useI18n } from "@/lib/i18n";
import { buildSectionPrompt, type SectionAction } from "@/lib/chat/sections";
import { SectionActionsContext } from "@/lib/chat/section-context";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { UnstyledButton } from "@/components/ui/unstyled";

export function ChatSectionHeading({
  sectionKey,
  children,
  ...props
}: ComponentPropsWithoutRef<"h2"> & { sectionKey: string; children?: ReactNode }) {
  const context = useContext(SectionActionsContext);
  const section = context?.byPosition.get(sectionKey);
  const { t } = useI18n();
  if (!section || !context) return <h2 {...props}>{children}</h2>;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(section.markdown);
    } catch {
      notify.error("Could not copy the text.");
    }
  };
  const send = (action: SectionAction) => {
    if (context.canSend && section.body) context.onSend(buildSectionPrompt(section, action, t));
  };
  return (
    <div className="group/section relative flex min-w-0 items-start gap-2" data-chat-section="">
      <h2 {...props} className="min-w-0 flex-1">
        {children}
      </h2>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <UnstyledButton
            type="button"
            aria-label={`Section actions: ${section.title}`}
            className="mt-4 inline-flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-2 hover:text-foreground [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/section:opacity-100 [@media(hover:hover)]:focus:opacity-100 data-[state=open]:opacity-100"
          >
            <Ellipsis className="size-4" aria-hidden="true" />
          </UnstyledButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-[min(20rem,calc(100vw-1rem))]">
          <DropdownMenuItem className="min-h-11" onSelect={() => void copy()}>
            <Copy aria-hidden="true" />
            Copy section
          </DropdownMenuItem>
          <DropdownMenuItem
            className="min-h-11"
            disabled={!context.canSend || !section.body}
            onSelect={() => send("simple")}
          >
            <Lightbulb aria-hidden="true" />
            Explain more simply
          </DropdownMenuItem>
          <DropdownMenuItem
            className="min-h-11"
            disabled={!context.canSend || !section.body}
            onSelect={() => send("deeper")}
          >
            <ListPlus aria-hidden="true" />
            Explore this section further
          </DropdownMenuItem>
          <DropdownMenuItem
            className="min-h-11"
            disabled={!context.canSend || !section.body}
            onSelect={() => send("diagram")}
          >
            <GitBranch aria-hidden="true" />
            Create a diagram for this section
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
