/**
 * Status agent per tab terminal (34.5c): sumber = event `terminal:agent-status` dari 34.5b (hook > OSC 7501 > judul).
 * Hanya status + sumber di memori; tidak ada isi hook/terminal. Dibersihkan saat PTY keluar atau tab ditutup.
 */
import { useSyncExternalStore } from "react";
import type { AgentStatus, AgentStatusSource } from "@/lib/api";

export type AgentStatusEntry = { status: AgentStatus; source: AgentStatusSource | null };

export const AGENT_STATUS_LABEL: Record<AgentStatus, string> = {
  working: "Working",
  idle: "Idle",
  waiting: "Waiting for permission",
  done: "Done",
  error: "Error",
  unknown: "Unknown",
};
export const AGENT_SOURCE_LABEL: Record<AgentStatusSource, string> = {
  hook: "CLI hook",
  osc: "terminal signal",
  title: "terminal title",
};

const entries = new Map<string, AgentStatusEntry>(); // tabId -> status; objek diganti saat berubah (snapshot stabil)
let snapshotVersion = 0;
const listeners = new Set<() => void>();
const notify = () => {
  snapshotVersion += 1;
  listeners.forEach((fn) => fn());
};

export function setAgentStatus(tabId: string, entry: AgentStatusEntry): void {
  const current = entries.get(tabId);
  if (current && current.status === entry.status && current.source === entry.source) return;
  entries.set(tabId, entry);
  notify();
}
export function clearAgentStatus(tabId: string): void {
  if (entries.delete(tabId)) notify();
}
export function getAgentStatus(tabId: string): AgentStatusEntry | undefined {
  return entries.get(tabId);
}
export function getAllAgentStatuses(): Map<string, AgentStatusEntry> {
  return new Map(entries);
}
export function agentStatusTitle(entry: AgentStatusEntry): string {
  return entry.source ? `${AGENT_STATUS_LABEL[entry.status]} (from ${AGENT_SOURCE_LABEL[entry.source]})` : `${AGENT_STATUS_LABEL[entry.status]} (no signal from the CLI)`;
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export function useAgentStatus(tabId: string): AgentStatusEntry | undefined {
  return useSyncExternalStore(subscribe, () => entries.get(tabId));
}
export function useAgentStatusVersion(): number {
  return useSyncExternalStore(subscribe, () => snapshotVersion, () => 0);
}
