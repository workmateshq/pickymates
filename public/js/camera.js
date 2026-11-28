// Pickymates camera: your live face in your token, and a headshot snapped at the buzzer.
// The framing and background removal come from Photomates: MediaPipe's FaceDetector keeps your head in the middle of
// the picture, and its SelfieSegmenter cuts you out of the background (soft, feathered edges). If the models can't
// load, you still get a plain, centred picture; with no camera (or it's blocked) there's no picture at all and the
// game shows your avatar instead.
(function (root) {
  const VISION_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.2';
  const SEGMENTER_MODEL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';
  const FACE_MODEL = 'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/latest/blaze_face_short_range.tflite';
  const PROC_W = 640; // camera frames are processed at this size
  const PROC_H = 360;
  const PROC_FPS = 15;
  // Background removal: only pixels the model is fairly sure are you are kept, and the edge is feathered.
  const KEEP_FROM = 0.5;
  const KEEP_FULL = 0.8;
  const FEATHER_PX = 2.2;

  const cam = {
    stream: null,
    video: document.createElement('video'),
    status: 'off', // 'off' | 'starting' | 'live' (with background removal) | 'plain' (camera, no models) | 'blocked' | 'none'
    segmenter: null,
    faces: null,
    small: Object.assign(document.createElement('canvas'), { width: PROC_W, height: PROC_H }),
    alpha: Object.assign(document.createElement('canvas'), { width: PROC_W, height: PROC_H }), // you = opaque
    soft: Object.assign(document.createElement('canvas'), { width: PROC_W, height: PROC_H }), // feathered
    work: Object.assign(document.createElement('canvas'), { width: 256, height: 256 }),
    alphaData: null,
    crop: { x: PROC_W / 2 - PROC_H / 2, y: 0, s: PROC_H }, // the square around your head, smoothed
    face: null,
    frame: 0,
    lastTs: 0,
    lastProc: 0,
    raf: 0,
  };
  cam.video.muted = true;
  cam.video.playsInline = true;
  const smallCtx = cam.small.getContext('2d');
  const alphaCtx = cam.alpha.getContext('2d');
  const softCtx = cam.soft.getContext('2d');
  const workCtx = cam.work.getContext('2d');

  let visionLoading = null;
  function loadVision() {
    if (!visionLoading) {
      visionLoading = (async () => {
        const vision = await import(`${VISION_URL}/vision_bundle.mjs`);
        const files = await vision.FilesetResolver.forVisionTasks(`${VISION_URL}/wasm`);
        const make = async (Task, model, extra) => {
          try {
            return await Task.createFromOptions(files, { baseOptions: { modelAssetPath: model, delegate: 'GPU' }, runningMode: 'VIDEO', ...extra });
          } catch {
            return Task.createFromOptions(files, { baseOptions: { modelAssetPath: model, delegate: 'CPU' }, runningMode: 'VIDEO', ...extra });
          }
        };
        cam.segmenter = await make(vision.ImageSegmenter, SEGMENTER_MODEL, { outputCategoryMask: false, outputConfidenceMasks: true });
        cam.faces = await make(vision.FaceDetector, FACE_MODEL, { minDetectionConfidence: 0.5 });
      })();
      visionLoading.catch(() => { visionLoading = null; });
    }
    return visionLoading;
  }

  // The middle 16:9 of the camera picture (4:3 cameras are cropped rather than stretched).
  function cameraRect() {
    const vw = cam.video.videoWidth;
    const vh = cam.video.videoHeight;
    const want = PROC_W / PROC_H;
    if (vw / vh > want) {
      const w = vh * want;
      return { sx: (vw - w) / 2, sy: 0, sw: w, sh: vh };
    }
    const h = vw / want;
    return { sx: 0, sy: (vh - h) / 2, sw: vw, sh: h };
  }

  // A headshot: the square around your face, your head a little above the middle.
  function updateCrop() {
    const f = cam.face;
    let target;
    if (f) {
      const s = Math.min(PROC_H, Math.max(120, f.width * 2.4));
      target = { s, x: f.originX + f.width / 2 - s / 2, y: f.originY + f.height * 0.5 - s * 0.46 };
    } else {
      target = { s: PROC_H * 0.8, x: PROC_W / 2 - PROC_H * 0.4, y: PROC_H * 0.05 };
    }
    // Stay inside the picture, so shoulders run to the bottom edge instead of stopping short.
    target.x = Math.max(0, Math.min(PROC_W - target.s, target.x));
    target.y = Math.max(0, Math.min(PROC_H - target.s, target.y));
    const c = cam.crop;
    const k = 0.15;
    c.s += (target.s - c.s) * k;
    c.x += (target.x - c.x) * k;
    c.y += (target.y - c.y) * k;
  }

  function processFrame(now) {
    if (cam.video.readyState < 2 || !cam.video.videoWidth) return;
    const r = cameraRect();
    smallCtx.drawImage(cam.video, r.sx, r.sy, r.sw, r.sh, 0, 0, PROC_W, PROC_H);
    if (cam.status !== 'live') return;
    const ts = Math.max(cam.lastTs + 1, Math.round(now));
    cam.lastTs = ts;
    cam.segmenter.segmentForVideo(cam.small, ts, (result) => {
      const m = result.confidenceMasks && result.confidenceMasks[0];
      if (!m) return;
      const conf = m.getAsFloat32Array();
      if (!cam.alphaData || cam.alphaData.width !== m.width) {
        cam.alpha.width = cam.soft.width = m.width;
        cam.alpha.height = cam.soft.height = m.height;
        cam.alphaData = alphaCtx.createImageData(m.width, m.height);
      }
      const d = cam.alphaData.data;
      for (let i = 0, j = 0; i < conf.length; i++, j += 4) {
        d[j] = d[j + 1] = d[j + 2] = 255;
        d[j + 3] = Math.max(0, Math.min(1, (conf[i] - KEEP_FROM) / (KEEP_FULL - KEEP_FROM))) * 255;
      }
      alphaCtx.putImageData(cam.alphaData, 0, 0);
      softCtx.clearRect(0, 0, cam.soft.width, cam.soft.height);
      softCtx.filter = `blur(${FEATHER_PX}px)`;
      softCtx.drawImage(cam.alpha, 0, 0);
      softCtx.filter = 'none';
    });
    if (cam.frame++ % 3 === 0) {
      const det = cam.faces.detectForVideo(cam.small, ts);
      const best = det.detections && det.detections.sort((a, b) => b.boundingBox.width - a.boundingBox.width)[0];
      cam.face = best ? best.boundingBox : null;
    }
    updateCrop();
  }

  function loop(now) {
    cam.raf = requestAnimationFrame(loop);
    if (now - cam.lastProc < 1000 / PROC_FPS) return;
    cam.lastProc = now;
    try { processFrame(now); } catch (err) { console.warn('Camera frame failed', err); }
  }

  // Draws your (mirrored) head into a size×size canvas: cut out of the background when it can be.
  function render(ctx, size) {
    const { x, y, s } = cam.crop;
    ctx.save();
    ctx.clearRect(0, 0, size, size);
    ctx.translate(size, 0);
    ctx.scale(-1, 1); // a mirror, like a selfie
    if (cam.status === 'live' && cam.alphaData) {
      const k = cam.soft.width / PROC_W;
      ctx.drawImage(cam.soft, x * k, y * k, s * k, s * k, 0, 0, size, size);
      ctx.globalCompositeOperation = 'source-in';
    }
    ctx.drawImage(cam.small, x, y, s, s, 0, 0, size, size);
    ctx.restore();
  }

  const Camera = {
    get status() { return cam.status; },
    get on() { return cam.status === 'live' || cam.status === 'plain'; },

    // Asks for the camera (once); resolves with the status. Safe to call again (e.g. from an "Allow camera" button).
    async start() {
      if (this.on || cam.status === 'starting') return cam.status;
      cam.status = 'starting';
      try {
        cam.stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' }, audio: false });
      } catch (err) {
        cam.status = err && err.name === 'NotAllowedError' ? 'blocked' : 'none';
        return cam.status;
      }
      cam.video.srcObject = cam.stream;
      await cam.video.play().catch(() => {});
      cam.status = 'plain';
      cancelAnimationFrame(cam.raf);
      cam.raf = requestAnimationFrame(loop);
      try {
        await loadVision();
        if (cam.stream) cam.status = 'live';
      } catch (err) {
        console.warn('Background removal unavailable; using the plain camera.', err);
      }
      return cam.status;
    },

    stop() {
      cancelAnimationFrame(cam.raf);
      if (cam.stream) cam.stream.getTracks().forEach((t) => t.stop());
      cam.stream = null;
      cam.status = 'off';
    },

    // Your live head into a canvas (call every animation frame while it's on screen).
    drawPreview(canvas) {
      if (!this.on || !canvas) return false;
      const size = canvas.width;
      render(canvas.getContext('2d'), size);
      return true;
    },

    // The buzzer: a small headshot as a WebP data: URL (transparent background when it can be), or null.
    snap(size = 160) {
      if (!this.on || !cam.video.videoWidth) return null;
      cam.work.width = cam.work.height = size;
      render(workCtx, size);
      // Nobody in frame (the cut-out removed everything): play as the avatar instead of a blank circle.
      const px = workCtx.getImageData(0, 0, size, size).data;
      let solid = 0;
      for (let i = 3; i < px.length; i += 16) if (px[i] > 128) solid += 1;
      if (solid / (px.length / 16) < 0.04) return null;
      for (const q of [0.75, 0.6, 0.45]) {
        const data = cam.work.toDataURL('image/webp', q);
        if (data.startsWith('data:image/webp') && data.length < 100000) return data;
      }
      // No WebP encoder (Safari): PNG keeps the cut-out transparent; JPEG if that's too big.
      const png = cam.work.toDataURL('image/png');
      if (png.length < 100000) return png;
      const jpeg = cam.work.toDataURL('image/jpeg', 0.7);
      return jpeg.length < 100000 ? jpeg : null;
    },
  };

  root.PickymatesCamera = Camera;
})(window);
