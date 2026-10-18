import { useSyncExternalStore } from "react";
import { createResearchTransport } from "./api";
import { ResearchController } from "./controller";

export const researchSession = new ResearchController(createResearchTransport());
export function useResearchSession() {
  return useSyncExternalStore(
    researchSession.subscribe,
    researchSession.getSnapshot,
    researchSession.getServerSnapshot,
  );
}
