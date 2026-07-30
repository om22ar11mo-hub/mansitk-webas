/** Arabic display names for app routes (used in the student monitoring system). */
export function pageName(pathname: string): string {
  const p = pathname.replace(/\/+$/, "") || "/";
  if (p === "/") return "الرئيسية";
  if (p.startsWith("/library")) return "المكتبة";
  if (p.startsWith("/read/")) return "قراءة كتاب";
  if (p.startsWith("/chat")) return "الدردشة";
  if (p.startsWith("/support")) return "الدعم الفني";
  if (p.startsWith("/account")) return "حسابي";
  if (p.startsWith("/teachers")) return "قنوات المدرسين";
  if (p.startsWith("/quran")) return "آيات قرآنية";
  if (p.startsWith("/hadith")) return "أحاديث شريفة";
  if (p.startsWith("/announcements")) return "الإعلانات";
  if (p.startsWith("/admin")) return "لوحة الإدارة";
  if (p.startsWith("/auth")) return "تسجيل الدخول";
  return p;
}

/** "3 د 12 ث" */
export function humanDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} ث`;
  const m = Math.floor(s / 60);
  const rest = s % 60;
  if (m < 60) return rest ? `${m} د ${rest} ث` : `${m} د`;
  const h = Math.floor(m / 60);
  return `${h} س ${m % 60} د`;
}
