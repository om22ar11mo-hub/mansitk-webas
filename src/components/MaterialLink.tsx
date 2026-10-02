import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BookOpen, Download, FileText, X } from "lucide-react";
import { signedUrl } from "@/lib/media";
import { Button } from "@/components/ui/button";
import { PdfViewer } from "@/components/PdfViewer";

export function MaterialLink({ path, title }: { path: string; title: string }) {
  const [reading, setReading] = useState(false);
  const isPdf = /\.pdf($|\?)/i.test(path);
  const link = useQuery({
    queryKey: ["material-url", path],
    queryFn: () => signedUrl(path, 60 * 60 * 6, title),
  });
  const view = useQuery({
    queryKey: ["material-view", path],
    queryFn: () => signedUrl(path, 60 * 60 * 6),
    enabled: reading,
  });

  return (
    <>
      <div className="flex items-center gap-2 rounded-xl bg-card p-3 shadow-card">
        <FileText className="size-5 shrink-0 text-primary" />
        <span className="min-w-0 flex-1 truncate text-sm font-bold">{title}</span>
        {isPdf && (
          <Button size="sm" onClick={() => setReading(true)}>
            <BookOpen />اقرأ
          </Button>
        )}
        <Button asChild size="icon" variant="secondary" disabled={!link.data} aria-label={`تحميل ${title}`}>
          <a href={link.data ?? undefined} target="_blank" rel="noreferrer">
            <Download />
          </a>
        </Button>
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
            {view.data ? <PdfViewer url={view.data} /> : <p className="py-16 text-center text-muted-foreground">بنجهّزلك الملف… ثانية واحدة ⏳</p>}
          </div>
        </div>
      )}
    </>
  );
}
