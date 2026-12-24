// مشغّل MediaPipe Hand Landmarker بسيط: بيدّي ٢١ نقطة كل ما تيجي قراءة جديدة.
// مستخدم في صفحة تعلّم الإشارة (صفحة الترجمة عندها نسختها الخاصة ومش بنلمسها).
export type HandFrame = { pts: number[][]; W: number; H: number; t: number };

export type Tracker = { stop: () => void };

export async function startHandTracker(
  video: HTMLVideoElement,
  onFrame: (frame: HandFrame) => void,
  opts: { intervalMs?: number } = {},
): Promise<Tracker> {
  const bundleUrl = ["/mediapipe", "vision_bundle.mjs"].join("/");
  const vision: any = await import(/* @vite-ignore */ bundleUrl);
  const fileset = await vision.FilesetResolver.forVisionTasks("/mediapipe/wasm");
  const landmarker = await vision.HandLandmarker.createFromOptions(fileset, {
    runningMode: "VIDEO",
    numHands: 1,
    minHandDetectionConfidence: 0.4,
    minHandPresenceConfidence: 0.4,
    minTrackingConfidence: 0.4,
    baseOptions: { modelAssetPath: "/mediapipe/hand_landmarker.task", delegate: "CPU" },
  });

  let stopped = false;
  let raf = 0;
  let lastAt = 0;
  let lastVideoTime = -1;
  const interval = opts.intervalMs ?? 33;

  const loop = () => {
    if (stopped) return;
    const now = performance.now();
    if (video.readyState >= 2 && video.currentTime !== lastVideoTime && now - lastAt >= interval) {
      lastVideoTime = video.currentTime;
      lastAt = now;
      try {
        const res = landmarker.detectForVideo(video, now);
        const hands = res?.landmarks ?? [];
        if (hands.length > 0) {
          onFrame({
            pts: (hands[0] as { x: number; y: number; z: number }[]).map((p) => [p.x, p.y, p.z]),
            W: video.videoWidth || 640,
            H: video.videoHeight || 480,
            t: now,
          });
        }
      } catch {
        /* قراءة فاشلة — بنكمل */
      }
    }
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);

  return {
    stop: () => {
      stopped = true;
      cancelAnimationFrame(raf);
      try {
        landmarker.close?.();
      } catch {
        /* مش مشكلة */
      }
    },
  };
}
