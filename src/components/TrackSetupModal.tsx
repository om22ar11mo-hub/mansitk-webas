import { useEffect, useState } from "react";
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
 * شاشة واحدة لإكمال بيانات الطالب: السن، الديانة، السنة، المسار، مادة التخصص
 * (وكمان لغة الدراسة والمحافظة/المدينة لو ناقصين). اللي متسجل عنده مش بيتسأل
 * عليه تاني، وأول ما يدوس «حفظ ومتابعة» بتقفل الشاشة ويكمّل على طول.
 */
export function TrackSetupModal() {
  const { user, profile, loading, refreshProfile } = useAuth();
  const [age, setAge] = useState("");
  const [religion, setReligion] = useState("");
  const [grade, setGrade] = useState("");
  const [track, setTrack] = useState("");
  const [studyPath, setStudyPath] = useState("");
  const [elective, setElective] = useState("");
  const [curriculumLang, setCurriculumLang] = useState("");
  const [governorate, setGovernorate] = useState("");
  const [city, setCity] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  // وضع التعديل: بيتفتح من «حسابي» حتى لو البيانات مكتملة
  const [force, setForce] = useState(false);

  const p = profile as
    | (typeof profile & {
        religion?: string | null;
        age?: number | null;
        curriculum_lang?: string | null;
      })
    | null;

  const missingAge = !p?.age;
  const missingReligion = !p?.religion;
  const missingGrade = !p?.grade;
  const missingStudy = !p?.track || !p?.study_path || !p?.elective;
  const missingLang = p?.track !== "الأزهر" && !p?.curriculum_lang;
  const missingPlace = !p?.governorate || !p?.city;
  const missing = missingAge || missingReligion || missingGrade || missingStudy || missingLang || missingPlace;

  // في وضع التعديل بنعرض كل الحقول بتعبئة القيم الحالية
  const needsAge = force || missingAge;
  const needsReligion = force || missingReligion;
  const needsGrade = force || missingGrade;
  const needsStudy = force || missingStudy;
  const needsLang = force || missingLang;
  const needsPlace = force || missingPlace;
  const needs = force || missing;

  // فتح الشاشة يدويًا من «حسابي» + تعبئة القيم الموجودة
  useEffect(() => {
    const open = () => {
      setSaved(false);
      setForce(true);
      setAge(p?.age ? String(p.age) : "");
      setReligion(p?.religion ?? "");
      setGrade(p?.grade ?? "");
      setTrack(p?.track ?? "");
      setStudyPath(p?.study_path ?? "");
      setElective(p?.elective ?? "");
      setCurriculumLang(p?.curriculum_lang ?? "");
      setGovernorate(p?.governorate ?? "");
      setCity(p?.city ?? "");
    };
    window.addEventListener("mansitk:open-profile-setup", open);
    return () => window.removeEventListener("mansitk:open-profile-setup", open);
  }, [p?.age, p?.religion, p?.grade, p?.track, p?.study_path, p?.elective, p?.curriculum_lang, p?.governorate, p?.city]);

  if (saved || loading || !user || !profile || !needs) return null;

  // السنة المتاحة للاختيار: المسجلة عنده، أو اللي بيختارها دلوقتي
  const gradeForTracks = p?.grade || grade;

  async function save() {
    if (needsAge) {
      const years = Number(age);
      if (!age || !Number.isFinite(years) || years < 10 || years > 30) {
        toast.error("اكتب سنك بالأرقام (من ١٠ لـ٣٠)");
        return;
      }
    }
    if (needsReligion && !religion) {
      toast.error("اختار الديانة");
      return;
    }
    if (needsGrade && !grade) {
      toast.error("اختار السنة الدراسية");
      return;
    }
    if (needsStudy && (!track || !studyPath || !elective)) {
      toast.error("اختار المسار ومادة التخصص");
      return;
    }
    if (needsLang && !curriculumLang) {
      toast.error("اختار لغة الدراسة");
      return;
    }
    if (needsPlace && (!governorate || !city)) {
      toast.error("اختار المحافظة والمدينة");
      return;
    }

    setBusy(true);
    // في وضع التعديل بنحفظ كل الحقول (كلها معروضة ومتعبّية).
    // في الوضع العادي بنحفظ الحقول الناقصة بس — عشان ما نمسحش اللي متسجل.
    const patch = force
      ? {
          age: Number(age),
          religion,
          grade,
          track,
          study_path: studyPath,
          elective,
          curriculum_lang: track === "الأزهر" ? "عربي" : curriculumLang,
          governorate,
          city,
        }
      : {
          ...(missingAge ? { age: Number(age) } : {}),
          ...(missingReligion ? { religion } : {}),
          ...(missingGrade ? { grade } : {}),
          ...(missingStudy ? { track, study_path: studyPath, elective } : {}),
          ...(missingLang ? { curriculum_lang: curriculumLang } : {}),
          ...(!missingLang && p?.track === "الأزهر" ? { curriculum_lang: "عربي" } : {}),
          ...(missingPlace ? { governorate, city } : {}),
        };
    const { error } = await supabase
      .from("profiles")
      .update(patch as never)
      .eq("id", user!.id);
    if (error) {
      setBusy(false);
      console.warn("profile save failed", error);
      toast.error(`تعذّر الحفظ: ${error.message}`);
      return;
    }
    void logActivity(
      user!.id,
      "حدّث بياناته",
      [
        needsAge ? `السن: ${age}` : null,
        needsReligion ? religion : null,
        needsStudy ? `${track} • ${studyPath} • ${elective}` : null,
        needsPlace ? `${governorate} — ${city}` : null,
      ]
        .filter(Boolean)
        .join(" | "),
    );
    await refreshProfile();
    setBusy(false);
    // الشاشة بتقفل على طول بعد الحفظ، مش بتستنى إعادة التحميل
    setSaved(true);
    toast.success("تم حفظ بياناتك ✅");
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-background/90 p-4 backdrop-blur-sm">
      <div className="max-h-[92vh] w-full max-w-sm space-y-3 overflow-y-auto rounded-3xl bg-card p-5 shadow-card">
        <h2 className="text-lg font-extrabold">📝 أكمل بياناتك</h2>
        <p className="text-sm text-muted-foreground">
          محتاجين البيانات دي مرة واحدة بس عشان نظبط المحتوى والمساعد يناديك صح.
        </p>

        {force && <p className="text-[11px] font-bold text-primary">بتعدّل بياناتك — عدّل اللي تحبه واضغط حفظ.</p>}

        {needsAge && (
          <input
            type="number"
            inputMode="numeric"
            min={10}
            max={30}
            value={age}
            onChange={(e) => setAge(e.target.value)}
            placeholder="السن (بالسنين)"
            className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-primary"
          />
        )}

        {needsReligion && (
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
        )}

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
                <SelectValue placeholder="النظام الدراسي (بكالوريا / أزهر…)" />
              </SelectTrigger>
              <SelectContent className="z-[80]">
                {tracksForGrade(gradeForTracks).map((t) => (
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
                  <SelectValue placeholder="المسار" />
                </SelectTrigger>
                <SelectContent className="z-[80]">
                  {pathsOf(track).map((x) => (
                    <SelectItem key={x.name} value={x.name}>
                      {x.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}

            {studyPath && (
              <Select value={elective} onValueChange={setElective}>
                <SelectTrigger>
                  <SelectValue placeholder="مادة التخصص" />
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
                  <SelectValue placeholder="المدينة" />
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

        <Button className="w-full" disabled={busy} onClick={() => void save()}>
          {busy ? "بيحفظ…" : "حفظ ومتابعة"}
        </Button>
      </div>
    </div>
  );
}
