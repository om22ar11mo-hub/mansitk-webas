export const GRADES = [
  "الصف الأول الابتدائي",
  "الصف الثاني الابتدائي",
  "الصف الثالث الابتدائي",
  "الصف الرابع الابتدائي",
  "الصف الخامس الابتدائي",
  "الصف السادس الابتدائي",
  "الصف الأول الإعدادي",
  "الصف الثاني الإعدادي",
  "الصف الثالث الإعدادي",
  "الصف الأول الثانوي",
  "الصف الثاني الثانوي",
  "الصف الثالث الثانوي",
] as const;

export const DEVELOPERS = [
  { name: "عمر مصطفى", phone: "01552003888" },
  { name: "علاء عبد الحميد", phone: "01023680365" },
];

export const SUPER_ADMIN_EMAIL = (import.meta.env.VITE_SUPER_ADMIN_EMAIL ?? "om22ar11mo@gmail.com").toLowerCase();

/** رقم واتساب الإدارة لاستقبال طلبات الاستعادة والتواصل السريع (عمر عبدالحكيم). */
export const SUPPORT_WHATSAPP = "201009610022";
export const SUPPORT_WHATSAPP_NAME = "عمر عبدالحكيم";


/** Students sign in with their phone number; we map it to a stable internal email. */
export function phoneToEmail(phone: string) {
  return `s${phone.replace(/\D/g, "")}@ibda2.app`;
}
