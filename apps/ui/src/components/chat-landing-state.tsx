import { forwardRef, type HTMLAttributes, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Info } from "lucide-react";
import { APPEARANCE_EVENT, prefersReducedMotion } from "@/lib/appearance";
import { motion } from "framer-motion";
import { TWEEN_BASE } from "@/lib/motion";
import { useWorksChat } from "@/lib/use-works-chat";
import { ChatComposer } from "@/components/chat-composer";
import { ComposerOptionsStrip } from "@/components/composer-project-picker";
import { DockHint } from "@/components/dock-hint";
import { Button } from "@/components/ui/button";
import { setChatPrefill } from "@/lib/chat-store";
import type { GoalCommand } from "@/lib/goal-command";
import { cn } from "@/lib/utils";
import type { WorkMode } from "@/lib/work-mode";
import { getActiveTab, useWorkspaceLayout } from "@/lib/workspace";

/** Posisi sapaan + composer saat landing ditutup; dipakai routes/chat.tsx untuk transisi composer turun (L4.1). */
export const landingSnapshot: { composerTop: number; greeting: { top: number; left: number; width: number; height: number; text: string } | null } = {
  composerTop: 0,
  greeting: null,
};

/** C-01, KU-1: contoh yang mengisi composer (tidak langsung terkirim); pemilik memilih set kemampuan Works (2026-11-19). */
const LANDING_CHIPS = [
  { label: "Research a topic", prompt: "Research this topic and summarize what you find: " },
  { label: "Write code in my folder", prompt: "Help me write code in my work folder: " },
  { label: "Set a daily reminder", prompt: "Remind me every day at 9:00 AM to " },
  { label: "Draft an email", prompt: "Draft an email about " },
] as const;

/** Kerangka vertikal terpusat bersama untuk layar awal tab workspace (ChatLandingState & BotFirstScreen). */
export const WorkspaceLandingFrame = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(
  function WorkspaceLandingFrame({ className, children, ...rest }, ref) {
    return (
      <div
        ref={ref}
        data-workspace-landing-frame=""
        className={cn(
          "workspace-landing-frame mx-auto my-auto flex w-full max-w-(--chat-column-width) flex-col items-center justify-center gap-6 px-4 py-12 text-center sm:py-16",
          className,
        )}
        {...rest}
      >
        {children}
      </div>
    );
  },
);

export type ChatLandingStateProps = {
  runtimeKey?: string | null;
  groupId?: string;
  tabId?: string;
  isActivePane?: boolean;
  onConversationCreated?: (conversationId: string) => void;
  onMode?: (mode: WorkMode) => Promise<void | boolean>;
  onModel?: (arg?: string, applied?: string) => Promise<void | boolean>;
  onLearn?: (source?: string, applied?: string) => Promise<void | boolean>;
  onGoal?: (command: GoalCommand, skills?: string[], applied?: string) => Promise<void | boolean>;
  onBackground?: (instruction?: string, skills?: string[], applied?: string) => Promise<void | boolean>;
  onCompact?: (focus?: string, applied?: string) => Promise<void | boolean>;
  onSideChat?: () => void;
  pluginCommands?: Array<{ command: string; description: string }>;
  onDraftChange?: (value: string) => void;
  slashHint?: string | null;
  notice?: ReactNode;
};

export function ChatLandingState({
  runtimeKey,
  groupId,
  tabId,
  isActivePane = true,
  onConversationCreated,
  onMode,
  onModel,
  onLearn,
  onGoal,
  onBackground,
  onCompact,
  onSideChat,
  pluginCommands,
  onDraftChange,
  slashHint,
  notice,
}: ChatLandingStateProps = {}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const greetingRef = useRef<HTMLHeadingElement>(null);
  const workspaceLayout = useWorkspaceLayout();
  const activeWorkspaceTab = getActiveTab(workspaceLayout, groupId);
  const effectiveTabId = tabId ?? activeWorkspaceTab?.id;
  const effectiveGroupId = groupId ?? workspaceLayout.activeGroupId;
  const autoFocusKey =
    isActivePane && activeWorkspaceTab?.kind === "chat" && !activeWorkspaceTab.conversationId && effectiveTabId
      ? `${effectiveGroupId}:${effectiveTabId}`
      : null;
  const {
    send,
    pending,
    attachments,
    prefill,
    draft,
    incognito,
  } = useWorksChat({
    runtimeKey,
    skipInit: Boolean(runtimeKey),
    onConversationCreated,
  });
  const [placeholderIndex, setPlaceholderIndex] = useState(0);
  const animatedPlaceholders = [
    "Remind me to pay the bill on Friday…",
    "Summarize the document I attach…",
    "Make a plan…",
    "Hi, how are you?",
    "Explain how this works…",
  ];
  useEffect(() => {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let interval: number | undefined;

    const syncRotation = () => {
      if (interval !== undefined) window.clearInterval(interval);
      if (prefersReducedMotion()) {
        setPlaceholderIndex(0);
        interval = undefined;
        return;
      }
      interval = window.setInterval(() => {
        setPlaceholderIndex((prev) => (prev + 1) % animatedPlaceholders.length);
      }, 3000);
    };

    syncRotation();
    reducedMotion.addEventListener("change", syncRotation);
    window.addEventListener(APPEARANCE_EVENT, syncRotation);
    return () => {
      reducedMotion.removeEventListener("change", syncRotation);
      window.removeEventListener(APPEARANCE_EVENT, syncRotation);
      if (interval !== undefined) window.clearInterval(interval);
    };
  }, [animatedPlaceholders.length]);

  // Cleanup layout-effect jalan sebelum node dilepas, jadi posisi terakhir masih terbaca.
  useLayoutEffect(() => {
    const root = rootRef.current;
    const greeting = greetingRef.current;
    return () => {
      const composer = root?.querySelector("[data-chat-composer]");
      const g = greeting?.getBoundingClientRect();
      landingSnapshot.composerTop = composer?.getBoundingClientRect().top ?? 0;
      landingSnapshot.greeting = g ? { top: g.top, left: g.left, width: g.width, height: g.height, text: greeting?.textContent ?? "" } : null;
    };
  }, []);

  return (
    <WorkspaceLandingFrame ref={rootRef} data-chat-landing="" className="group/landing pb-32 sm:pb-40">
      <h2 ref={greetingRef} data-landing-greeting="" className="font-display text-large-title font-semibold text-foreground sm:text-large-title">
        Hi there! What can I help with?
      </h2>

      <div className="w-full">
        {slashHint ? <DockHint icon={Info} text={slashHint} /> : null}
        {notice}
        <ChatComposer
          variant="landing"
          runtimeKey={runtimeKey}
          isActivePane={isActivePane}
          autoFocusKey={autoFocusKey}
          initialDraft={draft}
          modelConversationId={incognito ? undefined : null}
          modeConversationId={incognito ? undefined : null}
          pending={pending}
          attachments={attachments}
          prefill={prefill}
          onSend={send}
          onDraftChange={onDraftChange}
          onMode={onMode}
          onModel={onModel}
          onLearn={onLearn}
          onGoal={onGoal}
          onBackground={onBackground}
          onCompact={onCompact}
          onSideChat={onSideChat}
          pluginCommands={pluginCommands}
          placeholder={animatedPlaceholders[placeholderIndex]}
        />
        <ComposerOptionsStrip runtimeKey={runtimeKey} />
      </div>
      {/* Menu `/` yang membuka ke bawah menutupi pil ini; sembunyikan supaya tidak tersisa separuh di bawah kartu. */}
      <div data-landing-chips="" role="group" aria-label="Examples" className="flex flex-wrap justify-center gap-2 group-has-[[data-slash-menu][data-side=bottom]]/landing:invisible">
        {LANDING_CHIPS.map((chip) => (
          <Button key={chip.label} variant="secondary" size={24} className="rounded-full font-normal text-muted-foreground hover:text-foreground" onClick={() => setChatPrefill(chip.prompt, { runtimeKey })}>
            {chip.label}
          </Button>
        ))}
      </div>
    </WorkspaceLandingFrame>
  );
}

/** Sapaan yang memudar saat pesan pertama terkirim (mockup L0.1: opacity .25s). */
export function LandingGreetingGhost({ box, onDone }: { box: NonNullable<typeof landingSnapshot.greeting>; onDone: () => void }) {
  return (
    <motion.h2
      aria-hidden
      className="pointer-events-none fixed text-center font-display text-large-title font-semibold text-foreground"
      style={{ top: box.top, left: box.left, width: box.width, height: box.height }}
      initial={{ opacity: 1 }}
      animate={{ opacity: 0 }}
      transition={TWEEN_BASE}
      onAnimationComplete={onDone}
    >
      {box.text}
    </motion.h2>
  );
}
