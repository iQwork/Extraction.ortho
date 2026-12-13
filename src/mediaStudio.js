import { TOPIC_STUDIOS } from "./studioSpecs.js";

const activeCleanupFns = [];

export function cleanupAllStudios() {
  while (activeCleanupFns.length) {
    const fn = activeCleanupFns.pop();
    try {
      if (typeof fn === "function") fn();
    } catch {
      // Ignore cleanup errors on detached nodes
    }
  }
}

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function formatSec(sec) {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return String(m).padStart(1, "0") + ":" + String(r).padStart(2, "0");
}

export function resolvePinCollisions(rawPins) {
  const pins = (rawPins || []).map((p) => ({
    ...p,
    nx: clamp(Number(p.x ?? 0.5), 0.08, 0.92),
    ny: clamp(Number(p.y ?? 0.5), 0.14, 0.88)
  }));
  const minDist = 0.075;
  for (let pass = 0; pass < 14; pass++) {
    for (let i = 0; i < pins.length; i++) {
      for (let j = i + 1; j < pins.length; j++) {
        const dx = pins[j].nx - pins[i].nx;
        const dy = pins[j].ny - pins[i].ny;
        const dist = Math.hypot(dx, dy);
        if (dist < minDist) {
          const safeDist = Math.max(0.001, dist);
          const push = (minDist - safeDist) * 0.52;
          const ux = dist < 0.001 ? (i % 2 === 0 ? 1 : -1) : dx / safeDist;
          const uy = dist < 0.001 ? 0.5 : dy / safeDist;
          pins[i].nx = clamp(pins[i].nx - ux * push, 0.08, 0.92);
          pins[i].ny = clamp(pins[i].ny - uy * push, 0.14, 0.88);
          pins[j].nx = clamp(pins[j].nx + ux * push, 0.08, 0.92);
          pins[j].ny = clamp(pins[j].ny + uy * push, 0.14, 0.88);
        }
      }
    }
  }
  return pins;
}

export function computeCameraTransform(w, h, camX, camY, zoom) {
  const z = clamp(Number(zoom || 1), 1, 3.2);
  const minTx = w * (1 - z);
  const minTy = h * (1 - z);
  const rawTx = w * 0.5 - clamp(Number(camX ?? 0.5), 0, 1) * w * z;
  const rawTy = h * 0.5 - clamp(Number(camY ?? 0.5), 0, 1) * h * z;
  const tx = clamp(rawTx, minTx, 0);
  const ty = clamp(rawTy, minTy, 0);
  return { zoom: z, tx, ty };
}

export function projectNormalizedPoint(nx, ny, w, h, cam) {
  return {
    x: clamp(Number(nx ?? 0.5), 0, 1) * w * cam.zoom + cam.tx,
    y: clamp(Number(ny ?? 0.5), 0, 1) * h * cam.zoom + cam.ty
  };
}

export function getHandleAnchorNormalized(scene, pins, varNorm) {
  const guides = Array.isArray(scene?.guides) ? scene.guides : [];
  if (guides.length > 0) {
    const g = guides[0];
    const t = clamp(0.18 + varNorm * 0.64, 0.12, 0.88);
    return {
      x: clamp(g.x1 + (g.x2 - g.x1) * t, 0.08, 0.92),
      y: clamp(g.y1 + (g.y2 - g.y1) * t, 0.12, 0.90),
      axisDx: g.x2 - g.x1,
      axisDy: g.y2 - g.y1
    };
  }
  const targetPin = (pins || []).find((p) => p.id === scene?.pinId) || (pins || [])[0];
  const baseX = targetPin ? targetPin.nx : (scene?.camX ?? 0.5);
  const baseY = targetPin ? targetPin.ny : (scene?.camY ?? 0.5);
  return {
    x: clamp(baseX + (varNorm - 0.5) * 0.12, 0.08, 0.92),
    y: clamp(baseY + 0.07, 0.14, 0.90),
    axisDx: 0.18,
    axisDy: 0
  };
}

function drawFlowTrack(ctx, track, toPx, zoom, nowMs, varNorm) {
  if (!track) return;
  const p1 = toPx(track.x1, track.y1);
  const pc = toPx(track.cx, track.cy);
  const p2 = toPx(track.x2, track.y2);

  const endScale = 0.62 + 0.38 * varNorm;
  const evalQuad = (t) => {
    const u = 1 - t;
    return {
      x: u * u * p1.x + 2 * u * t * pc.x + t * t * p2.x,
      y: u * u * p1.y + 2 * u * t * pc.y + t * t * p2.y
    };
  };

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineWidth = Math.max(1.3, 1.8 * Math.sqrt(zoom));
  ctx.strokeStyle = "rgba(56, 189, 248, 0.62)";
  ctx.setLineDash([6, 6]);
  ctx.lineDashOffset = -(nowMs * 0.022);
  ctx.beginPath();
  ctx.moveTo(p1.x, p1.y);
  ctx.quadraticCurveTo(pc.x, pc.y, p2.x, p2.y);
  ctx.stroke();
  ctx.setLineDash([]);

  const tHead = ((nowMs * 0.0005) % 1) * endScale;
  const head = evalQuad(tHead);
  const glowR = Math.max(2, 7 * Math.sqrt(zoom));
  const grad = ctx.createRadialGradient(head.x, head.y, 0.5, head.x, head.y, glowR);
  grad.addColorStop(0, "rgba(186, 230, 253, 0.95)");
  grad.addColorStop(0.55, "rgba(20, 184, 166, 0.45)");
  grad.addColorStop(1, "rgba(20, 184, 166, 0)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(head.x, head.y, glowR, 0, Math.PI * 2);
  ctx.fill();

  const tip = evalQuad(endScale);
  const tipPrev = evalQuad(Math.max(0, endScale - 0.06));
  const tipAng = Math.atan2(tip.y - tipPrev.y, tip.x - tipPrev.x);
  const arrowLen = Math.max(4.5, 7.5 * Math.sqrt(zoom));
  ctx.strokeStyle = "rgba(45, 212, 191, 0.88)";
  ctx.lineWidth = Math.max(1.4, 2.0 * Math.sqrt(zoom));
  ctx.beginPath();
  ctx.moveTo(
    tip.x - arrowLen * Math.cos(tipAng - Math.PI / 6),
    tip.y - arrowLen * Math.sin(tipAng - Math.PI / 6)
  );
  ctx.lineTo(tip.x, tip.y);
  ctx.lineTo(
    tip.x - arrowLen * Math.cos(tipAng + Math.PI / 6),
    tip.y - arrowLen * Math.sin(tipAng + Math.PI / 6)
  );
  ctx.stroke();
  ctx.restore();
}

function drawFixedGuide(ctx, guide, toPx, zoom, varNorm) {
  if (!guide) return;
  const p1 = toPx(guide.x1, guide.y1);
  const p2 = toPx(guide.x2, guide.y2);
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const len = Math.max(1, Math.hypot(dx, dy));
  const nx = -dy / len;
  const ny = dx / len;
  const tick = Math.max(2.5, 5 * Math.sqrt(zoom));

  ctx.save();
  ctx.strokeStyle = "rgba(226, 232, 240, 0.42)";
  ctx.lineWidth = Math.max(1.1, 1.3 * Math.sqrt(zoom));
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(p1.x, p1.y);
  ctx.lineTo(p2.x, p2.y);
  ctx.stroke();
  ctx.setLineDash([]);

  const actX = p1.x + dx * clamp(0.18 + varNorm * 0.64, 0.12, 0.88);
  const actY = p1.y + dy * clamp(0.18 + varNorm * 0.64, 0.12, 0.88);
  ctx.strokeStyle = "rgba(245, 158, 11, 0.86)";
  ctx.lineWidth = Math.max(1.6, 2.0 * Math.sqrt(zoom));
  ctx.beginPath();
  ctx.moveTo(p1.x, p1.y);
  ctx.lineTo(actX, actY);
  ctx.stroke();

  ctx.strokeStyle = "rgba(248, 250, 252, 0.72)";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(p1.x - nx * tick, p1.y - ny * tick);
  ctx.lineTo(p1.x + nx * tick, p1.y + ny * tick);
  ctx.moveTo(p2.x - nx * tick, p2.y - ny * tick);
  ctx.lineTo(p2.x + nx * tick, p2.y + ny * tick);
  ctx.stroke();
  ctx.restore();
}

function drawFixedAngleArc(ctx, arc, toPx, w, h, zoom, varNorm) {
  if (!arc) return;
  const c = toPx(arc.x, arc.y);
  const r = Math.max(4, Math.min(w, h) * zoom * Math.max(0.025, Number(arc.r || 0.08)));
  const start = Number(arc.start ?? -1.2);
  const baseEnd = Number(arc.end ?? 0.2);
  const end = start + (baseEnd - start) * (0.65 + 0.45 * varNorm);

  ctx.save();
  ctx.strokeStyle = "rgba(251, 191, 36, 0.82)";
  ctx.lineWidth = Math.max(1.4, 1.9 * Math.sqrt(zoom));
  ctx.beginPath();
  ctx.arc(c.x, c.y, Math.max(0.5, r), start, end, end < start);
  ctx.stroke();
  ctx.restore();
}

function drawCornerTelemetryPill(ctx, label, mode, varValue, varUnit, w) {
  if (!label) return;
  const text = String(label) + " · " + Math.round(varValue) + (varUnit || "%");
  ctx.save();
  ctx.font = "700 11.5px 'IBM Plex Sans Arabic', sans-serif";
  const textWidth = ctx.measureText(text).width;
  const pillW = Math.min(w - 28, textWidth + 22);
  const pillH = 26;
  const px = Math.max(12, w - pillW - 12);
  const py = 10;

  const palette =
    mode === "warn"
      ? { bg: "rgba(120, 53, 15, 0.86)", bd: "rgba(251, 191, 36, 0.72)", tx: "#FEF3C7" }
      : mode === "ok"
      ? { bg: "rgba(6, 78, 59, 0.86)", bd: "rgba(45, 212, 191, 0.72)", tx: "#CCFBF1" }
      : { bg: "rgba(12, 33, 61, 0.86)", bd: "rgba(56, 189, 248, 0.70)", tx: "#E0F2FE" };

  ctx.fillStyle = palette.bg;
  ctx.strokeStyle = palette.bd;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.roundRect(px, py, pillW, pillH, 7);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = palette.tx;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, px + pillW * 0.5, py + pillH * 0.5 + 0.5);
  ctx.restore();
}

function drawDraggableHandle(ctx, handlePx, zoom, isDragging) {
  const outerR = Math.max(7, (isDragging ? 15 : 12) * Math.sqrt(zoom));
  const coreR = Math.max(3.5, (isDragging ? 6.5 : 5) * Math.sqrt(zoom));
  ctx.save();
  const halo = ctx.createRadialGradient(handlePx.x, handlePx.y, 0.5, handlePx.x, handlePx.y, outerR);
  halo.addColorStop(0, "rgba(251, 191, 36, 0.65)");
  halo.addColorStop(0.65, "rgba(245, 158, 11, 0.22)");
  halo.addColorStop(1, "rgba(245, 158, 11, 0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(handlePx.x, handlePx.y, Math.max(0.5, outerR), 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#F59E0B";
  ctx.strokeStyle = "#FFFBEB";
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(handlePx.x, handlePx.y, Math.max(0.5, coreR), 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export function renderStudioOverlayFrame(
  ctx,
  w,
  h,
  spec,
  scene,
  pins,
  varValue,
  nowMs,
  cam,
  isDraggingHandle = false
) {
  if (!ctx || w <= 0 || h <= 0 || !scene) return;
  ctx.clearRect(0, 0, w, h);

  const varMin = Number(spec?.varMin ?? 0);
  const varMax = Number(spec?.varMax ?? 100);
  const span = Math.max(1, varMax - varMin);
  const varNorm = clamp((Number(varValue ?? 50) - varMin) / span, 0, 1);

  const toPx = (nx, ny) => projectNormalizedPoint(nx, ny, w, h, cam);

  const activePin = (pins || []).find((p) => p.id === scene.pinId);
  const haloNx = activePin ? activePin.nx : clamp(Number(scene.camX ?? 0.5), 0.1, 0.9);
  const haloNy = activePin ? activePin.ny : clamp(Number(scene.camY ?? 0.5), 0.1, 0.9);
  const haloCenter = toPx(haloNx, haloNy);
  const haloRadius = Math.max(
    24,
    Math.min(w, h) * clamp(Number(scene.haloR ?? 0.36), 0.16, 0.65) * cam.zoom * (0.95 + varNorm * 0.12)
  );

  // Subtle volumetric spotlight mask (gentle 22% contrast outside target)
  ctx.save();
  ctx.fillStyle = "rgba(4, 10, 22, 0.22)";
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = "destination-out";
  const spot = ctx.createRadialGradient(
    haloCenter.x,
    haloCenter.y,
    0.5,
    haloCenter.x,
    haloCenter.y,
    haloRadius
  );
  spot.addColorStop(0, "rgba(0, 0, 0, 1)");
  spot.addColorStop(0.55, "rgba(0, 0, 0, 0.85)");
  spot.addColorStop(0.84, "rgba(0, 0, 0, 0.30)");
  spot.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = spot;
  ctx.beginPath();
  ctx.arc(haloCenter.x, haloCenter.y, haloRadius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Clean uncrowded Canvas overlays: only primary guide + flow track + optional angle arc
  if (scene.guides && scene.guides[0]) {
    drawFixedGuide(ctx, scene.guides[0], toPx, cam.zoom, varNorm);
  }
  if (scene.flowTracks && scene.flowTracks[0]) {
    drawFlowTrack(ctx, scene.flowTracks[0], toPx, cam.zoom, nowMs, varNorm);
  }
  if (scene.angleArcs && scene.angleArcs[0]) {
    drawFixedAngleArc(ctx, scene.angleArcs[0], toPx, w, h, cam.zoom, varNorm);
  }

  const handleNorm = getHandleAnchorNormalized(scene, pins, varNorm);
  const handlePx = toPx(handleNorm.x, handleNorm.y);
  drawDraggableHandle(ctx, handlePx, cam.zoom, isDraggingHandle);
  drawCornerTelemetryPill(
    ctx,
    scene.pillLabel || scene.titleAr,
    scene.pillMode || "info",
    varValue,
    spec?.varUnit || "%",
    w
  );
}

function getVarTier(varValue, varMin, varMax) {
  const norm = clamp((varValue - varMin) / Math.max(1, varMax - varMin), 0, 1);
  if (norm < 0.34) return "low";
  if (norm < 0.68) return "mid";
  return "high";
}

function syncTopicTextFromPin(topicId, pin) {
  const topicEl = document.getElementById("topic-" + topicId);
  if (!topicEl || !pin) return false;

  topicEl
    .querySelectorAll(".ms-sync-flash, .mcq-source-flash, .hl-pair-active")
    .forEach((el) => el.classList.remove("ms-sync-flash", "mcq-source-flash", "hl-pair-active"));

  const keys = (pin.syncKeywords || [])
    .map((k) => String(k || "").trim().toLowerCase())
    .filter(Boolean);

  let targetEl = null;
  if (keys.length) {
    const enMarks = Array.from(topicEl.querySelectorAll(".en-block mark"));
    const matchedMarks = enMarks.filter((mk) => {
      const txt = (mk.textContent || "").toLowerCase();
      return keys.some((k) => txt.includes(k));
    });
    if (matchedMarks.length) {
      matchedMarks.forEach((mk) => {
        mk.classList.add("ms-sync-flash");
        const pairId = mk.getAttribute("data-pair");
        if (pairId) {
          topicEl.querySelectorAll('mark[data-pair="' + pairId + '"]').forEach((p) => {
            p.classList.add("ms-sync-flash", "hl-pair-active");
          });
        }
      });
      targetEl = matchedMarks[0];
    } else {
      const enBlocks = Array.from(topicEl.querySelectorAll(".en-block p, .en-block li, .en-block td"));
      const hitBlock = enBlocks.find((blk) => {
        const txt = (blk.textContent || "").toLowerCase();
        return keys.some((k) => txt.includes(k));
      });
      if (hitBlock) {
        hitBlock.classList.add("mcq-source-flash");
        const insideMark = hitBlock.querySelector("mark[data-pair]");
        if (insideMark) {
          const pid = insideMark.getAttribute("data-pair");
          topicEl.querySelectorAll('mark[data-pair="' + pid + '"]').forEach((p) => {
            p.classList.add("ms-sync-flash", "hl-pair-active");
          });
        }
        targetEl = hitBlock;
      }
    }
  }

  if (!targetEl) {
    targetEl = topicEl.querySelector(".en-block") || topicEl;
    targetEl.classList.add("mcq-source-flash");
  }

  targetEl.scrollIntoView({ behavior: "smooth", block: "center" });

  const toastEl = document.getElementById("toastBanner");
  if (toastEl) {
    toastEl.textContent = "تم تظليل الموضع المطابق في النص الإنكليزي والعراقي";
    toastEl.classList.add("show");
    window.clearTimeout(syncTopicTextFromPin._t);
    syncTopicTextFromPin._t = window.setTimeout(() => toastEl.classList.remove("show"), 2200);
  }
  return true;
}

export function mountMediaStudio(stageEl, topic) {
  if (!stageEl || !topic) return;
  const spec = TOPIC_STUDIOS[topic.id];
  if (!spec || !spec.scenes || !spec.scenes.length) {
    stageEl.innerHTML =
      '<div class="studio-shell-box"><div class="studio-shell-title">لا تتوفر بيانات استوديو لهذا الموضوع حالياً</div></div>';
    return;
  }

  const pins = resolvePinCollisions(spec.pins || []);
  const scenes = spec.scenes;
  const totalDuration = scenes.reduce((acc, sc) => acc + Math.max(2, Number(sc.duration || 6)), 0);

  let sceneIdx = 0;
  let sceneElapsed = 0;
  let isPlaying = false;
  let playbackSpeed = 1;
  let activePinId = scenes[0].pinId || (pins[0] && pins[0].id) || "";
  let varValue = Number(scenes[0].defaultVar ?? 50);
  let labelsHidden = false;
  let loupeEnabled = false;
  let rulerEnabled = false;
  let rulerAngle = 0;
  let rulerPos = { x: 0.24, y: 0.78 };
  let manualZoomMul = 1;
  let manualPanOffset = { x: 0, y: 0 };

  let curCam = {
    x: scenes[0].camX ?? 0.5,
    y: scenes[0].camY ?? 0.5,
    zoom: scenes[0].camZoom ?? 1.04
  };
  let liveCamTransform = { zoom: curCam.zoom, tx: 0, ty: 0 };

  let dragMode = null;
  let dragStart = { x: 0, y: 0, panX: 0, panY: 0, rx: 0, ry: 0 };
  let loupePointer = { active: false, x: 0, y: 0 };

  const uid = "st-" + esc(topic.id);

  stageEl.innerHTML =
    '<div class="studio-v2" id="' +
    uid +
    '">' +
    // Slim Header Bar
    '<div class="studio-toolbar">' +
    '<div class="studio-toolbar-right">' +
    '<span class="studio-scene-counter" data-scene-counter>1 / ' +
    scenes.length +
    "</span>" +
    '<span class="studio-scene-name" data-scene-name>' +
    esc(scenes[0].titleAr) +
    "</span>" +
    "</div>" +
    '<div class="studio-toolbar-tools">' +
    '<button type="button" class="studio-tool-btn" data-tool="loupe" aria-pressed="false">عدسة 2.5x</button>' +
    '<button type="button" class="studio-tool-btn" data-tool="ruler" aria-pressed="false">مسطرة mm</button>' +
    '<button type="button" class="studio-tool-btn" data-tool="zoom-in" title="تكبير">+</button>' +
    '<button type="button" class="studio-tool-btn" data-tool="zoom-out" title="تصغير">-</button>' +
    '<button type="button" class="studio-tool-btn" data-tool="zoom-reset">ضبط</button>' +
    '<button type="button" class="studio-tool-btn studio-hide-btn" data-tool="toggle-labels" aria-pressed="false">إخفاء التسميات</button>' +
    "</div>" +
    "</div>" +
    // Clean Unobstructed 16:9 Viewport (zero floating boxes blocking anatomy)
    '<div class="studio-viewport" data-viewport>' +
    '<div class="studio-cam-layer" data-cam-layer>' +
    '<img class="studio-atlas-img" src="' +
    esc(spec.image) +
    '" alt="' +
    esc(spec.imageAlt || topic.titleAr || "") +
    '" draggable="false" />' +
    "</div>" +
    '<canvas class="studio-overlay-canvas" data-canvas></canvas>' +
    '<div class="studio-pins-layer" data-pins-layer>' +
    pins
      .map(
        (p) =>
          '<button type="button" class="studio-pin" data-pin-id="' +
          esc(p.id) +
          '" title="' +
          esc(p.en) +
          '"><span>' +
          esc(p.num) +
          "</span></button>"
      )
      .join("") +
    "</div>" +
    '<div class="studio-top-badge ltr" data-top-badge>' +
    esc(scenes[0].badgeEn || "") +
    "</div>" +
    '<div class="studio-loupe hidden" data-loupe>' +
    '<div class="studio-loupe-crosshair"></div>' +
    '<span class="studio-loupe-tag ltr">2.5x</span>' +
    "</div>" +
    '<div class="studio-ruler hidden" data-ruler>' +
    '<div class="studio-ruler-head">' +
    '<span class="ltr">mm</span>' +
    '<button type="button" class="studio-ruler-rot" data-ruler-rot title="تدوير المسطرة">↻</button>' +
    "</div>" +
    '<div class="studio-ruler-ticks"></div>' +
    "</div>" +
    "</div>" +
    // Streamlined Playback + Compact Scene Number Stepper
    '<div class="studio-playback-bar">' +
    '<div class="studio-play-row">' +
    '<div class="studio-play-controls">' +
    '<button type="button" class="studio-play-btn" data-play-btn>تشغيل</button>' +
    '<button type="button" class="studio-ctrl-btn" data-replay-btn>إعادة</button>' +
    '<button type="button" class="studio-ctrl-btn ltr" data-step1s-btn>+1s</button>' +
    '<button type="button" class="studio-speed-btn ltr" data-speed="0.5">0.5x</button>' +
    '<button type="button" class="studio-speed-btn active ltr" data-speed="1">1x</button>' +
    '<button type="button" class="studio-speed-btn ltr" data-speed="1.5">1.5x</button>' +
    "</div>" +
    '<div class="studio-scene-dots" data-scene-pills aria-label="المشاهد">' +
    scenes
      .map(
        (sc, i) =>
          '<button type="button" class="studio-scene-dot' +
          (i === 0 ? " active" : "") +
          '" data-scene-idx="' +
          i +
          '" title="' +
          esc(sc.titleAr) +
          '">' +
          (i + 1) +
          "</button>"
      )
      .join("") +
    "</div>" +
    "</div>" +
    '<div class="studio-scrubber-wrap">' +
    '<div class="studio-scrubber" data-scrubber>' +
    '<div class="studio-scrubber-fill" data-scrubber-fill></div>' +
    '<div class="studio-scrubber-knob" data-scrubber-knob></div>' +
    "</div>" +
    '<span class="studio-time-readout tabular-nums ltr" data-time-readout>0:00 / ' +
    formatSec(totalDuration) +
    "</span>" +
    "</div>" +
    "</div>" +
    // Unified Control & Active Pin Inspector Card
    '<div class="studio-unified-panel">' +
    '<div class="studio-var-inline">' +
    '<div class="studio-var-head">' +
    '<label class="studio-var-label" for="' +
    uid +
    '-slider">' +
    esc(spec.varLabel || "المتغير السريري") +
    "</label>" +
    '<div class="studio-var-metrics">' +
    '<span class="studio-var-value tabular-nums ltr" data-var-val>' +
    varValue +
    esc(spec.varUnit || "%") +
    "</span>" +
    '<span class="studio-status-pill info" data-status-pill></span>' +
    "</div>" +
    "</div>" +
    '<input id="' +
    uid +
    '-slider" class="studio-var-slider" type="range" min="' +
    esc(spec.varMin ?? 0) +
    '" max="' +
    esc(spec.varMax ?? 100) +
    '" value="' +
    esc(varValue) +
    '" data-var-slider />' +
    "</div>" +
    '<div class="studio-inspector-divider"></div>' +
    '<div class="studio-pin-chips" data-pin-chips>' +
    pins
      .map(
        (p) =>
          '<button type="button" class="studio-pin-chip" data-chip-pin="' +
          esc(p.id) +
          '">' +
          '<span class="studio-chip-num">' +
          esc(p.num) +
          "</span>" +
          '<span class="studio-chip-label">' +
          esc(p.ar) +
          "</span>" +
          "</button>"
      )
      .join("") +
    "</div>" +
    '<div class="studio-bottom-inspector" data-bottom-inspector>' +
    '<div class="studio-bi-meta">' +
    '<span class="studio-bi-badge" data-bi-num>1</span>' +
    '<div><div class="studio-bi-en ltr" data-bi-en></div><div class="studio-bi-ar" data-bi-ar></div></div>' +
    '<button type="button" class="studio-sync-btn" data-sync-btn="bottom">اربط مع النص الأصلي</button>' +
    "</div>" +
    '<div class="studio-bi-desc" data-bi-desc></div>' +
    "</div>" +
    "</div>" +
    // 3 Dynamic Scenario Learning Cards
    '<div class="studio-three-cards">' +
    '<div class="studio-card studio-card-visual">' +
    '<div class="studio-card-head">ماذا تشاهد الآن</div>' +
    '<div class="studio-card-body" data-card-visual></div>' +
    "</div>" +
    '<div class="studio-card studio-card-clinical">' +
    '<div class="studio-card-head">التفسير السريري</div>' +
    '<div class="studio-card-body" data-card-clinical></div>' +
    "</div>" +
    '<div class="studio-card studio-card-exam">' +
    '<div class="studio-card-head">زبدة الامتحان</div>' +
    '<div class="studio-card-body">' +
    '<div class="studio-exam-ar" data-card-exam-ar></div>' +
    '<div class="studio-exam-en ltr" data-card-exam-en></div>' +
    "</div>" +
    "</div>" +
    "</div>" +
    "</div>";

  const root = stageEl.querySelector(".studio-v2");
  const viewport = root.querySelector("[data-viewport]");
  const camLayer = root.querySelector("[data-cam-layer]");
  const canvas = root.querySelector("[data-canvas]");
  const ctx = canvas.getContext("2d");
  const topBadge = root.querySelector("[data-top-badge]");
  const loupeEl = root.querySelector("[data-loupe]");
  const rulerEl = root.querySelector("[data-ruler]");
  const rulerRotBtn = root.querySelector("[data-ruler-rot]");

  const sceneCounterEl = root.querySelector("[data-scene-counter]");
  const sceneNameEl = root.querySelector("[data-scene-name]");
  const playBtn = root.querySelector("[data-play-btn]");
  const replayBtn = root.querySelector("[data-replay-btn]");
  const step1sBtn = root.querySelector("[data-step1s-btn]");
  const scrubber = root.querySelector("[data-scrubber]");
  const scrubberFill = root.querySelector("[data-scrubber-fill]");
  const scrubberKnob = root.querySelector("[data-scrubber-knob]");
  const timeReadout = root.querySelector("[data-time-readout]");
  const varSlider = root.querySelector("[data-var-slider]");
  const varValEl = root.querySelector("[data-var-val]");
  const statusPillEl = root.querySelector("[data-status-pill]");

  const cardVisualEl = root.querySelector("[data-card-visual]");
  const cardClinicalEl = root.querySelector("[data-card-clinical]");
  const cardExamArEl = root.querySelector("[data-card-exam-ar]");
  const cardExamEnEl = root.querySelector("[data-card-exam-en]");

  const pinBtns = Array.from(root.querySelectorAll("[data-pin-id]"));
  const chipBtns = Array.from(root.querySelectorAll("[data-chip-pin]"));
  const sceneDotBtns = Array.from(root.querySelectorAll("[data-scene-idx]"));

  function updateStatusUI() {
    const sc = scenes[sceneIdx];
    const min = Number(spec.varMin ?? 0);
    const max = Number(spec.varMax ?? 100);
    const tier = getVarTier(varValue, min, max);
    if (varSlider) varSlider.value = String(Math.round(varValue));
    if (varValEl) varValEl.textContent = Math.round(varValue) + (spec.varUnit || "%");
    if (statusPillEl && sc) {
      const txt =
        (sc.statusText && (sc.statusText[tier] || sc.statusText.mid)) || sc.pillLabel || "";
      statusPillEl.textContent = txt;
      statusPillEl.className =
        "studio-status-pill " +
        (tier === "low" ? "ok" : tier === "high" ? "warn" : sc.pillMode || "info");
    }
  }

  function updatePinInspectorUI() {
    const pin = pins.find((p) => p.id === activePinId) || pins[0];
    if (!pin) return;
    pinBtns.forEach((btn) =>
      btn.classList.toggle("active", btn.getAttribute("data-pin-id") === pin.id)
    );
    chipBtns.forEach((btn) =>
      btn.classList.toggle("active", btn.getAttribute("data-chip-pin") === pin.id)
    );

    const biNum = root.querySelector("[data-bi-num]");
    const biEn = root.querySelector("[data-bi-en]");
    const biAr = root.querySelector("[data-bi-ar]");
    const biDesc = root.querySelector("[data-bi-desc]");
    if (biNum) biNum.textContent = String(pin.num);
    if (biEn) biEn.textContent = pin.en;
    if (biAr) biAr.textContent = pin.ar;
    if (biDesc) biDesc.textContent = pin.desc;
  }

  function applyScene(idx, resetVar = true) {
    sceneIdx = clamp(idx, 0, scenes.length - 1);
    const sc = scenes[sceneIdx];
    sceneCounterEl.textContent = sceneIdx + 1 + " / " + scenes.length;
    sceneNameEl.textContent = sc.titleAr || "";
    topBadge.textContent = sc.badgeEn || "";

    if (resetVar) {
      varValue = Number(sc.defaultVar ?? 50);
    }
    if (sc.pinId) {
      activePinId = sc.pinId;
    }

    sceneDotBtns.forEach((b, i) => b.classList.toggle("active", i === sceneIdx));
    if (cardVisualEl) cardVisualEl.textContent = sc.visualDesc || "";
    if (cardClinicalEl) cardClinicalEl.textContent = sc.clinicalWhy || "";
    if (cardExamArEl) cardExamArEl.textContent = sc.examButterAr || "";
    if (cardExamEnEl) cardExamEnEl.textContent = sc.examButterEn || "";

    manualPanOffset = { x: 0, y: 0 };
    updateStatusUI();
    updatePinInspectorUI();
  }

  function getTotalElapsed() {
    let sum = 0;
    for (let i = 0; i < sceneIdx; i++) {
      sum += Math.max(2, Number(scenes[i].duration || 6));
    }
    return sum + sceneElapsed;
  }

  function seekToGlobalTime(t) {
    const clamped = clamp(t, 0, totalDuration);
    let acc = 0;
    for (let i = 0; i < scenes.length; i++) {
      const dur = Math.max(2, Number(scenes[i].duration || 6));
      if (clamped <= acc + dur || i === scenes.length - 1) {
        const changed = i !== sceneIdx;
        sceneElapsed = clamp(clamped - acc, 0, dur);
        if (changed) applyScene(i, true);
        break;
      }
      acc += dur;
    }
    updateTimelineUI();
  }

  function updateTimelineUI() {
    const elapsed = getTotalElapsed();
    const pct = clamp((elapsed / Math.max(1, totalDuration)) * 100, 0, 100);
    if (scrubberFill) scrubberFill.style.width = pct + "%";
    if (scrubberKnob) scrubberKnob.style.left = pct + "%";
    if (timeReadout) {
      timeReadout.textContent = formatSec(elapsed) + " / " + formatSec(totalDuration);
    }
  }

  function setLabelsHidden(nextHidden) {
    labelsHidden = Boolean(nextHidden);
    viewport.classList.toggle("studio-labels-hidden", labelsHidden);
    const hideBtn = root.querySelector('[data-tool="toggle-labels"]');
    if (hideBtn) {
      hideBtn.setAttribute("aria-pressed", String(labelsHidden));
      hideBtn.textContent = labelsHidden ? "إظهار التسميات" : "إخفاء التسميات";
    }
    if (labelsHidden) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      loupeEnabled = false;
      rulerEnabled = false;
      loupeEl.classList.add("hidden");
      rulerEl.classList.add("hidden");
      const lBtn = root.querySelector('[data-tool="loupe"]');
      const rBtn = root.querySelector('[data-tool="ruler"]');
      if (lBtn) {
        lBtn.classList.remove("active");
        lBtn.setAttribute("aria-pressed", "false");
      }
      if (rBtn) {
        rBtn.classList.remove("active");
        rBtn.setAttribute("aria-pressed", "false");
      }
    }
  }

  function updateLoupeGraphics(w, h) {
    if (!loupeEnabled || !loupePointer.active || labelsHidden) {
      loupeEl.classList.add("hidden");
      return;
    }
    loupeEl.classList.remove("hidden");
    const lx = clamp(loupePointer.x, 24, w - 24);
    const ly = clamp(loupePointer.y, 24, h - 24);
    const size = 134;
    const half = size * 0.5;
    loupeEl.style.left = lx - half + "px";
    loupeEl.style.top = ly - half + "px";

    const zoomMag = 2.5;
    const imgW = w * liveCamTransform.zoom * zoomMag;
    const imgH = h * liveCamTransform.zoom * zoomMag;
    const imgNormX = clamp((lx - liveCamTransform.tx) / Math.max(1, w * liveCamTransform.zoom), 0, 1);
    const imgNormY = clamp((ly - liveCamTransform.ty) / Math.max(1, h * liveCamTransform.zoom), 0, 1);
    const bgX = -(imgNormX * imgW - half);
    const bgY = -(imgNormY * imgH - half);

    loupeEl.style.backgroundImage = `url("${spec.image}")`;
    loupeEl.style.backgroundSize = `${imgW.toFixed(1)}px ${imgH.toFixed(1)}px`;
    loupeEl.style.backgroundPosition = `${bgX.toFixed(1)}px ${bgY.toFixed(1)}px`;
  }

  function updateRulerPosition(w, h) {
    if (!rulerEnabled || labelsHidden) {
      rulerEl.classList.add("hidden");
      return;
    }
    rulerEl.classList.remove("hidden");
    const rx = clamp(rulerPos.x * w, 8, Math.max(8, w - 180));
    const ry = clamp(rulerPos.y * h, 10, Math.max(10, h - 48));
    rulerEl.style.left = rx + "px";
    rulerEl.style.top = ry + "px";
    rulerEl.style.transform = `rotate(${rulerAngle}deg)`;
  }

  root.querySelectorAll("[data-tool]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tool = btn.getAttribute("data-tool");
      if (tool === "toggle-labels") {
        setLabelsHidden(!labelsHidden);
        return;
      }
      if (labelsHidden) return;
      if (tool === "loupe") {
        loupeEnabled = !loupeEnabled;
        btn.classList.toggle("active", loupeEnabled);
        btn.setAttribute("aria-pressed", String(loupeEnabled));
        if (!loupeEnabled) loupeEl.classList.add("hidden");
      } else if (tool === "ruler") {
        rulerEnabled = !rulerEnabled;
        btn.classList.toggle("active", rulerEnabled);
        btn.setAttribute("aria-pressed", String(rulerEnabled));
        if (!rulerEnabled) rulerEl.classList.add("hidden");
      } else if (tool === "zoom-in") {
        manualZoomMul = clamp(manualZoomMul + 0.28, 1, 2.1);
      } else if (tool === "zoom-out") {
        manualZoomMul = clamp(manualZoomMul - 0.28, 1, 2.1);
        if (manualZoomMul <= 1.02) manualPanOffset = { x: 0, y: 0 };
      } else if (tool === "zoom-reset") {
        manualZoomMul = 1;
        manualPanOffset = { x: 0, y: 0 };
      }
    });
  });

  if (rulerRotBtn) {
    rulerRotBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      if (labelsHidden) return;
      rulerAngle = (rulerAngle + 45) % 180;
    });
  }

  pinBtns.forEach((btn) => {
    btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      if (labelsHidden) return;
      activePinId = btn.getAttribute("data-pin-id") || activePinId;
      updatePinInspectorUI();
    });
  });

  chipBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      if (labelsHidden) return;
      activePinId = btn.getAttribute("data-chip-pin") || activePinId;
      updatePinInspectorUI();
    });
  });

  root.querySelectorAll("[data-sync-btn]").forEach((btn) => {
    btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const pin = pins.find((p) => p.id === activePinId) || pins[0];
      syncTopicTextFromPin(topic.id, pin);
    });
  });

  sceneDotBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.getAttribute("data-scene-idx") || 0);
      sceneElapsed = 0;
      applyScene(idx, true);
      updateTimelineUI();
    });
  });

  playBtn.addEventListener("click", () => {
    isPlaying = !isPlaying;
    playBtn.textContent = isPlaying ? "إيقاف" : "تشغيل";
    playBtn.classList.toggle("playing", isPlaying);
  });

  replayBtn.addEventListener("click", () => {
    sceneElapsed = 0;
    applyScene(0, true);
    isPlaying = true;
    playBtn.textContent = "إيقاف";
    playBtn.classList.add("playing");
    updateTimelineUI();
  });

  step1sBtn.addEventListener("click", () => {
    seekToGlobalTime(getTotalElapsed() + 1);
  });

  root.querySelectorAll("[data-speed]").forEach((btn) => {
    btn.addEventListener("click", () => {
      playbackSpeed = Number(btn.getAttribute("data-speed") || 1);
      root.querySelectorAll("[data-speed]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
    });
  });

  if (varSlider) {
    varSlider.addEventListener("input", () => {
      varValue = Number(varSlider.value);
      updateStatusUI();
    });
  }

  const handleScrubPointer = (clientX) => {
    const rect = scrubber.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = clamp((clientX - rect.left) / rect.width, 0, 1);
    seekToGlobalTime(ratio * totalDuration);
  };
  scrubber.addEventListener("pointerdown", (ev) => {
    dragMode = "scrubber";
    scrubber.setPointerCapture(ev.pointerId);
    handleScrubPointer(ev.clientX);
  });
  scrubber.addEventListener("pointermove", (ev) => {
    if (dragMode === "scrubber") handleScrubPointer(ev.clientX);
  });
  scrubber.addEventListener("pointerup", (ev) => {
    if (dragMode === "scrubber") {
      dragMode = null;
      scrubber.releasePointerCapture(ev.pointerId);
    }
  });

  const onViewportPointerDown = (ev) => {
    if (labelsHidden) return;
    if (ev.target.closest(".studio-pin, .studio-ruler-rot")) return;

    const rect = viewport.getBoundingClientRect();
    const lx = ev.clientX - rect.left;
    const ly = ev.clientY - rect.top;

    if (ev.target.closest("[data-ruler]") && rulerEnabled) {
      dragMode = "ruler";
      dragStart = { x: ev.clientX, y: ev.clientY, rx: rulerPos.x, ry: rulerPos.y };
      viewport.setPointerCapture(ev.pointerId);
      return;
    }

    const sc = scenes[sceneIdx];
    const min = Number(spec.varMin ?? 0);
    const max = Number(spec.varMax ?? 100);
    const varNorm = clamp((varValue - min) / Math.max(1, max - min), 0, 1);
    const anchor = getHandleAnchorNormalized(sc, pins, varNorm);
    const handlePx = projectNormalizedPoint(anchor.x, anchor.y, rect.width, rect.height, liveCamTransform);

    if (Math.hypot(lx - handlePx.x, ly - handlePx.y) <= 28) {
      dragMode = "handle";
      viewport.setPointerCapture(ev.pointerId);
      return;
    }

    if (liveCamTransform.zoom > 1.05) {
      dragMode = "pan";
      dragStart = {
        x: ev.clientX,
        y: ev.clientY,
        panX: manualPanOffset.x,
        panY: manualPanOffset.y
      };
      viewport.setPointerCapture(ev.pointerId);
    }
  };

  const onViewportPointerMove = (ev) => {
    if (labelsHidden) return;
    const rect = viewport.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    loupePointer = {
      active: true,
      x: ev.clientX - rect.left,
      y: ev.clientY - rect.top
    };

    if (dragMode === "ruler") {
      const dx = (ev.clientX - dragStart.x) / rect.width;
      const dy = (ev.clientY - dragStart.y) / rect.height;
      rulerPos.x = clamp(dragStart.rx + dx, 0.02, 0.72);
      rulerPos.y = clamp(dragStart.ry + dy, 0.06, 0.88);
      return;
    }

    if (dragMode === "handle") {
      const sc = scenes[sceneIdx];
      const guides = sc.guides || [];
      const min = Number(spec.varMin ?? 0);
      const max = Number(spec.varMax ?? 100);
      const imgNormX = clamp(
        (loupePointer.x - liveCamTransform.tx) / Math.max(1, rect.width * liveCamTransform.zoom),
        0,
        1
      );
      const imgNormY = clamp(
        (loupePointer.y - liveCamTransform.ty) / Math.max(1, rect.height * liveCamTransform.zoom),
        0,
        1
      );

      let ratio = 0.5;
      if (guides.length > 0) {
        const g = guides[0];
        const gdx = g.x2 - g.x1;
        const gdy = g.y2 - g.y1;
        const denom = Math.max(0.001, gdx * gdx + gdy * gdy);
        const proj = ((imgNormX - g.x1) * gdx + (imgNormY - g.y1) * gdy) / denom;
        ratio = clamp((proj - 0.18) / 0.64, 0, 1);
      } else {
        const activePin = pins.find((p) => p.id === activePinId) || pins[0];
        const baseX = activePin ? activePin.nx : 0.5;
        ratio = clamp((imgNormX - (baseX - 0.06)) / 0.12, 0, 1);
      }
      varValue = Math.round(min + ratio * (max - min));
      updateStatusUI();
      return;
    }

    if (dragMode === "pan") {
      const dx = (ev.clientX - dragStart.x) / (rect.width * liveCamTransform.zoom);
      const dy = (ev.clientY - dragStart.y) / (rect.height * liveCamTransform.zoom);
      manualPanOffset.x = clamp(dragStart.panX - dx, -0.35, 0.35);
      manualPanOffset.y = clamp(dragStart.panY - dy, -0.35, 0.35);
    }
  };

  const onViewportPointerUp = (ev) => {
    if (dragMode === "ruler" || dragMode === "handle" || dragMode === "pan") {
      dragMode = null;
      try {
        viewport.releasePointerCapture(ev.pointerId);
      } catch {
        // Ignore if not captured
      }
    }
  };

  const onViewportPointerLeave = () => {
    loupePointer.active = false;
    loupeEl.classList.add("hidden");
  };

  viewport.addEventListener("pointerdown", onViewportPointerDown);
  viewport.addEventListener("pointermove", onViewportPointerMove);
  viewport.addEventListener("pointerup", onViewportPointerUp);
  viewport.addEventListener("pointerleave", onViewportPointerLeave);

  const ticksEl = root.querySelector(".studio-ruler-ticks");
  if (ticksEl) {
    let ticksHtml = "";
    for (let mm = 0; mm <= 20; mm++) {
      const major = mm % 5 === 0;
      ticksHtml +=
        '<span class="studio-tick' +
        (major ? " major" : "") +
        '">' +
        (major ? '<i class="ltr">' + mm + "</i>" : "") +
        "</span>";
    }
    ticksEl.innerHTML = ticksHtml;
  }

  let rafId = 0;
  let lastFrameMs = performance.now();
  let lastCanvasSize = { w: 0, h: 0, dpr: 1 };

  const tick = (nowMs) => {
    const dt = clamp((nowMs - lastFrameMs) / 1000, 0, 0.1);
    lastFrameMs = nowMs;

    if (isPlaying) {
      const curDur = Math.max(2, Number(scenes[sceneIdx].duration || 6));
      sceneElapsed += dt * playbackSpeed;
      if (sceneElapsed >= curDur) {
        if (sceneIdx < scenes.length - 1) {
          sceneElapsed = 0;
          applyScene(sceneIdx + 1, true);
        } else {
          sceneElapsed = curDur;
          isPlaying = false;
          playBtn.textContent = "تشغيل";
          playBtn.classList.remove("playing");
        }
      }
      updateTimelineUI();
    }

    const sc = scenes[sceneIdx];
    const targetCamX = clamp(Number(sc.camX ?? 0.5) + manualPanOffset.x, 0.04, 0.96);
    const targetCamY = clamp(Number(sc.camY ?? 0.5) + manualPanOffset.y, 0.04, 0.96);
    const targetZoom = clamp(Number(sc.camZoom ?? 1.04) * manualZoomMul, 1, 3.2);

    const smooth = 1 - Math.exp(-dt * 7.2);
    curCam.x += (targetCamX - curCam.x) * smooth;
    curCam.y += (targetCamY - curCam.y) * smooth;
    curCam.zoom += (targetZoom - curCam.zoom) * smooth;

    const w = viewport.clientWidth;
    const h = viewport.clientHeight;
    if (w > 0 && h > 0) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (
        lastCanvasSize.w !== w ||
        lastCanvasSize.h !== h ||
        lastCanvasSize.dpr !== dpr
      ) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        lastCanvasSize = { w, h, dpr };
      }

      liveCamTransform = computeCameraTransform(w, h, curCam.x, curCam.y, curCam.zoom);
      camLayer.style.transformOrigin = "0 0";
      camLayer.style.transform = `translate3d(${liveCamTransform.tx.toFixed(
        2
      )}px, ${liveCamTransform.ty.toFixed(2)}px, 0) scale(${liveCamTransform.zoom.toFixed(4)})`;

      if (!labelsHidden) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        renderStudioOverlayFrame(
          ctx,
          w,
          h,
          spec,
          sc,
          pins,
          varValue,
          nowMs,
          liveCamTransform,
          dragMode === "handle"
        );

        pinBtns.forEach((btn) => {
          const pid = btn.getAttribute("data-pin-id");
          const pin = pins.find((p) => p.id === pid);
          if (!pin) return;
          const pt = projectNormalizedPoint(pin.nx, pin.ny, w, h, liveCamTransform);
          const bx = clamp(pt.x, 18, w - 18);
          const by = clamp(pt.y, 18, h - 18);
          btn.style.left = bx.toFixed(1) + "px";
          btn.style.top = by.toFixed(1) + "px";
        });

        updateLoupeGraphics(w, h);
        updateRulerPosition(w, h);
      }
    }

    rafId = window.requestAnimationFrame(tick);
  };

  applyScene(0, true);
  updateTimelineUI();
  rafId = window.requestAnimationFrame(tick);

  activeCleanupFns.push(() => {
    window.cancelAnimationFrame(rafId);
    viewport.removeEventListener("pointerdown", onViewportPointerDown);
    viewport.removeEventListener("pointermove", onViewportPointerMove);
    viewport.removeEventListener("pointerup", onViewportPointerUp);
    viewport.removeEventListener("pointerleave", onViewportPointerLeave);
    if (stageEl) stageEl.innerHTML = "";
  });
}
