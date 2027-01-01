import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BookOpen, Download, Eye, FileText, X } from "lucide-react";
import { signedUrl } from "@/lib/media";
import { externalTargets } from "@/lib/external-links";
import { checkExternalLink } from "@/lib/link-check.functions";
import { Button } from "@/components/ui/button";
import { PdfViewer } from "@/components/PdfViewer";
import { useAuth } from "@/hooks/use-auth";
import { logActivity } from "@/lib/activity";

// ملف على R2 (path) أو لينك خارجي (href) — الاتنين بيظهروا بنفس الشكل:
// زرار مشاهدة جوّه المنصة + زرار تحميل، كل واحد بيظهر بس لو لينكه شغال فعلًا.
export function MaterialLink({
  path,
  title,
  href,
}: {
  path?: string | null;
  title: string;
  href?: string | null;
}) {
  const [reading, setReading] = useState(false);
  const { user } = useAuth();
  const external = href ? externalTargets(href) : null;
  const isPdf = !external && /\.pdf($|\?)/i.test(path || "");
  const link = useQuery({
    queryKey: ["material-url", path],
    queryFn: () => signedUrl(path as string, 60 * 60 * 6, title),
    enabled: !!path && !external,
  });
  const view = useQuery({
    queryKey: ["material-view", path],
    queryFn: () => signedUrl(path as string, 60 * 60 * 6),
    enabled: reading && !!path && !external,
  });

  // لينك خارجي ميت؟ بنعرف قبل ما نعرض أزرار تودّي الطالب لصفحة خطأ
  const alive = useQuery({
    queryKey: ["material-alive", href],
    queryFn: () => checkExternalLink({ data: { url: href as string } }),
    enabled: !!href,
    staleTime: 1000 * 60 * 60 * 6,
    retry: 0,
  });
  const dead = !!href && !!alive.data && !alive.data.ok;

  const embedUrl = external?.embed;
  const downloadUrl = external ? external.download : link.data;
  const openUrl = external?.open;
  const canRead = isPdf || !!embedUrl;

  function startReading() {
    setReading(true);
    void logActivity(user?.id, "material_open", title);
  }

  return (
    <>
      <div className="flex items-center gap-2 rounded-xl bg-card p-3 shadow-card">
        <FileText className="size-5 shrink-0 text-primary" />
        <span className="min-w-0 flex-1 truncate text-sm font-bold">{title}</span>

        {dead && (
          <span className="shrink-0 rounded-lg bg-surface px-2.5 py-1.5 text-[11px] font-bold text-[#8b7a68]">
            الملف مش متاح دلوقتي
          </span>
        )}
        {!dead && canRead && (
          <Button size="sm" onClick={startReading}>
            <Eye />مشاهدة
          </Button>
        )}
        {!dead && !canRead && openUrl && (
          <Button asChild size="sm" onClick={() => void logActivity(user?.id, "material_open", title)}>
            <a href={openUrl} target="_blank" rel="noreferrer">
              <Eye />مشاهدة
            </a>
          </Button>
        )}

        {!dead && downloadUrl && (
          <Button asChild size="sm" variant="secondary" aria-label={`تحميل ${title}`}>
            <a
              href={downloadUrl}
              target="_blank"
              rel="noreferrer"
              onClick={() => void logActivity(user?.id, "material_download", title)}
            >
              <Download />تحميل
            </a>
          </Button>
        )}
      </div>

      {reading && (
        <div className="fixed inset-0 z-[70] flex flex-col bg-background">
          <header className="flex items-center justify-between border-b border-border p-3">
            <h2 className="truncate font-extrabold">{title}</h2>
            <Button size="icon" variant="ghost" aria-label="إغلاق" onClick={() => setReading(false)}>
              <X />
            </Button>
          </header>
          <div className="min-h-0 flex-1 overflow-auto">
            {embedUrl ? (
              <iframe src={embedUrl} title={title} className="size-full min-h-[80vh] border-0" allow="autoplay" />
            ) : view.data ? (
              <PdfViewer url={view.data} />
            ) : (
              <p className="py-16 text-center text-muted-foreground">بنجهّزلك الملف… ثانية واحدة ⏳</p>
            )}
          </div>
        </div>
      )}
    </>
  );
}
