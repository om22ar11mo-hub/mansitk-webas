import { SUPER_ADMIN_PHONE } from "@/lib/consts";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { isOffline, readCachedSession } from "@/lib/session-cache";

export interface Profile {
  id: string;
  name: string;
  phone: string | null;
  grade: string | null;
  avatar_url: string | null;
  track?: string | null;
  study_path?: string | null;
  elective?: string | null;
  governorate?: string | null;
  city?: string | null;
  banned: boolean;

}

interface AuthState {
  user: User | null;
  session: Session | null;
  profile: Profile | null;
  isAdmin: boolean;
  loading: boolean;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

const PROFILE_CACHE_KEY = "mansitk_profile_cache_v1";

/** نسخة محفوظة من بيانات الطالب عشان حسابه يفتح من غير نت. */
function readProfileCache(): Profile | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(PROFILE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed.id === "string" ? (parsed as Profile) : null;
  } catch {
    return null;
  }
}

function writeProfileCache(profile: Profile | null) {
  try {
    if (profile) window.localStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify(profile));
    else window.localStorage.removeItem(PROFILE_CACHE_KEY);
  } catch {
    // التخزين مقفول — بنكمل عادي
  }
}

const AuthContext = createContext<AuthState>({
  user: null,
  session: null,
  profile: null,
  isAdmin: false,
  loading: true,
  refreshProfile: async () => {},
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(() => readProfileCache());
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);

  // One profile + role fetch per session: dedupe concurrent callers and skip a
  // second load for the same user (getSession and onAuthStateChange both fire
  // on first paint).
  const loadedFor = useRef<string | null>(null);
  const inFlight = useRef<{ userId: string; promise: Promise<void> } | null>(null);

  async function load(userId: string, force = false, emailHint?: string | null) {
    // أوفلاين: منضربش الشبكة خالص — بنكمل بالبروفايل المحفوظ
    if (isOffline() && !force) return;
    if (!force) {
      if (loadedFor.current === userId) return;
      const current = inFlight.current;
      if (current && current.userId === userId) return current.promise;
    }
    const promise = (async () => {
      const [{ data: prof }, { data: roles }] = await Promise.all([
        supabase
          .from("profiles")
          .select(
            "id, name, phone, grade, avatar_url, track, study_path, elective, governorate, city, banned, curriculum_lang, religion, age, dhikr_enabled",
          )
          .eq("id", userId)
          .maybeSingle(),
        supabase.from("user_roles").select("role").eq("user_id", userId),
      ]);
      const nextProfile = (prof as Profile | null) ?? null;
      setProfile(nextProfile);
      writeProfileCache(nextProfile);
      // الإشراف: الدور من الداتابيز + الحساب لازم يكون مسجّل برقم موبايل
      // (نفس شرط السيرفر في admin.functions.ts).
      const hasAdminRole = Boolean(roles?.some((r) => r.role === "admin"));
      const phoneDigits = String(nextProfile?.phone ?? "").replace(/\D/g, "");
      // صاحب المنصة (رقمه في الإعدادات) بيدخل لوحة الإدارة مهما كان، عشان
      // أي مشكلة في قراءة الدور أو الكاش متقفلوش اللوحة على صاحبها.
      const isOwnerPhone = phoneDigits === SUPER_ADMIN_PHONE;
      // حسابات التسجيل بالموبايل بتتخزن بإيميل s<الرقم>@ibda2.app وبروفايلها
      // ساعات بيبقى من غير رقم — نفس اللي بيعمله السيرفر في ownerMatch.
      const email = String(emailHint ?? session?.user?.email ?? "").toLowerCase();
      const isOwnerEmail = new RegExp(`^s${SUPER_ADMIN_PHONE}@ibda2\\.app$`).test(email);
      const isOwner = isOwnerPhone || isOwnerEmail;
      // صاحب المنصة بيدخل مهما كان؛ غير كده لازم دور أدمن + رقم مسجّل.
      setIsAdmin(isOwner || (hasAdminRole && /^01\d{9}$/.test(phoneDigits)));
      loadedFor.current = userId;
    })();
    inFlight.current = { userId, promise };
    try {
      await promise;
    } finally {
      if (inFlight.current?.promise === promise) inFlight.current = null;
    }
  }

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      syncAuthCookie(Boolean(s?.user));
      if (s?.user) {
        setTimeout(() => {
          void load(s.user.id, false, s.user.email);
        }, 0);
      } else {
        loadedFor.current = null;
        setProfile(null);
        writeProfileCache(null);
        setIsAdmin(false);
      }
    });

    // بنقرا الجلسة من التخزين المحلي على طول: أوفلاين supabase بيرجّع null
    // لأنه بيحاول يجدّد التوكن على الشبكة، والمستخدم المسجّل مايتحولش لزائر.
    const cached = readCachedSession();
    // مهم: مبنقولش «خلص التحميل» غير بعد ما الدور والبروفايل يوصلوا،
    // وإلا بوابة /admin تشوف isAdmin=false لحظة وترجّع الأدمن للرئيسية.
    if (cached) {
      setSession(cached as never);
      void load(cached.user!.id, false, cached.user?.email).finally(() => setLoading(false));
    }
    supabase.auth.getSession().then(({ data }) => {
      const session = data.session ?? (isOffline() ? cached : null);
      if (session) setSession(session as never);
      if (session?.user) void load(session.user.id, false, session.user.email).finally(() => setLoading(false));
      else setLoading(false);
    });

    return () => sub.subscription.unsubscribe();
  }, []);

  const value: AuthState = {
    user: session?.user ?? null,
    session,
    profile,
    isAdmin,
    loading,
    refreshProfile: async () => {
      if (session?.user) await load(session.user.id, true, session.user.email);
    },
    signOut: async () => {
      await supabase.auth.signOut();
      syncAuthCookie(false);
      loadedFor.current = null;
      setProfile(null);
      setIsAdmin(false);
      setSession(null);
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/** كوكي فلاج (مش توكن): بيخلّي السيرفر يرسم هيكل التطبيق بدل الصفحة العامة للمسجّلين. */
function syncAuthCookie(on: boolean) {
  try {
    document.cookie = on
      ? "ms_auth=1; path=/; max-age=31536000; SameSite=Lax"
      : "ms_auth=; path=/; max-age=0; SameSite=Lax";
  } catch {
    /* الكوكي اختياري */
  }
}

export function useAuth() {
  return useContext(AuthContext);
}
