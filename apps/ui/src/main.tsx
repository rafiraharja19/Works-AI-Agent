import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider, createHashHistory, createRouter } from "@tanstack/react-router";
import { ApiError } from "@/lib/api";
import { onBackgroundTurnDone } from "@/lib/chat-store";
import { routeTree } from "./routeTree.gen";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "./styles.css";
import { applyAppearance, subscribeAppearanceStorage } from "@/lib/appearance";
import { applyUiSize } from "@/lib/ui-size";
import { initTheme } from "@/lib/theme";
import { setupPwa } from "@/lib/web-push";
import { syncLocalAppsSetting } from "@/lib/local-apps";
import { wireAgentTab } from "@/lib/browser/session";

initTheme();
setupPwa();
syncLocalAppsSetting();
wireAgentTab();
applyAppearance();
applyUiSize();
window.addEventListener("pagehide", subscribeAppearanceStorage(), { once: true });

// Gangguan sesaat (backend restart) tidak boleh membuat halaman macet sampai reload: coba ulang ringan, segarkan saat jendela kembali.
// Token ditolak (401) tidak diulang: percuma sampai pengguna menyambung ulang.
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (failureCount, error) => failureCount < 2 && !(error instanceof ApiError && error.kind === "unauthorized"),
      retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 4000),
      refetchOnWindowFocus: true,
      staleTime: 5000,
    },
  },
});

// Giliran chat yang dipindah ke latar selesai: kartu Background tasks / feed aktivitas dimuat ulang.
onBackgroundTurnDone(() => void queryClient.invalidateQueries({ queryKey: ["background"] }));

// Hash history: berjalan sama dari server dev, file build, maupun protokol app:// di Electron.
const router = createRouter({ routeTree, history: createHashHistory(), defaultPreload: "intent" });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
