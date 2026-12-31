/** المنصة ثانوي بس: ابتدائي وإعدادي اتشالوا خلاص من كل القوايم والفلاتر. */
export const GRADES = ["الصف الأول الثانوي", "الصف الثاني الثانوي", "الصف الثالث الثانوي"] as const;

/** الأنظمة الدراسية المعتمدة. "عام" اتشال واستبدل بـ"الثانوية العامة". */
export const BOOK_TYPES = ["البكالوريا", "الثانوية العامة", "الأزهر"] as const;

/**
 * الأنظمة المتاحة لكل صف:
 * - أولى وتانية ثانوي: بكالوريا أو أزهر (مفيش عام).
 * - تالتة ثانوي: الثانوية العامة (عام) أو بكالوريا أو أزهر.
 * - من غير صف: كل الأنظمة.
 */
export function bookTypesForGrade(grade?: string | null): string[] {
  if (grade === "الصف الثالث الثانوي") return ["الثانوية العامة", "البكالوريا", "الأزهر"];
  if (grade === "الصف الأول الثانوي" || grade === "الصف الثاني الثانوي") return ["البكالوريا", "الأزهر"];
  return ["البكالوريا", "الثانوية العامة", "الأزهر"];
}

export const DEVELOPERS = [
  { name: "عمر مصطفى", phone: "01552003888" },
  { name: "علاء عبد الحميد", phone: "01023680365" },
];

export const SUPER_ADMIN_EMAIL = (import.meta.env.VITE_SUPER_ADMIN_EMAIL ?? "om22ar11mo@gmail.com").toLowerCase();

/** رقم صاحب المنصة — الإشراف بيتحدد بالأرقام، وده الرقم اللي مينفعش يتشال. */
export const SUPER_ADMIN_PHONE = (import.meta.env.VITE_SUPER_ADMIN_PHONE ?? "01552003888").replace(/\D/g, "");

/** رقم واتساب الإدارة لاستقبال طلبات الاستعادة والتواصل السريع (عمر عبدالحكيم). */
export const SUPPORT_WHATSAPP = "201009610022";
export const SUPPORT_WHATSAPP_NAME = "عمر عبدالحكيم";


/** Students sign in with their phone number; we map it to a stable internal email. */
export function phoneToEmail(phone: string) {
  return `s${phone.replace(/\D/g, "")}@ibda2.app`;
}

/**
 * خانة الدخول بتاخد رقم موبايل أو إيميل: لو المستخدم كتب إيميل (فيه @)
 * بنستخدمه زي ما هو، غير كده بنحوّل الرقم للإيميل الداخلي.
 */
export function loginIdentifier(value: string) {
  const v = value.trim();
  return v.includes("@") ? v.toLowerCase() : phoneToEmail(v);
}
