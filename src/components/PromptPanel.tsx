import { useState } from "react";
import Icon from "./Icon";
import type { RegionMeta } from "../lib/types";

const STYLES = ["保持原样", "写实摄影", "3D 渲染", "手绘插画", "胶片质感", "极简图形"];

type Props = {
  regions: RegionMeta[];
  brief: string;
  onBrief: (v: string) => void;
  style: string;
  onStyle: (v: string) => void;
  finalPrompt: string;
  notes: string;
  hasKey: boolean;
  optimizing: boolean;
  generating: boolean;
  onNote: (id: string, value: string) => void;
  onRefined: (id: string, value: string) => void;
  onEditRegion: (id: string) => void;
  onRemoveRegion: (id: string) => void;
  onOptimize: () => void;
  onGenerate: () => void;
  onOpenSettings: () => void;
};

export default function PromptPanel(props: Props) {
  const {
    regions,
    brief,
    onBrief,
    style,
    onStyle,
    finalPrompt,
    notes,
    hasKey,
    optimizing,
    generating,
    onNote,
    onRefined,
    onEditRegion,
    onRemoveRegion,
    onOptimize,
    onGenerate,
    onOpenSettings,
  } = props;

  const [copied, setCopied] = useState(false);
  const [promptOpen, setPromptOpen] = useState(false);
  const busy = optimizing || generating;

  const copyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(finalPrompt);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      /* 忽略剪贴板权限问题 */
    }
  };

  return (
    <div className="inspector">
      <div className="ins-scroll">
      <div className="ins-section">
        <div className="ins-head">
          <span className="step">1</span>
          <span>涂抹要改的地方</span>
          <span className="ins-hint">{regions.length > 0 ? `${regions.length} 个区域` : "未涂抹"}</span>
        </div>
      </div>

      <div className="ins-section">
        <div className="ins-head">
          <span className="step">2</span>
          <span>区域说明</span>
          <span className="ins-hint">
            {regions.length > 0 ? `${regions.filter((r) => r.note.trim()).length}/${regions.length} 已填写` : ""}
          </span>
        </div>

        {regions.length === 0 && (
          <div className="region-empty">
            <Icon name="brush" size={16} />
            还没有区域，先在画布上涂一笔
          </div>
        )}

        <div className="region-list">
          {regions.map((region) => (
            <div className="region-item" key={region.id}>
              <div className="region-item-head">
                <button className="region-no" onClick={() => onEditRegion(region.id)}>
                  {region.index}
                </button>
                <span className="region-pos">
                  x{region.x} y{region.y} · {region.width}×{region.height} px
                </span>
                <button
                  className="region-del"
                  title="删除这个区域"
                  onClick={() => onRemoveRegion(region.id)}
                >
                  <Icon name="close" size={12} />
                </button>
              </div>
              <textarea
                className="field region-note"
                rows={2}
                value={region.note}
                placeholder="这块想改成什么？优化时会自动生成英文"
                onChange={(e) => onNote(region.id, e.target.value)}
              />
              {region.refined ? (
                <input
                  className="input mono region-en"
                  value={region.refined}
                  title="模型改写后的英文 prompt，可手动改"
                  onChange={(e) => onRefined(region.id, e.target.value)}
                />
              ) : null}
            </div>
          ))}
        </div>

        <input
          className="input"
          value={brief}
          placeholder="整体要求（可选），如：保持原图色调"
          onChange={(e) => onBrief(e.target.value)}
        />

        <div className="chips">
          {STYLES.map((s) => (
            <button
              key={s}
              className={`chip ${style === s ? "on" : ""}`}
              onClick={() => onStyle(s)}
            >
              {s}
            </button>
          ))}
        </div>

        <button className="btn ghost full" onClick={onOptimize} disabled={busy || regions.length === 0}>
          {optimizing ? <span className="spinner" /> : <Icon name="sparkles" size={16} />}
          {optimizing ? "正在看图改写…" : "优化提示词"}
        </button>

        {notes && (
          <p className="ins-note">
            <Icon name="sparkles" size={13} /> {notes}
          </p>
        )}

        {!hasKey && (
          <p className="ins-desc warn">
            还没配置 API Key，<button className="link" onClick={onOpenSettings}>去设置</button>
          </p>
        )}
      </div>

      <div className="ins-section">
        <div className="ins-head">
          <span className="step">3</span>
          <span>最终提示词</span>
          <button className="btn tiny ghost ins-copy" onClick={copyPrompt} disabled={!finalPrompt}>
            {copied ? "已复制" : "复制"}
          </button>
        </div>
        <button
          className="prompt-summary"
          onClick={() => setPromptOpen(true)}
          disabled={!finalPrompt}
        >
          <span>{regions.length} 个区域 · 含 x/y/w/h 坐标</span>
          <span className="prompt-toggle">查看</span>
        </button>
      </div>

      </div>

      <div className="ins-footer">
        <button
          className="btn primary full lg"
          onClick={onGenerate}
          disabled={busy || regions.length === 0}
        >
          {generating ? <span className="spinner light" /> : <Icon name="brush" size={17} />}
          {generating ? "重绘中，约 20–60 秒…" : "重新生图"}
        </button>
        <p className="ins-desc center">原图 + 遮罩 + 区域坐标说明，一起提交</p>
      </div>

      {promptOpen && (
        <div className="overlay" onClick={() => setPromptOpen(false)}>
          <div className="dialog prompt-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="dialog-head">
              <div className="dialog-title">
                <Icon name="sparkles" size={16} /> 最终提示词
              </div>
              <button className="btn tiny ghost" onClick={copyPrompt} disabled={!finalPrompt}>
                {copied ? "已复制" : "复制"}
              </button>
              <button className="btn icon ghost" onClick={() => setPromptOpen(false)}>
                <Icon name="close" size={16} />
              </button>
            </div>
            <div className="dialog-body">
              <pre className="prompt-preview tall">{finalPrompt}</pre>
              <p className="ins-desc">
                每个区域的编号、坐标和说明会拼进这段文本，重绘时原样发给 images/edits。
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
