/// <reference lib="webworker" />
// كشف الإيد برّه الـmain thread: الفريم بيوصل ImageBitmap، بيتصغّر على OffscreenCanvas،
// والموديل بيرجّع ٢١ نقطة. كده الرسم والواجهة بيفضلوا سلسين حتى لو الموديل بطيء.
// لو المتصفح مش بيدعم OffscreenCanvas (Safari أقل من ١٦٫٤) الملف ده مش بيتبني أصلًا
// والواجهة بتشتغل على المسار القديم جوه الصفحة.

type DetectMsg = { type: "detect"; id: number; bitmap: ImageBitmap; ts: number };

const SRC_W = 128;
const SRC_H = 96;

let landmarker: any = null;
let off: OffscreenCanvas | null = null;
let ctx2d: OffscreenCanvasRenderingContext2D | null = null;

const post = (msg: unknown, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(msg, transfer);

// ملف الـwasm بتاع MediaPipe سكربت عادي بيعرّف ModuleFactory على الـglobal،
// وMediaPipe في الـmain thread بيحمّله بوسم <script>. في الـworker مفيش document،
// فبنحمّله بنفسنا (fetch + دالة) وبنحط الـModuleFactory على الـglobal،
// وبنخلّي importScripts فاضي عشان ميجربش الطريقة القديمة.
(self as any).importScripts = () => {};

async function ensureFactory() {
  if ((self as any).ModuleFactory) return;
  const url = "/mediapipe/wasm/vision_wasm_internal.js";
  const src = await (await fetch(url)).text();
  const factory = new Function(`${src}\n;return typeof ModuleFactory === "function" ? ModuleFactory : null;`)();
  if (typeof factory !== "function") throw new Error("factory-missing");
  (self as any).ModuleFactory = factory;
}

async function make(delegate: "GPU" | "CPU") {
  await ensureFactory();
  const bundleUrl = ["/mediapipe", "vision_bundle.mjs"].join("/");
  const vision: any = await import(/* @vite-ignore */ bundleUrl);
  const fileset = await vision.FilesetResolver.forVisionTasks("/mediapipe/wasm");
  return vision.HandLandmarker.createFromOptions(fileset, {
    runningMode: "VIDEO" as const,
    numHands: 1,
    minHandDetectionConfidence: 0.4,
    minHandPresenceConfidence: 0.4,
    minTrackingConfidence: 0.4,
    baseOptions: { modelAssetPath: "/mediapipe/hand_landmarker.task", delegate },
  });
}

// الـdelegate بييجي من الـmain thread بعد البنشمارك اللي بيعمله هناك،
// فمش بنخمّن هنا ولا بنعمل بنشمارك تاني — بنستخدم نفس اختيار الجهاز.
async function boot(delegate: "GPU" | "CPU") {
  try {
    landmarker = await make(delegate);
    post({ type: "ready", delegate });
  } catch (e) {
    if (delegate === "GPU") {
      try {
        landmarker = await make("CPU");
        post({ type: "ready", delegate: "CPU" });
        return;
      } catch (e2) {
        post({ type: "boot-error", message: String(e2).slice(0, 200) });
        return;
      }
    }
    post({ type: "boot-error", message: String(e).slice(0, 200) });
  }
}

self.onmessage = (ev: MessageEvent) => {
  const m = ev.data as DetectMsg | { type: "init"; delegate?: "GPU" | "CPU" };
  if (m && m.type === "init") {
    void boot(m.delegate === "GPU" ? "GPU" : "CPU");
    return;
  }
  if (!m || m.type !== "detect") return;
  const d = m as DetectMsg;
  const t0 = performance.now();
  try {
    if (!landmarker) throw new Error("model-not-ready");
    if (!off) {
      off = new OffscreenCanvas(SRC_W, SRC_H);
      ctx2d = off.getContext("2d");
    }
    if (!ctx2d) throw new Error("no-2d-context");
    ctx2d.drawImage(d.bitmap, 0, 0, SRC_W, SRC_H);
    d.bitmap.close();
    const res = landmarker.detectForVideo(off, d.ts);
    post({ type: "result", id: d.id, landmarks: res?.landmarks ?? [], ms: Math.round(performance.now() - t0) });
  } catch (e) {
    try {
      d.bitmap.close();
    } catch {
      /* اتقفلت خلاص */
    }
    post({ type: "result-error", id: d.id, message: String(e).slice(0, 200) });
  }
};

// الـboot بيبدأ لما الـmain thread يبعت الـdelegate المختار
