/** النظام الدراسي والمسارات والمواد التخصصية */

export interface StudyPath {
  name: string;
  /** المواد التخصصية (الاختيارية) لهذا المسار */
  electives: string[];
}

export interface StudyTrack {
  name: string;
  paths: StudyPath[];
}

export const TRACKS: StudyTrack[] = [
  {
    name: "البكالوريا",
    paths: [
      { name: "مسار الطب وعلوم الحياة", electives: ["الرياضيات", "الفيزياء"] },
      { name: "مسار الهندسة وعلوم الحاسب", electives: ["الكيمياء", "علوم الحاسب (البرمجة)"] },
      { name: "مسار الأعمال", electives: ["الإحصاء", "الجغرافيا"] },
      { name: "مسار الآداب والفنون", electives: ["الفلسفة والمنطق", "علم النفس والاجتماع"] },
    ],
  },
  {
    name: "الثانوية العامة",
    paths: [
      { name: "علمي علوم", electives: ["الأحياء", "الجيولوجيا"] },
      { name: "علمي رياضة", electives: ["الرياضيات التطبيقية", "الفيزياء"] },
      { name: "أدبي", electives: ["الفلسفة والمنطق", "علم النفس والاجتماع", "الجغرافيا"] },
    ],
  },
  {
    name: "الأزهر",
    paths: [
      { name: "علمي (أزهر)", electives: ["الأحياء", "الرياضيات", "الفيزياء"] },
      { name: "أدبي (أزهر)", electives: ["النحو والصرف", "التاريخ", "المنطق"] },
    ],
  },
];

export function pathsOf(track: string) {
  return TRACKS.find((t) => t.name === track)?.paths ?? [];
}

export function electivesOf(track: string, path: string) {
  return pathsOf(track).find((p) => p.name === path)?.electives ?? [];
}

export function trackLabel(
  track?: string | null,
  path?: string | null,
  elective?: string | null,
) {
  return [track, path, elective].filter(Boolean).join(" • ") || "—";
}

/** الأنظمة المتاحة لكل صف (نفس قاعدة المكتبة: مفيش "الثانوية العامة" في أولى وتانية). */
export function tracksForGrade(grade?: string | null): StudyTrack[] {
  if (grade === "الصف الأول الثانوي" || grade === "الصف الثاني الثانوي") {
    return TRACKS.filter((t) => t.name !== "الثانوية العامة");
  }
  return TRACKS;
}

/** المسارات المتاحة لنظام معيّن + "كل المسارات" (للفلاتر وتصنيف الكتب). */
export function sectionsForType(track?: string | null): string[] {
  const common = "كل المسارات";
  const paths = TRACKS.find((t) => t.name === track)?.paths.map((p) => p.name);
  return [common, ...(paths ?? TRACKS.flatMap((t) => t.paths.map((p) => p.name)))];
}

/**
 * اللقب اللي بننادي بيه الطالب حسب مساره: مسار الطب وعلوم الحياة «دكتور»،
 * مسار الهندسة وعلوم الحاسب «مهندس»، وأي مسار تاني بنناديه باسمه.
 */
export function honorificFor(path?: string | null, name?: string | null) {
  const p = path ?? "";
  if (p.includes("الطب")) return "دكتور";
  if (p.includes("الهندسة")) return "مهندس";
  return name?.trim() || "يا بطل";
}

/**
 * النداء الكامل اللي بيتقال للطالب: مسار الطب «يا دكتور»، الهندسة «يا باشمهندس»،
 * وغير كده باسمه. بيراعي إن الطالب في ثانوي فمش بنبالغ في الألقاب.
 */
export function vocativeFor(path?: string | null, name?: string | null) {
  const p = path ?? "";
  if (p.includes("الطب")) return "يا دكتور";
  if (p.includes("الهندسة")) return "يا باشمهندس";
  return name?.trim() ? `يا ${name.trim()}` : "يا هندسة";
}
