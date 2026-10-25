import { apiJson } from "@/lib/api";

export type WorkflowStep = { id: string; type: "agent" | "approval"; instruction?: string; message?: string };
export type Workflow = { id: string; name: string; steps: WorkflowStep[]; created_at: string; updated_at: string };
export type StepResult = { id?: string; type?: string; status?: string; output?: string; error?: string | null; message?: string };
export type WorkflowRunStatus = "running" | "waiting" | "paused" | "completed" | "failed" | "cancelled";
export type WorkflowRun = {
  id: string;
  workflow_id: string | null;
  name: string;
  status: WorkflowRunStatus;
  current_step: number;
  conversation_id: string | null;
  error: string | null;
  created_at: string;
  updated_at: string;
  finished_at: string | null;
  steps: WorkflowStep[];
  results: StepResult[];
};

export const EXAMPLE_STEPS = JSON.stringify(
  [
    { id: "research", type: "agent", instruction: "Find three recent articles about the topic in {{input}} and list their main points." },
    { id: "check", type: "approval", message: "Continue and write the summary?" },
    { id: "write", type: "agent", instruction: "Write a short summary from {{steps.research.output}}." },
  ],
  null,
  2,
);

const enc = encodeURIComponent;
const run = (id: string, action: string) => apiJson<WorkflowRun>(`/api/workflows/runs/${enc(id)}/${action}`, { method: "POST" });

export const workflowsApi = {
  list: () => apiJson<{ workflows: Workflow[]; max_steps: number }>("/api/workflows"),
  create: (name: string, steps: unknown) => apiJson<Workflow>("/api/workflows", { method: "POST", json: { name, steps } }),
  update: (id: string, changes: { name?: string; steps?: unknown }) => apiJson<Workflow>(`/api/workflows/${enc(id)}`, { method: "PUT", json: changes }),
  remove: (id: string) => apiJson(`/api/workflows/${enc(id)}`, { method: "DELETE" }),
  start: (id: string, input: string) => apiJson<WorkflowRun>(`/api/workflows/${enc(id)}/run`, { method: "POST", json: { input } }),
  runs: async () => (await apiJson<{ runs: WorkflowRun[] }>("/api/workflows/runs")).runs,
  approve: (id: string) => run(id, "approve"),
  reject: (id: string) => run(id, "reject"),
  resume: (id: string) => run(id, "resume"),
  cancel: (id: string) => run(id, "cancel"),
};
