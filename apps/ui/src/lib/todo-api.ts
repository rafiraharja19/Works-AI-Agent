import { apiJson } from "@/lib/api";

export type TodoItem = { content: string; status: "pending" | "in_progress" | "completed" };
export type TodoList = { items: TodoItem[]; updated_at: string | null };

export const fetchTodo = (conversationId: string) => apiJson<TodoList>(`/api/conversations/${encodeURIComponent(conversationId)}/todo`);
