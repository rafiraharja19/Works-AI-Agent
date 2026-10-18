import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { ensureUserBootstrap } from "@/lib/bootstrap.functions";


export type Profile = {
  id: string;
  full_name: string;
  nim: string | null;
  major: string | null;
  avatar_url: string | null;
  whatsapp_number: string | null;
  email: string | null;
};

type AuthContextValue = {
  user: User | null;
  session: Session | null;
  profile: Profile | null;
  /** Every role string stored for this user in the database. */
  roles: string[];
  /** Highest-privilege role, used for display. */
  primaryRole: string;
  isAdmin: boolean;
  isDeveloper: boolean;
  loading: boolean;
  profileLoaded: boolean;
  rolesLoaded: boolean;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const ROLE_RANK = ["developer", "admin", "lecturer", "student", "user"];

function pickPrimaryRole(roles: string[]) {
  for (const role of ROLE_RANK) if (roles.includes(role)) return role;
  return roles[0] ?? "student";
}

function isBootstrapConfigurationUnavailable(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return message.startsWith("Missing Supabase environment variable(s):");
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [roles, setRoles] = useState<string[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isDeveloper, setIsDeveloper] = useState(false);
  const [loading, setLoading] = useState(true);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [rolesLoaded, setRolesLoaded] = useState(false);


  const loadProfile = async (userId: string) => {
    const { data } = await supabase
      .from("profiles")
      .select("id, full_name, nim, major, avatar_url, whatsapp_number, email")
      .eq("id", userId)
      .maybeSingle();
    setProfile((data as Profile | null) ?? null);
    setProfileLoaded(true);
  };

  useEffect(() => {
    let active = true;

    const loadExtras = async (userId: string) => {
      // Self-heal: make sure this account has a profile row and the default role.
      try {
        await ensureUserBootstrap();
      } catch (bootstrapError) {
        // A local standalone frontend does not necessarily have the server
        // function's Supabase credentials. Profile/role reads below still use
        // the signed-in browser client, so do not turn that optional
        // self-heal into a repeated browser-console error. Real auth/RPC
        // failures remain visible for diagnosis.
        if (!isBootstrapConfigurationUnavailable(bootstrapError)) {
          console.error("bootstrap failed", bootstrapError);
        }
      }

      if (!active) return;

      void supabase
        .from("profiles")
        .select("id, full_name, nim, major, avatar_url, whatsapp_number, email")
        .eq("id", userId)
        .maybeSingle()
        .then(({ data }) => {
          if (!active) return;
          setProfile((data as Profile | null) ?? null);
          setProfileLoaded(true);
        });
      void supabase
        .from("user_roles")
        .select("role, name")
        .eq("user_id", userId)
        .then(({ data }) => {
          if (!active) return;
          const nextRoles = (data ?? []).map((r) => r.role as string);
          const developer = nextRoles.includes("developer");
          setRoles(nextRoles);
          setRolesLoaded(true);
          setIsDeveloper(developer);
          // Developers get every admin capability plus cross-admin access.
          setIsAdmin(developer || nextRoles.includes("admin"));
        });
    };


    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
      setLoading(false);
      if (nextSession?.user) void loadExtras(nextSession.user.id);
      else {
        setProfile(null);
        setRoles([]);
        setIsAdmin(false);
        setIsDeveloper(false);
        setProfileLoaded(false);
        setRolesLoaded(false);
      }
    });

    void supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session);
      setLoading(false);
      if (data.session?.user) void loadExtras(data.session.user.id);
      else {
        setProfileLoaded(true);
        setRolesLoaded(true);
      }
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const userId = session?.user?.id;

  const value = useMemo<AuthContextValue>(
    () => ({
      user: session?.user ?? null,
      session,
      profile,
      roles,
      primaryRole: pickPrimaryRole(roles),
      isAdmin,
      isDeveloper,
      loading,
      profileLoaded,
      rolesLoaded,
      refreshProfile: async () => {
        if (userId) await loadProfile(userId);
      },
      signOut: async () => {
        await supabase.auth.signOut();
      },
    }),
    [session, profile, roles, isAdmin, isDeveloper, loading, profileLoaded, rolesLoaded, userId],
  );


  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

/** Seperti `useAuth`, tetapi `null` di luar AuthProvider (untuk komponen yang boleh dirender tanpa sesi, mis. fixture). */
export function useOptionalAuth() {
  return useContext(AuthContext) ?? null;
}
