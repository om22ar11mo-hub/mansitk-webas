// عامل منفصل: تحليل الإيد بعيد عن خيط الشاشة (classic worker: الـwasm محتاج importScripts)
let lm = null;
self.onmessage = async ({ data }) => {
  try {
    if (data.type === "init") {
      const v = await import("/mediapipe/vision_bundle.mjs");
      const files = await v.FilesetResolver.forVisionTasks("/mediapipe/wasm");
      const make = (delegate) => v.HandLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: "/mediapipe/hand_landmarker.task", delegate },
        runningMode: "VIDEO", numHands: 2,
      });
      let delegate = "GPU";
      try { lm = await make("GPU"); } catch { delegate = "CPU"; lm = await make("CPU"); }
      self.postMessage({ type: "ready", delegate });
    } else if (lm) {
      const { bitmap, t } = data;
      const r = lm.detectForVideo(bitmap, t);
      const hands = r.landmarks.map((p, i) => ({ p: p.map((q) => [q.x, q.y]), side: r.handedness[i]?.[0]?.categoryName }));
      const W = bitmap.width, H = bitmap.height;
      bitmap.close();
      self.postMessage({ type: "hands", hands, W, H, t });
    }
  } catch (e) {
    data.bitmap?.close();
    self.postMessage({ type: "error", message: String(e) });
  }
};
