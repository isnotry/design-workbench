import { useEffect, useRef, useState } from "react";
import { Circle, Image as KonvaImage, Layer, Stage } from "react-konva";
import Konva from "konva";
import { drawMaskCanvas, MASK_COLOR } from "../lib/image";
import type { RegionMeta, Stroke, Tool } from "../lib/types";
import Icon from "./Icon";

type Props = {
  base: HTMLCanvasElement;
  width: number;
  height: number;
  strokes: Stroke[];
  draft: Stroke | null;
  tool: Tool;
  brushSize: number;
  regions: RegionMeta[];
  editing: { id: string; value: string } | null;
  onStart: (p: { x: number; y: number }) => void;
  onMove: (p: { x: number; y: number }) => void;
  onEnd: () => void;
  onEditRegion: (id: string) => void;
  onEditingChange: (value: string) => void;
  onEditingConfirm: () => void;
  onEditingCancel: () => void;
};

export default function CanvasStage({
  base,
  width,
  height,
  strokes,
  draft,
  tool,
  brushSize,
  regions,
  editing,
  onStart,
  onMove,
  onEnd,
  onEditRegion,
  onEditingChange,
  onEditingConfirm,
  onEditingCancel,
}: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Konva.Stage>(null);
  const layerRef = useRef<Konva.Layer>(null);
  const maskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);

  if (!maskCanvasRef.current) {
    maskCanvasRef.current = document.createElement("canvas");
  }
  const maskCanvas = maskCanvasRef.current;

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setBox({ w: el.clientWidth, h: el.clientHeight });
    });
    ro.observe(el);
    setBox({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const canvas = maskCanvasRef.current!;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const rendered = drawMaskCanvas(draft ? [...strokes, draft] : strokes, width, height, "display");
    const ctx = canvas.getContext("2d")!;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(rendered, 0, 0);
    layerRef.current?.batchDraw();
  }, [strokes, draft, width, height]);

  useEffect(() => {
    if (!editing) return;
    const t = window.setTimeout(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    }, 30);
    return () => window.clearTimeout(t);
  }, [editing?.id]);

  // 画布尺寸与缩放
  const pad = 56;
  const scale = Math.max(
    0.05,
    Math.min((box.w - pad) / width, (box.h - pad) / height, 1),
  );
  const dispW = Math.max(1, Math.round(width * scale));
  const dispH = Math.max(1, Math.round(height * scale));

  const toImagePoint = () => {
    const pos = stageRef.current?.getPointerPosition();
    if (!pos) return null;
    return { x: pos.x / scale, y: pos.y / scale };
  };

  const editingRegion = editing ? regions.find((r) => r.id === editing.id) : null;
  const POPUP_W = 296;
  const POPUP_H = 176;
  let popupLeft = 0;
  let popupTop = 0;
  if (editingRegion) {
    const right = (editingRegion.x + editingRegion.width) * scale;
    const top = editingRegion.y * scale;
    popupLeft = Math.min(Math.max(right + 12, 8), Math.max(8, dispW - POPUP_W - 8));
    popupTop = Math.min(Math.max(top, 8), Math.max(8, dispH - POPUP_H - 8));
    if (popupLeft + POPUP_W > dispW - 8 && editingRegion.x * scale > POPUP_W + 24) {
      popupLeft = Math.max(8, editingRegion.x * scale - POPUP_W - 12);
    }
  }

  return (
    <div className="stage-wrap" ref={wrapRef}>
      <div className="stage-frame" style={{ width: dispW, height: dispH }}>
        <Stage
          ref={stageRef}
          width={dispW}
          height={dispH}
          onMouseDown={() => {
            if (editing) return;
            const p = toImagePoint();
            if (p) onStart(p);
          }}
          onMouseMove={() => {
            const p = toImagePoint();
            if (!p) return;
            setCursor({ x: p.x * scale, y: p.y * scale });
            if (!editing) onMove(p);
          }}
          onMouseUp={onEnd}
          onMouseLeave={() => {
            setCursor(null);
            if (!editing) onEnd();
          }}
          onTouchStart={() => {
            if (editing) return;
            const p = toImagePoint();
            if (p) onStart(p);
          }}
          onTouchMove={() => {
            if (editing) return;
            const p = toImagePoint();
            if (p) onMove(p);
          }}
          onTouchEnd={onEnd}
        >
          <Layer listening={false}>
            <KonvaImage image={base} width={dispW} height={dispH} />
          </Layer>
          <Layer listening={false} ref={layerRef}>
            <KonvaImage image={maskCanvas} width={dispW} height={dispH} opacity={0.55} />
            {cursor && !editing && tool !== "lasso" && (
              <Circle
                x={cursor.x}
                y={cursor.y}
                radius={Math.max(2, (brushSize / 2) * scale)}
                stroke="#ffffff"
                strokeWidth={1}
                dash={[4, 4]}
                listening={false}
                opacity={0.85}
              />
            )}
          </Layer>
        </Stage>

        {regions.map((region) => {
          const active = editing?.id === region.id;
          return (
            <button
              key={region.id}
              className={`region-badge ${active ? "on" : ""} ${region.note ? "" : "empty"}`}
              style={{
                left: region.x * scale,
                top: region.y * scale,
              }}
              title={region.note || "未填写说明"}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onEditRegion(region.id);
              }}
            >
              {region.index}
            </button>
          );
        })}

        {editing && editingRegion && (
          <div
            className="region-pop"
            style={{ left: popupLeft, top: popupTop, width: POPUP_W }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="region-pop-head">
              <span className="region-pop-idx">{editingRegion.index}</span>
              <span>我想把这里改成</span>
              <span className="region-pop-coord">
                {editingRegion.x},{editingRegion.y} · {editingRegion.width}×{editingRegion.height}
              </span>
            </div>
            <textarea
              ref={inputRef}
              className="region-pop-input"
              rows={3}
              value={editing.value}
              placeholder="例：换成磨砂玻璃，透出后面的暖光"
              onChange={(e) => onEditingChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  onEditingCancel();
                }
                if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                  e.preventDefault();
                  onEditingConfirm();
                }
              }}
            />
            <div className="region-pop-foot">
              <span className="region-pop-hint">⌘↵ 确认 · Esc 取消</span>
              <button className="btn tiny ghost" onClick={onEditingCancel}>
                取消
              </button>
              <button className="btn tiny primary" onClick={onEditingConfirm}>
                确认
              </button>
            </div>
          </div>
        )}

        <div className="stage-badge">
          {width} × {height}
          <span style={{ color: MASK_COLOR }}> · {regions.length} 个区域</span>
        </div>
      </div>
      <div className="stage-hint">
        <Icon name="brush" size={13} /> 涂一笔或圈一块，松手弹出说明框，点编号可重新编辑
      </div>
    </div>
  );
}
