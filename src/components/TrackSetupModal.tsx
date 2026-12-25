import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { GRADES } from "@/lib/consts";
import { tracksForGrade, pathsOf, electivesOf } from "@/lib/tracks";
import { GOVERNORATE_NAMES, citiesOf } from "@/lib/egypt";
import { logActivity } from "@/lib/activity";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

/**
 * Blocking one-time setup shown to any signed-in student whose profile is
 * missing the study system / path / elective (accounts created before these
 * fields existed). Saves the answers to the profile.
 */
export function TrackSetupModal() {
  const { user, profile, loading, refreshProfile } = useAuth();
  const [grade, setGrade] = useState("");
  const [track, setTrack] = useState("");
  const [studyPath, setStudyPath] = useState("");
  const [elective, setElective] = useState("");
  const [governorate, setGovernorate] = useState("");
  const [city, setCity] = useState("");
  const [curriculumLang, setCurriculumLang] = useState("");
  const [religion, setReligion] = useState("");
  const [busy, setBusy] = useState(false);

  // الأزهر عربي دايمًا، فمش بنسأل عن اللغة فيه. البكالوريا والثانوية العامة فيهم مدارس لغات.
  const trackName = profile?.track ?? "";
  const needsLangAnswer = trackName !== "الأزهر";

  const needs =
    !loading &&
    !!user &&
    !!profile &&
    (!profile.track ||
      !profile.study_path ||
      !profile.elective ||
      !profile.governorate ||
      !profile.city ||
      (needsLangAnswer && !(profile as { curriculum_lang?: string | null }).curriculum_lang) ||
      !(profile as { religion?: string | null }).religion);
  if (!needs) return null;

  const needsGrade = !profile?.grade;
  const needsStudy = !profile?.track || !profile?.study_path || !profile?.elective;
  const needsPlace = !profile?.governorate || !profile?.city;
  // لغة المنهج والديانة: بيتسألوا مرة واحدة زي باقي البيانات
  const needsLang =
    needsLangAnswer && !(profile as { curriculum_lang?: string | null } | null)?.curriculum_lang;
  // الديانة اختيارية: بنسألها مرة واحدة، ولو سابها فاضية بنحفظ عادي ومش بنسأله تاني
  const needsReligion = !(profile as { religion?: string | null } | null)?.religion;

  async function save() {
    if (needsStudy && (!track || !studyPath || !elective)) {
      toast.error("اختر كل البيانات الدراسية المطلوبة");
      return;
    }
    if (needsPlace && (!governorate || !city)) {
      toast.error("اختر المحافظة والمدينة");
      return;
    }
    if (needsGrade && !grade) {
      toast.error("اختر السنة الدراسية");
      return;
    }
    if (needsLang && !curriculumLang) {
      toast.error("اختر لغة الدراسة");
      return;
    }
    if (needsReligion && !religion) {
      toast.error("اختر الديانة عشان نكمل");
      return;
    }

    setBusy(true);
    const { error } = await supabase
      .from("profiles")
      .update({
        ...(needsStudy ? { track, study_path: studyPath, elective } : {}),
        ...(needsPlace ? { governorate, city } : {}),
        ...(needsGrade ? { grade } : {}),
        ...(needsLang && curriculumLang ? { curriculum_lang: curriculumLang } : {}),
        ...(needsLangAnswer ? {} : { curriculum_lang: "عربي" }),
        ...(needsReligion && religion ? { religion } : {}),
      } as never)
      .eq("id", user!.id);
    setBusy(false);
    if (error) {
      toast.error("تعذّر الحفظ، حاول مرة أخرى");
      return;
    }
    void logActivity(
      user!.id,
      "حدّث بياناته",
      [needsStudy ? `${track} • ${studyPath} • ${elective}` : null, needsPlace ? `${governorate} — ${city}` : null]
        .filter(Boolean)
        .join(" | "),
    );
    await refreshProfile();
    toast.success("تم حفظ بياناتك ✅");
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-background/90 p-4 backdrop-blur-sm">
      <div className="max-h-[92vh] w-full max-w-sm space-y-3 overflow-y-auto rounded-3xl bg-card p-5 shadow-card">
        <h2 className="text-lg font-extrabold">📝 أكمل بياناتك</h2>
        <p className="text-sm text-muted-foreground">
          محتاجين نعرف محافظتك ومدينتك ونظامك الدراسي ولغة دراستك وديانتك عشان نظبط لك المحتوى. البيانات دي إجبارية.
        </p>

        {needsGrade && (
          <Select value={grade} onValueChange={setGrade}>
            <SelectTrigger>
              <SelectValue placeholder="السنة الدراسية" />
            </SelectTrigger>
            <SelectContent className="z-[80]">
              {GRADES.map((g) => (
                <SelectItem key={g} value={g}>
                  {g}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        {needsPlace && (
          <>
            <Select
              value={governorate}
              onValueChange={(v) => {
                setGovernorate(v);
                setCity("");
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="المحافظة" />
              </SelectTrigger>
              <SelectContent className="z-[80]">
                {GOVERNORATE_NAMES.map((g) => (
                  <SelectItem key={g} value={g}>
                    {g}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {governorate && (
              <Select value={city} onValueChange={setCity}>
                <SelectTrigger>
                  <SelectValue placeholder="المدينة / المركز" />
                </SelectTrigger>
                <SelectContent className="z-[80]">
                  {citiesOf(governorate).map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </>
        )}

        {needsStudy && (
          <>
            <Select
              value={track}
              onValueChange={(v) => {
                setTrack(v);
                setStudyPath("");
                setElective("");
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="النظام الدراسي (عام / أزهر / بكالوريا)" />
              </SelectTrigger>
              <SelectContent className="z-[80]">
                {tracksForGrade(grade).map((t) => (
                  <SelectItem key={t.name} value={t.name}>
                    {t.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {track && (
              <Select
                value={studyPath}
                onValueChange={(v) => {
                  setStudyPath(v);
                  setElective("");
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="المسار / الشعبة" />
                </SelectTrigger>
                <SelectContent className="z-[80]">
                  {pathsOf(track).map((p) => (
                    <SelectItem key={p.name} value={p.name}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}

            {studyPath && (
              <Select value={elective} onValueChange={setElective}>
                <SelectTrigger>
                  <SelectValue placeholder="المادة التخصصية" />
                </SelectTrigger>
                <SelectContent className="z-[80]">
                  {electivesOf(track, studyPath).map((s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </>
        )}

        {needsLang && (
          <Select value={curriculumLang} onValueChange={setCurriculumLang}>
            <SelectTrigger>
              <SelectValue placeholder="لغة الدراسة (عربي / إنجليزي / فرنسي)" />
            </SelectTrigger>
            <SelectContent className="z-[80]">
              {["عربي", "إنجليزي", "فرنسي"].map((l) => (
                <SelectItem key={l} value={l}>
                  {l}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        {needsReligion && (
          <>
            <Select value={religion} onValueChange={setReligion}>
              <SelectTrigger>
                <SelectValue placeholder="الديانة" />
              </SelectTrigger>
              <SelectContent className="z-[80]">
                {["مسلم", "مسيحي"].map((r) => (
                  <SelectItem key={r} value={r}>
                    {r}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              اختيارك للديانة بيحدد محتوى مادة الدين اللي يظهر لك، ومش بيظهر لأي حد تاني.
            </p>
          </>
        )}

        <Button className="w-full" disabled={busy} onClick={() => void save()}>
          حفظ ومتابعة
        </Button>
      </div>
    </div>
  );
}
