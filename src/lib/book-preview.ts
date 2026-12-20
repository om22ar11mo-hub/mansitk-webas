/**
 * توليد معاينة (أول ٣ صفحات) من ملف PDF — بيتنفذ في متصفح الأدمن وقت الرفع،
 * عشان الزائر ميوصلش للملف الأصلي من الشبكة خالص.
 */
export async function buildPreviewPdf(file: File | Blob, pages = 3): Promise<Blob | null> {
  try {
    const { PDFDocument } = await import("pdf-lib");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const src = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
    const out = await PDFDocument.create();
    const count = Math.min(pages, src.getPageCount());
    const copied = await out.copyPages(src, Array.from({ length: count }, (_, i) => i));
    for (const p of copied) out.addPage(p);
    const saved = await out.save();
    return new Blob([saved as unknown as BlobPart], { type: "application/pdf" });
  } catch (err) {
    console.error("preview build failed", err);
    return null;
  }
}
