import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider, createMemoryHistory, createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { vi } from "vitest";

const PATHS = ["/chat", "/inbox", "/knowledge", "/memory", "/memory/$id", "/skills-tools", "/settings", "/tasks"];

// Radix RadioGroup/Switch di dalam <form> merender BubbleInput yang memakai ResizeObserver (tidak ada di jsdom).
if (typeof globalThis.ResizeObserver === "undefined") {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
}

/** Merender komponen di dalam router memori + QueryClient (tanpa retry) supaya `Link` dan `useQuery` bekerja seperti di aplikasi. */
export function renderWithApp(ui: ReactNode, route = "/") {
  const root = createRootRoute({ component: () => <>{ui}</> });
  const children = PATHS.map((path) => createRoute({ getParentRoute: () => root, path, validateSearch: (search: Record<string, unknown>) => search, component: () => null }));
  const router = createRouter({ routeTree: root.addChildren(children), history: createMemoryHistory({ initialEntries: [route] }) });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0 } } });
  return { client, router, ...render(<QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>) };
}

type Handler = (init: RequestInit | undefined) => unknown;

/** Palsukan `fetch` ke backend: kunci = "METHOD /path" (tanpa query). Tanpa handler → 404. Mengembalikan daftar panggilan. */
export function stubBackend(handlers: Record<string, unknown | Handler>) {
  const calls: { key: string; body: unknown }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), "http://backend.test");
      const key = `${(init?.method ?? "GET").toUpperCase()} ${url.pathname}`;
      calls.push({ key, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (!(key in handlers)) return new Response(JSON.stringify({ detail: { code: "not_found", message: "Not found." } }), { status: 404, headers: { "Content-Type": "application/json" } });
      const entry = handlers[key];
      const value = await (typeof entry === "function" ? (entry as Handler)(init) : entry);
      if (value instanceof Response) return value;
      return new Response(JSON.stringify(value), { status: 200, headers: { "Content-Type": "application/json" } });
    }),
  );
  return calls;
}
