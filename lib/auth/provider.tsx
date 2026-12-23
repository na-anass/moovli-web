"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useRef,
  type ReactNode,
} from "react";
import { createClient } from "@/lib/supabase/client";
import type { User } from "@supabase/supabase-js";
import { getUserRoles, type UserRoles } from "./roles";

interface AuthContextValue {
  user: User | null;
  roles: UserRoles | null;
  loading: boolean;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  roles: null,
  loading: true,
  signOut: async () => {},
});

const ROLES_TTL_MS = 5 * 60_000;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [roles, setRoles] = useState<UserRoles | null>(null);
  const [loading, setLoading] = useState(true);
  const initialized = useRef(false);
  const rolesRef = useRef<UserRoles | null>(null);
  const rolesFetched = useRef<{ userId: string; at: number } | null>(null);
  const rolesInflight = useRef<{ userId: string; promise: Promise<UserRoles> } | null>(null);

  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;

    const supabase = createClient();

    // One /api/me per user at a time: the initial load and the auth listener
    // used to fire it in parallel on every page load.
    const loadRoles = (userId: string, token: string) => {
      const last = rolesFetched.current;
      if (rolesRef.current && last?.userId === userId && Date.now() - last.at < ROLES_TTL_MS) {
        return Promise.resolve(rolesRef.current);
      }
      const pending = rolesInflight.current;
      if (pending && pending.userId === userId) return pending.promise;
      const promise = getUserRoles(token)
        .then((r) => {
          rolesRef.current = r;
          rolesFetched.current = { userId, at: Date.now() };
          return r;
        })
        .finally(() => {
          if (rolesInflight.current?.promise === promise) rolesInflight.current = null;
        });
      rolesInflight.current = { userId, promise };
      return promise;
    };

    const loadUser = async () => {
      try {
        // Read the session from the browser (refreshed if expired) instead of
        // getUser(), which is a Supabase round trip before anything can render.
        // The API verifies the token on every call, so nothing is trusted blindly.
        const { data: { session } } = await supabase.auth.getSession();
        const user = session?.user ?? null;
        setUser(user);
        if (user && session?.access_token) {
          const userRoles = await loadRoles(user.id, session.access_token);
          rolesRef.current = userRoles;
          rolesFetched.current = { userId: user.id, at: Date.now() };
          setRoles(userRoles);
        }
      } catch (err) {
        console.error("Auth init error:", err);
      } finally {
        setLoading(false);
      }
    };

    loadUser();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      // The initial session is handled by loadUser() above.
      if (event === "INITIAL_SESSION") return;
      const currentUser = session?.user ?? null;
      setUser(currentUser);
      if (currentUser && session?.access_token) {
        // Only gate the UI on a GENUINE fresh sign-in — i.e. when we don't yet
        // have roles for this identity. Supabase also re-emits SIGNED_IN when the
        // tab regains focus; if roles are already loaded we refresh them silently
        // rather than flashing the full-page loader (which looked like a full
        // reload on every tab switch). The first login is still gated so route
        // guards don't evaluate empty roles and bounce to /no-access.
        // Supabase emits SIGNED_IN on every tab focus and TOKEN_REFRESHED every
        // hour: reuse the roles loaded for this user in the last 5 minutes
        // instead of calling /api/me each time (it exhausted the rate limit).
        const last = rolesFetched.current;
        if (rolesRef.current && last?.userId === currentUser.id && Date.now() - last.at < ROLES_TTL_MS) return;
        const gate = event === "SIGNED_IN" && !rolesRef.current;
        if (gate) setLoading(true);
        try {
          const userRoles = await loadRoles(currentUser.id, session.access_token);
          rolesRef.current = userRoles;
          rolesFetched.current = { userId: currentUser.id, at: Date.now() };
          setRoles(userRoles);
        } catch (err) {
          console.error("Role fetch error:", err);
        } finally {
          if (gate) setLoading(false);
        }
      } else {
        rolesRef.current = null;
        rolesFetched.current = null;
        setRoles(null);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  const signOut = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    setUser(null);
    setRoles(null);
    // Hard-navigate to a clean login screen. Without this, the just-cleared
    // roles make the client route guards treat the user as "no access" and
    // bounce them to /no-access — which then gets captured as ?redirectTo, so
    // the next sign-in lands back on /no-access and strands them.
    if (typeof window !== "undefined") window.location.href = "/login";
  };

  return (
    <AuthContext.Provider value={{ user, roles, loading, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
