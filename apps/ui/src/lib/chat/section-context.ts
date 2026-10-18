import { createContext } from "react";
import type { ResponseSection } from "./sections";

export type SectionActionsContextValue = {
  byPosition: Map<string, ResponseSection>;
  canSend: boolean;
  onSend: (text: string) => void;
};
export const SectionActionsContext = createContext<SectionActionsContextValue | null>(null);
