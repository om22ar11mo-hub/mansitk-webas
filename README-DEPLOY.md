# منصتك — النسخة اللايف (www.mansitk.workers.dev)

الريبو ده فيه الكود الكامل للموقع اللايف. الفرع `live-snapshot` هو نسخة مطابقة للي شغال على الإنتاج.

## المكدس
- **TanStack Start** (React 19 + Vite) مع SSR
- **Cloudflare Workers** (الووركر اسمه `www`)
- **Supabase** (مشروع `smpgmphafkkaowdjwagn`) — Postgres + Auth + Storage
- **Cloudflare R2** لتخزين ملفات الكتب والفيديوهات (bucket: `books`)
- **Cloudflare KV / Service Worker** للتطبيق الأوفلاين

## النشر (بدون أي تغيير على الداتابيز)
```bash
npm install
npm run build                      # يبني .output + assets-manifest.json
npx wrangler deploy --var CRON_SECRET:<السر>   # ينشر الووركر www
```

> ⚠️ **مهم:** أي `wrangler deploy` من غير `--var CRON_SECRET=...` بيمسح المتغير من الووركر، وساعتها الـcron (استرجاع كلمات السر + المراقبة) بيرجع 403.

## متغيرات البيئة على الووركر (Secrets)
| الاسم | الاستخدام |
|---|---|
| `SUPABASE_URL` | عنوان مشروع سوبابيز |
| `SUPABASE_SERVICE_ROLE_KEY` | قراءة/كتابة على السيرفر فقط (ممنوع في الكلاينت) |
| `R2_ACCOUNT_ID` / `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` / `R2_BUCKET` | ملفات R2 |
| `CRON_SECRET` | حماية مسارات `/api/reset-cron` و`/api/health-cron` |
| `GEMINI_API_KEY` / `GROQ_API_KEY` | المساعد الذكي |
| `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` | مفاتيح عامة بتتحقن في البناء |

## ووركرات مساعدة
- `cron-worker/` → `mansitk-reset-cron` (كل ٥ دقايق: تنفيذ طلبات استرجاع كلمة السر)
- `monitor-worker/` → `mansitk-monitor` (كل ٥ دقايق: فحص `/api/health-cron` وتنبيه تليجرام لو فشل مرتين)

```bash
cd cron-worker    && npx wrangler deploy --config ./wrangler.toml
cd monitor-worker && npx wrangler deploy --config ./wrangler.toml
```

## المسارات المهمة
- `/` و`/library` و`/b/<slug>` و`/teachers` و`/teacher/<slug>` — صفحات عامة SSR للزوار ولجوجل
- `/library/<subject>/<grade>` — صفحات مواد/صفوف للبحث
- `/baccalaureate` و`/thanawya` — صفحات تجميعية
- `/sitemap.xml` — فهرس سايت ماب (٥ ملفات فرعية)
- `/healthz` و`/api/health-cron` — مراقبة
- `/api/book-file/<slug>` — تمرير الملفات (بتذكرة من حساب مسجّل)
- `/sw-v14.js` — الـservice worker (الأوفلاين)

## الداتابيز
ملفات الترحيل في `supabase/migrations/` — شغّلها بالترتيب على أي مشروع جديد.
