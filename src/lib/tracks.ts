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
