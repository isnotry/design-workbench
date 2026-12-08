use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

pub const DEFAULT_BASE_URL: &str = "https://api.openai.com/v1";
pub const DEFAULT_IMAGE_MODEL: &str = "gpt-image-1";
pub const DEFAULT_PROMPT_MODEL: &str = "gpt-4o-mini";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppConfig {
    #[serde(default = "default_base_url")]
    pub base_url: String,
    #[serde(default)]
    pub api_key: String,
    #[serde(default = "default_image_model")]
    pub image_model: String,
    #[serde(default = "default_prompt_model")]
    pub prompt_model: String,
}

fn default_base_url() -> String {
    DEFAULT_BASE_URL.to_string()
}
fn default_image_model() -> String {
    DEFAULT_IMAGE_MODEL.to_string()
}
fn default_prompt_model() -> String {
    DEFAULT_PROMPT_MODEL.to_string()
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            base_url: default_base_url(),
            api_key: String::new(),
            image_model: default_image_model(),
            prompt_model: default_prompt_model(),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct ConfigView {
    pub base_url: String,
    pub image_model: String,
    pub prompt_model: String,
    pub has_key: bool,
    /// 已保存 key 的尾号提示，前端只做展示
    pub key_hint: String,
}

impl From<&AppConfig> for ConfigView {
    fn from(c: &AppConfig) -> Self {
        let hint = if c.api_key.chars().count() >= 4 {
            let tail: String = c.api_key.chars().rev().take(4).collect::<Vec<_>>().into_iter().rev().collect();
            format!("••••{tail}")
        } else if c.api_key.is_empty() {
            String::new()
        } else {
            "••••".to_string()
        };
        Self {
            base_url: c.base_url.clone(),
            image_model: c.image_model.clone(),
            prompt_model: c.prompt_model.clone(),
            has_key: !c.api_key.is_empty(),
            key_hint: hint,
        }
    }
}

pub fn config_path(config_dir: &Path) -> PathBuf {
    config_dir.join("config.json")
}

pub fn load(config_dir: &Path) -> AppConfig {
    let path = config_path(config_dir);
    fs::read_to_string(&path)
        .ok()
        .and_then(|text| serde_json::from_str::<AppConfig>(&text).ok())
        .unwrap_or_default()
}

pub fn save(config_dir: &Path, cfg: &AppConfig) -> Result<(), String> {
    fs::create_dir_all(config_dir).map_err(|e| format!("创建配置目录失败: {e}"))?;
    let text = serde_json::to_string_pretty(cfg).map_err(|e| e.to_string())?;
    fs::write(config_path(config_dir), text).map_err(|e| format!("写入配置失败: {e}"))
}
