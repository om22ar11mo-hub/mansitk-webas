// بيكتب قائمة ملفات /assets بعد البناء، عشان الـservice worker يخزّنها كلها
// والتنقّل بين الصفحات يشتغل أوفلاين من أول مرة.
import { readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dir = ".output/public/assets";
const out = ".output/public/assets-manifest.json";
try {
  const files = readdirSync(dir)
    .filter((f) => /\.(js|css|mjs)$/.test(f))
    .map((f) => `/assets/${f}`);
  writeFileSync(out, JSON.stringify({ files }));
  console.log(`assets-manifest: ${files.length} files`);
} catch (error) {
  console.error("assets-manifest failed:", error.message);
}
