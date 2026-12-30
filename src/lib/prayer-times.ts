// مواقيت الصلاة من Aladhan API (مجاني) — طريقة الحساب ٥ = الهيئة المصرية العامة للمساحة.
// بنستخدم عاصمة المحافظة لأن الـAPI بياخد اسم مدينة.
const CITY_BY_GOV: Record<string, string> = {
  القاهرة: "Cairo",
  الجيزة: "Giza",
  الإسكندرية: "Alexandria",
  الدقهلية: "Mansoura",
  "البحر الأحمر": "Hurghada",
  البحيرة: "Damanhour",
  الفيوم: "Fayoum",
  الغربية: "Tanta",
  الإسماعيلية: "Ismailia",
  المنوفية: "Shebin El-Kom",
  المنيا: "Minya",
  القليوبية: "Banha",
  "الوادي الجديد": "Kharga",
  السويس: "Suez",
  أسوان: "Aswan",
  أسيوط: "Asyut",
  "بني سويف": "Beni Suef",
  بورسعيد: "Port Said",
  دمياط: "Damietta",
  الشرقية: "Zagazig",
  "جنوب سيناء": "Sharm El-Sheikh",
  "كفر الشيخ": "Kafr El-Sheikh",
  مطروح: "Marsa Matruh",
  الأقصر: "Luxor",
  قنا: "Qena",
  "شمال سيناء": "Arish",
  سوهاج: "Sohag",
};

export type Timings = { Fajr: string; Dhuhr: string; Asr: string; Maghrib: string; Isha: string };
const ORDER: (keyof Timings)[] = ["Fajr", "Dhuhr", "Asr", "Maghrib", "Isha"];
export const PRAYER_LABEL: Record<keyof Timings, string> = {
  Fajr: "الفجر",
  Dhuhr: "الظهر",
  Asr: "العصر",
  Maghrib: "المغرب",
  Isha: "العشاء",
};

export const cityForGovernorate = (gov?: string | null) =>
  (gov && CITY_BY_GOV[gov]) || CITY_BY_GOV["القاهرة"];

/** بيرجّع مواقيت النهاردة (٢٤ ساعة) للمحافظة. */
export async function fetchTimings(gov?: string | null): Promise<Timings | null> {
  const city = cityForGovernorate(gov);
  const url = `https://api.aladhan.com/v1/timingsByCity?city=${encodeURIComponent(city)}&country=Egypt&method=5`;
  const res = await fetch(url);
  if (!res.ok) return null;
  const json = (await res.json()) as { data?: { timings?: Record<string, string> } };
  const t = json.data?.timings;
  if (!t) return null;
  const clean = (v: string) => v.slice(0, 5);
  return {
    Fajr: clean(t.Fajr),
    Dhuhr: clean(t.Dhuhr),
    Asr: clean(t.Asr),
    Maghrib: clean(t.Maghrib),
    Isha: clean(t.Isha),
  };
}

/** الصلاة الجاية وكام دقيقة فاضلة. */
export function nextPrayer(timings: Timings, now = new Date()) {
  const minutes = now.getHours() * 60 + now.getMinutes();
  for (const key of ORDER) {
    const [h, m] = timings[key].split(":").map(Number);
    const at = h * 60 + m;
    if (at > minutes) return { key, label: PRAYER_LABEL[key], at: timings[key], inMinutes: at - minutes };
  }
  const [h, m] = timings.Fajr.split(":").map(Number);
  return { key: "Fajr" as const, label: PRAYER_LABEL.Fajr, at: timings.Fajr, inMinutes: 24 * 60 - minutes + h * 60 + m };
}
