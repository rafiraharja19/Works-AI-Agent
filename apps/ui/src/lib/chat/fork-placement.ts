export type ForkPlacement = "user-row" | "action-bar" | "standalone" | "none";

export function forkPlacement(input: {
  role: "user" | "bot";
  hasTreeMessage: boolean;
  botActionBarVisible: boolean;
}): ForkPlacement {
  if (!input.hasTreeMessage) return "none";
  if (input.role === "user") return "user-row";
  return input.botActionBarVisible ? "action-bar" : "standalone";
}
