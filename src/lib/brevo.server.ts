// إرسال بريد من المنصة عن طريق Brevo (خطة مجانية، المرسل متأكد:
// «منصتك <om22ar11mo@gmail.com>»). المفتاح سر على الـWorker: BREVO_API_KEY.
const SENDER = { name: "منصتك", email: "om22ar11mo@gmail.com" };

export function emailConfigured() {
  return Boolean(process.env.BREVO_API_KEY);
}

export async function sendEmail(opts: {
  to: string;
  toName?: string;
  subject: string;
  html: string;
  text?: string;
}) {
  const key = process.env.BREVO_API_KEY;
  if (!key) return { ok: false as const, error: "NO_PROVIDER" };
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "api-key": key,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      sender: SENDER,
      to: [{ email: opts.to, name: opts.toName || undefined }],
      subject: opts.subject,
      htmlContent: opts.html,
      textContent: opts.text || undefined,
    }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    return { ok: false as const, error: `BREVO_${res.status}`, detail: detail.slice(0, 300) };
  }
  return { ok: true as const };
}

/** قالب بسيط بالعربي — نفس هوية المنصة (أزرق/كحلي). */
export function emailShell(title: string, bodyHtml: string) {
  return `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#0b1220;font-family:'Segoe UI',Tahoma,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0b1220;padding:24px 12px">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#111a2e;border-radius:18px;overflow:hidden">
<tr><td style="background:#1d4ed8;padding:18px 22px;color:#fff;font-size:18px;font-weight:800">منصتك</td></tr>
<tr><td style="padding:22px;color:#e8eefc;font-size:15px;line-height:1.9">
<div style="font-size:17px;font-weight:800;margin-bottom:10px">${title}</div>
${bodyHtml}
</td></tr>
<tr><td style="padding:14px 22px;color:#8fa3c8;font-size:12px;background:#0e1728">
منصتك — منصة المذاكرة المجانية لطلاب الثانوي.
</td></tr>
</table>
</td></tr></table></body></html>`;
}
