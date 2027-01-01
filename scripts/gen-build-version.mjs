// بيولّد نسخة البناء (كوميت + وقت) وعدد صور الأبجدية، عشان /api/health يقول
// النسخة اللي شغالة فعلًا من غير ما يلمس أي سر.
import { execSync } from "node:child_process";
import { readdirSync, writeFileSync } from "node:fs";

let sha = "nogit";
try {
  sha = execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] })
    .toString()
    .trim();
} catch {
  sha = "nogit";
}

let signImages = 0;
try {
  signImages = readdirSync("public/sign").filter((f) => /\.png$/i.test(f)).length;
} catch {
  signImages = 0;
}

const version = `${sha}-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "")}`;
const out = `// ملف مولَّد أوتوماتيك وقت البناء — ما تعدّلوش بإيدك.
export const BUILD_VERSION = ${JSON.stringify(version)};
export const SIGN_IMAGE_COUNT = ${signImages};
`;
writeFileSync("src/lib/build-version.ts", out);
console.log(`build-version: ${version} (sign images: ${signImages})`);
