import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Self-heal: make sure the signed-in account has a profile row and default role.
 * The underlying SQL helper is service_role only, so the user id comes from the
 * verified bearer token, never from the client payload.
 */
export const ensureUserBootstrap = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    // Klien admin adalah Proxy yang selalu truthy, bahkan tanpa konfigurasi.
    // Middleware tetap memverifikasi pengguna sebelum bootstrap boleh dilewati.
    if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
      console.warn("[bootstrap] Supabase admin client unavailable — skipping bootstrap.");
      return { ok: false, reason: "admin_unavailable" };
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.rpc("bootstrap_user", { _user_id: context.userId });
    if (error) throw new Error(error.message);
    return { ok: true };
  });
