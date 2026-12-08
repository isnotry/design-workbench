import type { RegionMeta, Stroke } from "./types";

export const SUPPORTED_SIZES = {
  square: { width: 1024, height: 1024 },
  landscape: { width: 1536, height: 1024 },
  portrait: { width: 1024, height: 1536 },
} as const;

export const MASK_COLOR = "rgba(255, 74, 102, 1)";

export function pickSize(width: number, height: number) {
  const ratio = width / height;
  if (ratio >= 1.15) return SUPPORTED_SIZES.landscape;
  if (ratio <= 0.87) return SUPPORTED_SIZES.portrait;
  return SUPPORTED_SIZES.square;
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("图片读取失败"));
    img.src = src;
  });
}

/** 等比铺满目标画布，居中裁切，保证输出尺寸符合 gpt-image-1 要求 */
export function coverCanvas(img: HTMLImageElement, width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  const scale = Math.max(width / img.naturalWidth, height / img.naturalHeight);
  const w = img.naturalWidth * scale;
  const h = img.naturalHeight * scale;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, (width - w) / 2, (height - h) / 2, w, h);
  return canvas;
}

/** 一笔的外接矩形，含笔刷半径，单位是图像像素 */
export function strokeBounds(stroke: Stroke) {
  const p = stroke.points;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i + 1 < p.length; i += 2) {
    minX = Math.min(minX, p[i]);
    maxX = Math.max(maxX, p[i]);
    minY = Math.min(minY, p[i + 1]);
    maxY = Math.max(maxY, p[i + 1]);
  }
  if (!Number.isFinite(minX)) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
  const pad = stroke.lasso ? 0 : stroke.size / 2;
  return {
    x: Math.max(0, Math.round(minX - pad)),
    y: Math.max(0, Math.round(minY - pad)),
    width: Math.round(maxX - minX + pad * 2),
    height: Math.round(maxY - minY + pad * 2),
  };
}

function traceStroke(ctx: CanvasRenderingContext2D, stroke: Stroke) {
  const p = stroke.points;
  if (p.length < 2) return;

  if (stroke.lasso) {
    if (p.length < 6) return;
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    for (let i = 2; i + 1 < p.length; i += 2) {
      ctx.lineTo(p[i], p[i + 1]);
    }
    ctx.closePath();
    ctx.fill();
    return;
  }

  if (p.length === 2) {
    ctx.beginPath();
    ctx.arc(p[0], p[1], Math.max(stroke.size / 2, 0.5), 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(p[0], p[1]);
  if (p.length === 4) {
    ctx.lineTo(p[2], p[3]);
  } else {
    for (let i = 2; i < p.length - 2; i += 2) {
      const mx = (p[i] + p[i + 2]) / 2;
      const my = (p[i + 1] + p[i + 3]) / 2;
      ctx.quadraticCurveTo(p[i], p[i + 1], mx, my);
    }
    ctx.lineTo(p[p.length - 2], p[p.length - 1]);
  }
  ctx.stroke();
}

/**
 * display: 透明底 + 红色笔迹，用于画布叠加预览
 * export:  白色不透明底 + 涂抹处透明，符合 OpenAI mask 语义（透明区域 = 重绘区域）
 */
export function drawMaskCanvas(
  strokes: Stroke[],
  width: number,
  height: number,
  mode: "display" | "export",
) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (mode === "export") {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
  }

  for (const stroke of strokes) {
    if (mode === "export") {
      ctx.globalCompositeOperation = "destination-out";
      ctx.strokeStyle = "#ffffff";
      ctx.fillStyle = "#ffffff";
    } else {
      ctx.globalCompositeOperation = "source-over";
      ctx.strokeStyle = MASK_COLOR;
      ctx.fillStyle = MASK_COLOR;
    }
    ctx.lineWidth = Math.max(stroke.size, 1);
    traceStroke(ctx, stroke);
  }

  ctx.globalCompositeOperation = "source-over";
  return canvas;
}

/**
 * 给提示词模型看的合成图：原图 + 半透明红色涂抹 + 区域编号
 * labels 为图像坐标系下的编号锚点
 */
export function buildPreviewDataUrl(
  base: HTMLCanvasElement,
  strokes: Stroke[],
  labels: { index: number; x: number; y: number }[] = [],
  maxSide = 768,
) {
  const ratio = Math.min(1, maxSide / Math.max(base.width, base.height));
  const w = Math.round(base.width * ratio);
  const h = Math.round(base.height * ratio);

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(base, 0, 0, w, h);

  const mask = drawMaskCanvas(strokes, base.width, base.height, "display");
  ctx.globalAlpha = 0.6;
  ctx.drawImage(mask, 0, 0, w, h);
  ctx.globalAlpha = 1;

  for (const label of labels) {
    const cx = Math.min(w - 16, Math.max(16, label.x * ratio));
    const cy = Math.min(h - 16, Math.max(16, label.y * ratio));
    ctx.beginPath();
    ctx.arc(cx, cy, 17, 0, Math.PI * 2);
    ctx.fillStyle = "#ff2b4a";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(255,255,255,0.92)";
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 17px -apple-system, Helvetica, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(label.index), cx, cy + 0.5);
  }

  return canvas.toDataURL("image/jpeg", 0.86);
}

/** 最终发给 images/edits 的 prompt：区域编号 + 图像坐标 + 说明 */
export function assemblePrompt(
  width: number,
  height: number,
  regions: RegionMeta[],
  brief: string,
) {
  const lines = [
    `Edit only the masked regions of this ${width}x${height} image; keep every unmasked area unchanged.`,
  ];
  if (brief.trim()) {
    lines.push(`Overall direction: ${brief.trim()}`);
  }
  for (const region of regions) {
    const text = (region.refined || region.note).trim() || "refine this area naturally";
    lines.push(
      `Region ${region.index} at x=${region.x}, y=${region.y}, w=${region.width}, h=${region.height}: ${text}`,
    );
  }
  return lines.join("\n");
}

export function dataUrlToCanvas(dataUrl: string, width: number, height: number) {
  return loadImage(dataUrl).then((img) => coverCanvas(img, width, height));
}

export function uid() {
  return Math.random().toString(36).slice(2, 10);
}
