// تصدير مستند عربي منسّق كـPDF: بنفتح صفحة مطبوعة بالمحتوى وبنستدعي طباعة المتصفح
// (المستخدم بيختار «حفظ كـ PDF»). كده الحروف العربية بتطلع صح متصلة وباتجاه صحيح.
export type PdfSection = { heading?: string; lines: string[] };

function stamp() {
  const d = new Date();
  const date = d.toLocaleDateString("ar-EG", { day: "numeric", month: "long", year: "numeric" });
  const time = d.toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" });
  return `${date} — ${time}`;
}

export function exportDocToPdf(title: string, sections: PdfSection[], footer?: string) {
  const esc = (t: string) =>
    t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  const body = sections
    .map((s) => {
      const h = s.heading ? `<h2>${esc(s.heading)}</h2>` : "";
      const lines = s.lines
        .filter((l) => l !== undefined && l !== null && String(l).trim() !== "")
        .map((l) => `<p>${esc(String(l))}</p>`)
        .join("");
      return h + lines;
    })
    .join("");

  const html = `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8">
<title>${esc(title)}</title>
<style>
  @page { size: A4; margin: 14mm; }
  body { font-family: "Segoe UI", Tahoma, Arial, system-ui, sans-serif; color: #111; line-height: 1.95; font-size: 13px; }
  h1 { font-size: 20px; margin: 0 0 2px; }
  h2 { font-size: 15px; margin: 16px 0 6px; padding-bottom: 4px; border-bottom: 1px solid #ddd; }
  p { margin: 4px 0; white-space: pre-wrap; }
  .muted { color: #666; font-size: 11px; }
  .brand { font-weight: 800; color: #1d4ed8; }
</style></head><body>
<p class="brand">منصتك</p>
<h1>${esc(title)}</h1>
<p class="muted" dir="rtl">${esc(stamp())}</p>
${body}
${footer ? `<p class="muted" style="margin-top:18px">${esc(footer)}</p>` : ""}
<script>window.onload = function () { setTimeout(function () { window.print(); }, 350); };</script>
</body></html>`;

  const w = window.open("", "_blank");
  if (!w) {
    // المتصفح منع النافذة الجديدة
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    window.location.href = url;
    return;
  }
  w.document.open();
  w.document.write(html);
  w.document.close();
}
