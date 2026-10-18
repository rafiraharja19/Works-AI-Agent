import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "./database.types";

/**
 * Klien Supabase untuk fitur yang memakai tabel di luar `src/integrations/supabase/types.ts` (yang dibuat otomatis oleh
 * Lovable dan berulang kali ditimpa tanpa tabel chat). Runtime-nya SAMA dengan `supabase` (objek yang sama); hanya
 * tipenya yang memakai skema milik aplikasi di `./database.types`.
 *
 * Pakai `appSupabase` untuk: conversations, messages, ai_usage, personal_reminders, pending_tool_calls, chat_files,
 * account_preferences, dan RPC `search_messages`.
 */
export const appSupabase = supabase as unknown as SupabaseClient<Database>;
export type { Database };
