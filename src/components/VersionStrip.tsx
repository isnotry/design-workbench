import Icon from "./Icon";
import type { Version } from "../lib/types";

type Props = {
  versions: Version[];
  activeId: string | null;
  onSelect: (v: Version) => void;
  onDownload: () => void;
  canDownload: boolean;
};

export default function VersionStrip({ versions, activeId, onSelect, onDownload, canDownload }: Props) {
  return (
    <div className="versions">
      <div className="versions-head">
        <span>历史版本</span>
        <button className="btn tiny ghost" onClick={onDownload} disabled={!canDownload}>
          <Icon name="download" size={14} /> 导出 PNG
        </button>
      </div>
      <div className="versions-list">
        {versions.length === 0 && <span className="ins-desc">生成后会出现在这里</span>}
        {versions.map((v) => (
          <button
            key={v.id}
            className={`thumb ${v.id === activeId ? "on" : ""}`}
            onClick={() => onSelect(v)}
            title={v.prompt || v.label}
          >
            <img src={v.dataUrl} alt={v.label} />
            <span>{v.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
