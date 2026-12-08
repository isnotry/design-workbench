import { useEffect, useState } from "react";
import * as api from "../lib/api";
import type { ConfigView } from "../lib/types";
import Icon from "./Icon";

type Props = {
  open: boolean;
  config: ConfigView | null;
  onClose: () => void;
  onSaved: (c: ConfigView) => void;
  onToast: (text: string, kind?: "info" | "error" | "success") => void;
};

export default function SettingsDialog({ open, config, onClose, onSaved, onToast }: Props) {
  const [baseUrl, setBaseUrl] = useState("");
  const [imageModel, setImageModel] = useState("");
  const [promptModel, setPromptModel] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setBaseUrl(config?.base_url ?? "https://api.openai.com/v1");
    setImageModel(config?.image_model ?? "gpt-image-1");
    setPromptModel(config?.prompt_model ?? "gpt-4o-mini");
    setApiKey("");
  }, [open, config]);

  if (!open) return null;

  const handleSave = async () => {
    setSaving(true);
    try {
      const next = await api.saveConfig({
        base_url: baseUrl,
        image_model: imageModel,
        prompt_model: promptModel,
        api_key: apiKey.trim() ? apiKey.trim() : null,
      });
      onSaved(next);
      onToast("设置已保存", "success");
      onClose();
    } catch (e) {
      onToast(e instanceof Error ? e.message : String(e), "error");
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    try {
      const next = await api.clearApiKey();
      onSaved(next);
      onToast("已清除 API Key", "success");
    } catch (e) {
      onToast(e instanceof Error ? e.message : String(e), "error");
    }
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div className="dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-head">
          <div className="dialog-title">
            <Icon name="key" size={17} /> 模型设置
          </div>
          <button className="btn icon ghost" onClick={onClose}>
            <Icon name="close" size={16} />
          </button>
        </div>

        <div className="dialog-body">
          <label className="label">
            Base URL
            <input
              className="input"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://api.openai.com/v1"
            />
          </label>

          <label className="label">
            API Key
            <input
              className="input"
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={config?.has_key ? `已保存 ${config.key_hint}，留空则不修改` : "sk-…"}
              autoComplete="off"
            />
          </label>

          <div className="row2">
            <label className="label">
              生图模型
              <input
                className="input"
                value={imageModel}
                onChange={(e) => setImageModel(e.target.value)}
              />
            </label>
            <label className="label">
              提示词模型
              <input
                className="input"
                value={promptModel}
                onChange={(e) => setPromptModel(e.target.value)}
              />
            </label>
          </div>

          <p className="ins-desc">
            Key 只保存在本机 <code>~/Library/Application Support/work.kingsir.design-workbench/config.json</code>，
            由 Rust 侧直接请求接口，不经过前端。
          </p>
        </div>

        <div className="dialog-foot">
          {config?.has_key && (
            <button className="btn ghost" onClick={handleClear} disabled={saving}>
              清除 Key
            </button>
          )}
          <div className="spacer" />
          <button className="btn ghost" onClick={onClose} disabled={saving}>
            取消
          </button>
          <button className="btn primary" onClick={handleSave} disabled={saving}>
            {saving ? "保存中…" : "保存"}
          </button>
        </div>
      </div>
    </div>
  );
}
