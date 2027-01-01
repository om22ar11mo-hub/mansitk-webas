/** سكريبت schema.org لصفحة واحدة — بيتحط جوه الصفحة نفسها فبيطلع في HTML للسيرفر. */
export function JsonLd({ data }: { data: Record<string, unknown> | Record<string, unknown>[] }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }}
    />
  );
}
