import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import CanvasStage from "./components/CanvasStage";
import Icon from "./components/Icon";
import PromptPanel from "./components/PromptPanel";
import SettingsDialog from "./components/SettingsDialog";
import VersionStrip from "./components/VersionStrip";
import * as api from "./lib/api";
import {
  assemblePrompt,
  buildPreviewDataUrl,
  coverCanvas,
  drawMaskCanvas,
  loadImage,
  pickSize,
  strokeBounds,
  uid,
} from "./lib/image";
import type {
  ConfigView,
  RegionMeta,
  Stroke,
  ToastState,
  Tool,
  Version,
} from "./lib/types";

type Base = { canvas: HTMLCanvasElement; width: number; height: number };
type Editing = { id: string; value: string; isNew: boolean };

export default function App() {
  const [config, setConfig] = useState<ConfigView | null>(null);
  const [versions, setVersions] = useState<Version[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [base, setBase] = useState<Base | null>(null);

  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [draft, setDraft] = useState<Stroke | null>(null);
  const draftRef = useRef<Stroke | null>(null);
  const [tool, setTool] = useState<Tool>("brush");
  const [brushSize, setBrushSize] = useState(48);
  const [editing, setEditing] = useState<Editing | null>(null);

  const [brief, setBrief] = useState("");
  const [style, setStyle] = useState("保持原样");
  const [notes, setNotes] = useState("");
  const [optimizing, setOptimizing] = useState(false);
  const [generating, setGenerating] = useState(false);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [dragging, setDragging] = useState(false);

  const fileRef = useRef<HTMLInputElement>(null);

  const showToast = useCallback(
    (text: string, kind: "info" | "error" | "success" = "info") => {
      setToast({ id: Date.now(), kind, text });
    },
    [],
  );

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    api
      .getConfig()
      .then(setConfig)
      .catch(() => {
        /* 浏览器预览时忽略 */
      });
  }, []);

  /** 每一笔都是一个可标注的区域 */
  const regions = useMemo<RegionMeta[]>(() => {
    return strokes.map((s, i) => {
        const b = strokeBounds(s);
        return {
          id: s.id,
          index: i + 1,
          x: b.x,
          y: b.y,
          width: b.width,
          height: b.height,
          note: s.note ?? "",
          refined: s.refined,
        };
      });
  }, [strokes]);

  const finalPrompt = useMemo(() => {
    if (!base || regions.length === 0) return "";
    return assemblePrompt(base.width, base.height, regions, brief);
  }, [base, brief, regions]);

  const resetMask = useCallback(() => {
    setStrokes([]);
    setDraft(null);
    draftRef.current = null;
    setEditing(null);
  }, []);

  const loadFile = useCallback(
    async (file: File) => {
      if (!file.type.startsWith("image/")) {
        showToast("只能打开图片文件", "error");
        return;
      }
      try {
        const url = URL.createObjectURL(file);
        const img = await loadImage(url);
        URL.revokeObjectURL(url);
        const size = pickSize(img.naturalWidth, img.naturalHeight);
        const canvas = coverCanvas(img, size.width, size.height);
        const version: Version = {
          id: uid(),
          dataUrl: canvas.toDataURL("image/png"),
          label: "原图",
          width: size.width,
          height: size.height,
          createdAt: Date.now(),
        };
        setVersions([version]);
        setActiveId(version.id);
        setBase({ canvas, width: size.width, height: size.height });
        resetMask();
        setNotes("");
        showToast(
          `已载入 ${img.naturalWidth}×${img.naturalHeight}，按重绘规格适配为 ${size.width}×${size.height}`,
          "success",
        );
      } catch (e) {
        showToast(e instanceof Error ? e.message : String(e), "error");
      }
    },
    [resetMask, showToast],
  );

  const selectVersion = useCallback(
    async (v: Version) => {
      if (v.id === activeId) return;
      try {
        const img = await loadImage(v.dataUrl);
        const canvas = coverCanvas(img, v.width, v.height);
        setBase({ canvas, width: v.width, height: v.height });
        setActiveId(v.id);
        resetMask();
      } catch {
        showToast("切换版本失败", "error");
      }
    },
    [activeId, resetMask, showToast],
  );

  const startStroke = useCallback(
    (p: { x: number; y: number }) => {
      const s: Stroke = {
        id: uid(),
        points: [p.x, p.y],
        size: brushSize,
        lasso: tool === "lasso",
      };
      draftRef.current = s;
      setDraft(s);
    },
    [brushSize, tool],
  );

  const moveStroke = useCallback((p: { x: number; y: number }) => {
    const d = draftRef.current;
    if (!d) return;
    const pts = d.points;
    const lastX = pts[pts.length - 2];
    const lastY = pts[pts.length - 1];
    if (Math.hypot(p.x - lastX, p.y - lastY) < 1.2) return;
    pts.push(p.x, p.y);
    setDraft({ ...d });
  }, []);

  const endStroke = useCallback(() => {
    const d = draftRef.current;
    if (!d) return;
    draftRef.current = null;
    setDraft(null);
    if (d.points.length < (d.lasso ? 6 : 2)) return;

    const stroke: Stroke = { ...d, points: [...d.points] };
    setStrokes((prev) => [...prev, stroke]);
    // 每画完一个区域，立刻弹出说明框
    setEditing({ id: stroke.id, value: "", isNew: true });
  }, []);

  const openEditor = useCallback(
    (id: string) => {
      const stroke = strokes.find((s) => s.id === id);
      if (!stroke) return;
      setEditing({ id, value: stroke.note ?? "", isNew: false });
    },
    [strokes],
  );

  const confirmEditing = useCallback(() => {
    if (!editing) return;
    const value = editing.value.trim();
    if (!value) {
      setStrokes((prev) => prev.filter((s) => s.id !== editing.id));
      showToast(editing.isNew ? "没写说明，这一笔已撤销" : "说明为空，区域已删除");
    } else {
      setStrokes((prev) =>
        prev.map((s) =>
          s.id === editing.id
            ? { ...s, note: value, refined: s.note === value ? s.refined : undefined }
            : s,
        ),
      );
    }
    setEditing(null);
  }, [editing, showToast]);

  const cancelEditing = useCallback(() => {
    if (!editing) return;
    if (editing.isNew) {
      setStrokes((prev) => prev.filter((s) => s.id !== editing.id));
    }
    setEditing(null);
  }, [editing]);

  const updateNote = useCallback((id: string, value: string) => {
    setStrokes((prev) =>
      prev.map((s) =>
        s.id === id ? { ...s, note: value, refined: value === s.note ? s.refined : undefined } : s,
      ),
    );
  }, []);

  const updateRefined = useCallback((id: string, value: string) => {
    setStrokes((prev) => prev.map((s) => (s.id === id ? { ...s, refined: value } : s)));
  }, []);

  const removeRegion = useCallback((id: string) => {
    setStrokes((prev) => prev.filter((s) => s.id !== id));
    setEditing((cur) => (cur?.id === id ? null : cur));
  }, []);

  const undo = useCallback(() => {
    setStrokes((prev) => prev.slice(0, -1));
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);
      const meta = e.metaKey || e.ctrlKey;
      if (meta && e.key.toLowerCase() === "z" && !typing && !editing) {
        e.preventDefault();
        undo();
        return;
      }
      if (typing || meta || editing) return;
      if (e.key.toLowerCase() === "b") setTool("brush");
      if (e.key.toLowerCase() === "l") setTool("lasso");
      if (e.key === "[") setBrushSize((v) => Math.max(6, Math.round(v * 0.8)));
      if (e.key === "]") setBrushSize((v) => Math.min(200, Math.round(v * 1.25)));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editing, undo]);

  useEffect(() => {
    if (editing && !strokes.some((s) => s.id === editing.id)) {
      setEditing(null);
    }
  }, [editing, strokes]);

  const requireReady = useCallback(() => {
    if (!base) return false;
    if (regions.length === 0) {
      showToast("先用画笔涂出要改的区域", "error");
      return false;
    }
    const missing = regions.find((r) => !r.note.trim());
    if (missing) {
      setEditing({ id: missing.id, value: "", isNew: false });
      showToast(`区域 ${missing.index} 还没写说明`, "error");
      return false;
    }
    if (!config?.has_key) {
      setSettingsOpen(true);
      showToast("先配置 API Key", "error");
      return false;
    }
    return true;
  }, [base, config, regions, showToast]);

  const handleOptimize = useCallback(async () => {
    if (!requireReady() || !base) return;
    setOptimizing(true);
    try {
      const labels = regions.map((r) => ({ index: r.index, x: r.x + 14, y: r.y + 14 }));
      const preview = buildPreviewDataUrl(base.canvas, strokes, labels, 768);
      const reply = await api.optimizePrompt({
        preview_data_url: preview,
        brief,
        style: style === "保持原样" ? "" : style,
        width: base.width,
        height: base.height,
        regions: regions.map((r) => ({
          index: r.index,
          x: r.x,
          y: r.y,
          width: r.width,
          height: r.height,
          note: r.note,
        })),
      });

      setStrokes((prev) =>
        prev.map((s) => {
          const meta = regions.find((r) => r.id === s.id);
          if (!meta) return s;
          const hit = reply.regions.find((p) => p.index === meta.index);
          return hit ? { ...s, refined: hit.prompt } : s;
        }),
      );
      setNotes(reply.notes || "已按区域改写");
      showToast("已按区域生成英文提示词，可手动微调", "success");
    } catch (e) {
      showToast(e instanceof Error ? e.message : String(e), "error");
    } finally {
      setOptimizing(false);
    }
  }, [base, brief, regions, requireReady, showToast, strokes, style]);

  const handleGenerate = useCallback(async () => {
    if (!requireReady() || !base) return;
    const prompt = assemblePrompt(base.width, base.height, regions, brief);
    setGenerating(true);
    try {
      const mask = drawMaskCanvas(strokes, base.width, base.height, "export");
      const reply = await api.inpaint({
        image_data_url: base.canvas.toDataURL("image/png"),
        mask_data_url: mask.toDataURL("image/png"),
        prompt,
        size: `${base.width}x${base.height}`,
      });

      const img = await loadImage(reply.image_data_url);
      const size = pickSize(img.naturalWidth, img.naturalHeight);
      const canvas = coverCanvas(img, size.width, size.height);
      const index = versions.filter((v) => v.label.startsWith("重绘")).length + 1;
      const version: Version = {
        id: uid(),
        dataUrl: canvas.toDataURL("image/png"),
        label: `重绘 ${index}`,
        prompt: reply.revised_prompt || prompt,
        width: size.width,
        height: size.height,
        createdAt: Date.now(),
      };
      setVersions((prev) => [...prev, version]);
      setActiveId(version.id);
      setBase({ canvas, width: size.width, height: size.height });
      resetMask();
      showToast(`重绘完成，已存到 ${reply.saved_path}`, "success");
    } catch (e) {
      showToast(e instanceof Error ? e.message : String(e), "error");
    } finally {
      setGenerating(false);
    }
  }, [base, brief, regions, requireReady, resetMask, showToast, strokes, versions]);

  const handleDownload = useCallback(async () => {
    const active = versions.find((v) => v.id === activeId);
    if (!active) return;
    try {
      const path = await api.saveCopy(active.dataUrl);
      if (path) showToast(`已保存到 ${path}`, "success");
    } catch (e) {
      showToast(e instanceof Error ? e.message : String(e), "error");
    }
  }, [activeId, showToast, versions]);

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void loadFile(file);
  };

  return (
    <div className="app">
      <header className="topbar" data-tauri-drag-region>
        <div className="brand" data-tauri-drag-region>
          <span className="brand-mark" />
          <span className="brand-name">设计工作台</span>
          <span className="brand-tag">alpha</span>
        </div>

        <div className="top-actions">
          <button className="btn ghost" onClick={() => fileRef.current?.click()}>
            <Icon name="image" size={16} /> 打开图片
          </button>
          <button
            className={`pill ${config?.has_key ? "ok" : ""}`}
            onClick={() => setSettingsOpen(true)}
          >
            <span className="dot" />
            {config?.has_key ? `Key ${config.key_hint}` : "未配置 Key"}
          </button>
          <button className="btn icon ghost" onClick={() => setSettingsOpen(true)} title="设置">
            <Icon name="settings" size={17} />
          </button>
        </div>
      </header>

      <main className="workspace">
        <section
          className={`canvas-area ${dragging ? "dragging" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
        >
          {base ? (
            <>
              <CanvasStage
                base={base.canvas}
                width={base.width}
                height={base.height}
                strokes={strokes}
                draft={draft}
                tool={tool}
                brushSize={brushSize}
                regions={regions}
                editing={editing}
                onStart={startStroke}
                onMove={moveStroke}
                onEnd={endStroke}
                onEditRegion={openEditor}
                onEditingChange={(value) =>
                  setEditing((cur) => (cur ? { ...cur, value } : cur))
                }
                onEditingConfirm={confirmEditing}
                onEditingCancel={cancelEditing}
              />

              <div className="canvas-toolbar">
                <button
                  className={`tool ${tool === "brush" ? "on" : ""}`}
                  onClick={() => setTool("brush")}
                  title="画笔 (B)"
                >
                  <Icon name="brush" size={17} />
                </button>
                <button
                  className={`tool ${tool === "lasso" ? "on" : ""}`}
                  onClick={() => setTool("lasso")}
                  title="套索圈选 (L)"
                >
                  <Icon name="lasso" size={17} />
                </button>
                <span className="tb-divider" />
                {tool === "lasso" ? (
                  <span className="size-num wide">圈选</span>
                ) : (
                  <>
                    <span className="size-num">{brushSize}</span>
                    <input
                      className="range"
                      type="range"
                      min={6}
                      max={200}
                      step={2}
                      value={brushSize}
                      onChange={(e) => setBrushSize(Number(e.target.value))}
                    />
                  </>
                )}
                <span className="tb-divider" />
                <button
                  className="tool"
                  onClick={undo}
                  disabled={strokes.length === 0}
                  title="撤销 (⌘Z)"
                >
                  <Icon name="undo" size={17} />
                </button>
                <button
                  className="tool"
                  onClick={resetMask}
                  disabled={strokes.length === 0}
                  title="清空涂抹"
                >
                  <Icon name="trash" size={17} />
                </button>
              </div>

              {generating && (
                <div className="canvas-loading">
                  <span className="spinner light" />
                  <span>模型正在重绘涂抹区域…</span>
                </div>
              )}
            </>
          ) : (
            <div className="empty">
              <div className="empty-art">
                <Icon name="image" size={30} />
              </div>
              <h1>拖一张图进来</h1>
              <p>或者从本地选一张，涂抹局部后让模型只改这一块。</p>
              <button className="btn primary" onClick={() => fileRef.current?.click()}>
                <Icon name="arrow" size={16} /> 打开图片
              </button>
              <p className="empty-note">
                支持 JPG / PNG / WebP，自动适配 1024×1024、1536×1024、1024×1536
              </p>
              <div className="shortcuts">
                <span><kbd>B</kbd> 画笔</span>
                <span><kbd>L</kbd> 套索</span>
                <span><kbd>⌘Z</kbd> 撤销</span>
                <span><kbd>[</kbd> / <kbd>]</kbd> 笔刷大小</span>
              </div>
            </div>
          )}

          {dragging && <div className="drop-hint">松手载入图片</div>}
        </section>

        <aside className="side">
          <PromptPanel
            regions={regions}
            brief={brief}
            onBrief={setBrief}
            style={style}
            onStyle={setStyle}
            finalPrompt={finalPrompt}
            notes={notes}
            hasKey={!!config?.has_key}
            optimizing={optimizing}
            generating={generating}
            onNote={updateNote}
            onRefined={updateRefined}
            onEditRegion={openEditor}
            onRemoveRegion={removeRegion}
            onOptimize={handleOptimize}
            onGenerate={handleGenerate}
            onOpenSettings={() => setSettingsOpen(true)}
          />
          <VersionStrip
            versions={versions}
            activeId={activeId}
            onSelect={selectVersion}
            onDownload={handleDownload}
            canDownload={!!activeId}
          />
        </aside>
      </main>

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void loadFile(file);
          e.target.value = "";
        }}
      />

      <SettingsDialog
        open={settingsOpen}
        config={config}
        onClose={() => setSettingsOpen(false)}
        onSaved={setConfig}
        onToast={showToast}
      />

      {toast && (
        <div className={`toast ${toast.kind}`} key={toast.id}>
          {toast.text}
        </div>
      )}
    </div>
  );
}
