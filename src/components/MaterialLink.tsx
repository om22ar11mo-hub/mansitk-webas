import { useQuery } from "@tanstack/react-query";
import { Download, FileText } from "lucide-react";
import { signedUrl } from "@/lib/media";
import { Button } from "@/components/ui/button";

export function MaterialLink({ path, title }: { path: string; title: string }) {
  const link = useQuery({
    queryKey: ["material-url", path],
    queryFn: () => signedUrl(path, 60 * 60 * 6, title),
  });

  return (
    <div className="flex items-center gap-3 rounded-xl bg-card p-3 shadow-card">
      <FileText className="size-5 shrink-0 text-primary" />
      <span className="min-w-0 flex-1 truncate text-sm font-bold">{title}</span>
      <Button asChild size="icon" variant="secondary" disabled={!link.data} aria-label={`تحميل ${title}`}>
        <a href={link.data ?? undefined} target="_blank" rel="noreferrer">
          <Download />
        </a>
      </Button>
    </div>
  );
}