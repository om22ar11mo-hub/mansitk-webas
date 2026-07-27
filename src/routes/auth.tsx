import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { GRADES, phoneToEmail } from "@/lib/consts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "تسجيل الدخول | ابدأ للتعلم" },
      { name: "description", content: "سجّل دخولك أو أنشئ حساب طالب جديد على منصة ابدأ للتعلم." },
      { property: "og:title", content: "تسجيل الدخول | ابدأ للتعلم" },
      { property: "og:description", content: "الدخول إلى منصة ابدأ للتعلم للطلاب والمشرفين." },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const [busy, setBusy] = useState(false);

  // student login
  const [loginPhone, setLoginPhone] = useState("");
  const [loginPass, setLoginPass] = useState("");

  // student signup
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [grade, setGrade] = useState("");
  const [pass, setPass] = useState("");

  // admin login
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPass, setAdminPass] = useState("");

  useEffect(() => {
    if (!loading && user) navigate({ to: "/" });
  }, [loading, user, navigate]);

  async function studentLogin(e: React.FormEvent) {
    e.preventDefault();
    if (!loginPhone.trim() || !loginPass) {
      toast.error("رقم الهاتف وكلمة المرور مطلوبان");
      return;
    }
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({
      email: phoneToEmail(loginPhone),
      password: loginPass,
    });
    setBusy(false);
    if (error) {
      toast.error("بيانات الدخول غير صحيحة");
      return;
    }
    toast.success("أهلاً بك 👋");
    navigate({ to: "/" });
  }

  async function studentSignup(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !phone.trim() || !grade || pass.length < 6) {
      toast.error("كل الحقول مطلوبة وكلمة المرور 6 أحرف على الأقل");
      return;
    }
    if (!/^0\d{10}$/.test(phone.trim())) {
      toast.error("أدخل رقم هاتف صحيح (11 رقم يبدأ بـ 0)");
      return;
    }
    setBusy(true);
    const { error } = await supabase.auth.signUp({
      email: phoneToEmail(phone),
      password: pass,
      options: {
        emailRedirectTo: window.location.origin,
        data: { name: name.trim(), phone: phone.trim(), grade },
      },
    });
    setBusy(false);
    if (error) {
      toast.error(
        error.message.includes("already")
          ? "رقم الهاتف مسجَّل بالفعل — سجّل الدخول"
          : "تعذّر إنشاء الحساب",
      );
      return;
    }
    toast.success("تم إنشاء حسابك 🎉");
    navigate({ to: "/" });
  }

  async function adminLogin(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({
      email: adminEmail.trim().toLowerCase(),
      password: adminPass,
    });
    setBusy(false);
    if (error) {
      toast.error("بيانات الدخول غير صحيحة");
      return;
    }
    toast.success("مرحباً بك أيها المشرف 🛡️");
    navigate({ to: "/admin" });
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="bg-header-gradient px-4 py-6 text-center shadow-card">
        <h1 className="text-2xl font-extrabold text-primary-foreground">🚀 ابدأ للتعلم</h1>
        <p className="mt-1 text-sm text-primary-foreground/80">منصتك التعليمية المتكاملة</p>
      </header>

      <div className="mx-auto max-w-md px-4 py-6">
        <Tabs defaultValue="login">
          <TabsList className="grid w-full grid-cols-3 bg-surface">
            <TabsTrigger value="login">دخول</TabsTrigger>
            <TabsTrigger value="signup">حساب جديد</TabsTrigger>
            <TabsTrigger value="admin">مشرف</TabsTrigger>
          </TabsList>

          <TabsContent value="login">
            <form onSubmit={studentLogin} className="space-y-3 rounded-2xl bg-card p-4 shadow-card">
              <h2 className="text-lg font-bold">🔑 دخول الطالب</h2>
              <Input
                placeholder="رقم الهاتف"
                inputMode="tel"
                value={loginPhone}
                onChange={(e) => setLoginPhone(e.target.value)}
              />
              <Input
                type="password"
                placeholder="كلمة المرور"
                value={loginPass}
                onChange={(e) => setLoginPass(e.target.value)}
              />
              <Button type="submit" disabled={busy} className="w-full">
                دخول
              </Button>
            </form>
          </TabsContent>

          <TabsContent value="signup">
            <form onSubmit={studentSignup} className="space-y-3 rounded-2xl bg-card p-4 shadow-card">
              <h2 className="text-lg font-bold">📝 تسجيل طالب جديد</h2>
              <Input placeholder="الاسم بالكامل" value={name} onChange={(e) => setName(e.target.value)} />
              <Input
                placeholder="رقم الهاتف"
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
              <Select value={grade} onValueChange={setGrade}>
                <SelectTrigger>
                  <SelectValue placeholder="السنة الدراسية" />
                </SelectTrigger>
                <SelectContent>
                  {GRADES.map((g) => (
                    <SelectItem key={g} value={g}>
                      {g}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                type="password"
                placeholder="كلمة المرور (6 أحرف على الأقل)"
                value={pass}
                onChange={(e) => setPass(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">كل الحقول إجبارية ✅</p>
              <Button type="submit" disabled={busy} className="w-full">
                إنشاء الحساب
              </Button>
            </form>
          </TabsContent>

          <TabsContent value="admin">
            <form onSubmit={adminLogin} className="space-y-3 rounded-2xl bg-card p-4 shadow-card">
              <div className="text-center text-4xl">🔒</div>
              <h2 className="text-center text-lg font-bold">دخول المشرفين</h2>
              <p className="text-center text-sm text-muted-foreground">منطقة محمية</p>
              <Input
                type="email"
                placeholder="البريد الإلكتروني"
                value={adminEmail}
                onChange={(e) => setAdminEmail(e.target.value)}
              />
              <Input
                type="password"
                placeholder="كلمة المرور"
                value={adminPass}
                onChange={(e) => setAdminPass(e.target.value)}
              />
              <Button type="submit" disabled={busy} className="w-full">
                🔓 دخول
              </Button>
            </form>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
