use crate::config::{self, AppConfig, ConfigView};
use crate::openai::{self, RegionInput, RegionPrompt};
use base64::engine::general_purpose::STANDARD as B64;
use base64::Engine;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::State;

pub struct AppState {
    pub config: Mutex<AppConfig>,
    pub config_dir: PathBuf,
    pub images_dir: PathBuf,
    pub client: reqwest::Client,
}

impl AppState {
    pub fn new(config_dir: PathBuf, images_dir: PathBuf) -> Self {
        let cfg = config::load(&config_dir);
        let client = reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(300))
            .build()
            .expect("构建 HTTP 客户端失败");
        Self {
            config: Mutex::new(cfg),
            config_dir,
            images_dir,
            client,
        }
    }

    fn snapshot(&self) -> Result<AppConfig, String> {
        self.config
            .lock()
            .map(|c| c.clone())
            .map_err(|_| "配置状态被占用，请重试".to_string())
    }
}

#[derive(Debug, Deserialize)]
pub struct ConfigInput {
    pub base_url: String,
    pub image_model: String,
    pub prompt_model: String,
    /// 传 null 或空串表示保留原来的 key
    pub api_key: Option<String>,
}

#[tauri::command]
pub fn get_config(state: State<'_, AppState>) -> Result<ConfigView, String> {
    Ok(ConfigView::from(&state.snapshot()?))
}

#[tauri::command]
pub fn save_config(state: State<'_, AppState>, input: ConfigInput) -> Result<ConfigView, String> {
    let mut guard = state
        .config
        .lock()
        .map_err(|_| "配置状态被占用，请重试".to_string())?;

    guard.base_url = if input.base_url.trim().is_empty() {
        config::DEFAULT_BASE_URL.to_string()
    } else {
        input.base_url.trim().to_string()
    };
    guard.image_model = if input.image_model.trim().is_empty() {
        config::DEFAULT_IMAGE_MODEL.to_string()
    } else {
        input.image_model.trim().to_string()
    };
    guard.prompt_model = if input.prompt_model.trim().is_empty() {
        config::DEFAULT_PROMPT_MODEL.to_string()
    } else {
        input.prompt_model.trim().to_string()
    };
    if let Some(key) = input.api_key {
        if !key.trim().is_empty() {
            guard.api_key = key.trim().to_string();
        }
    }

    config::save(&state.config_dir, &guard)?;
    Ok(ConfigView::from(&*guard))
}

#[tauri::command]
pub fn clear_api_key(state: State<'_, AppState>) -> Result<ConfigView, String> {
    let mut guard = state
        .config
        .lock()
        .map_err(|_| "配置状态被占用，请重试".to_string())?;
    guard.api_key.clear();
    config::save(&state.config_dir, &guard)?;
    Ok(ConfigView::from(&*guard))
}

#[derive(Debug, Deserialize)]
pub struct OptimizeRequest {
    pub preview_data_url: String,
    pub brief: String,
    #[serde(default)]
    pub style: String,
    pub width: u32,
    pub height: u32,
    #[serde(default)]
    pub regions: Vec<RegionInput>,
}

#[derive(Debug, Serialize)]
pub struct OptimizeReply {
    pub regions: Vec<RegionPrompt>,
    pub notes: String,
}

#[tauri::command]
pub async fn optimize_prompt(
    state: State<'_, AppState>,
    req: OptimizeRequest,
) -> Result<OptimizeReply, String> {
    if req.regions.is_empty() {
        return Err("先涂抹至少一个区域".to_string());
    }
    let cfg = state.snapshot()?;
    let (regions, notes) = openai::optimize_prompt(
        &state.client,
        &cfg,
        &req.preview_data_url,
        &req.brief,
        &req.style,
        req.width,
        req.height,
        &req.regions,
    )
    .await?;
    Ok(OptimizeReply { regions, notes })
}

#[derive(Debug, Deserialize)]
pub struct InpaintRequest {
    pub image_data_url: String,
    pub mask_data_url: String,
    pub prompt: String,
    pub size: String,
}

#[derive(Debug, Serialize)]
pub struct InpaintReply {
    pub image_data_url: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub revised_prompt: Option<String>,
    pub saved_path: String,
}

#[tauri::command]
pub async fn inpaint(
    state: State<'_, AppState>,
    req: InpaintRequest,
) -> Result<InpaintReply, String> {
    let cfg = state.snapshot()?;

    if req.prompt.trim().is_empty() {
        return Err("提示词为空，先写一句想改成什么".to_string());
    }
    let allowed = ["1024x1024", "1536x1024", "1024x1536"];
    if !allowed.contains(&req.size.as_str()) {
        return Err(format!("不支持的尺寸 {}，仅支持 {}", req.size, allowed.join(" / ")));
    }

    let image_png = decode_data_url(&req.image_data_url)?;
    let mask_png = decode_data_url(&req.mask_data_url)?;

    let (bytes, revised) = openai::edit_image(
        &state.client,
        &cfg,
        image_png,
        mask_png,
        req.prompt.trim(),
        &req.size,
    )
    .await?;

    let path = save_output(&state.images_dir, &bytes)?;
    Ok(InpaintReply {
        image_data_url: format!("data:image/png;base64,{}", B64.encode(&bytes)),
        revised_prompt: revised,
        saved_path: path.to_string_lossy().to_string(),
    })
}

#[tauri::command]
pub fn save_image_copy(data_url: String, target_path: String) -> Result<String, String> {
    let bytes = decode_data_url(&data_url)?;
    let mut path = PathBuf::from(target_path);
    if path.extension().is_none() {
        path.set_extension("png");
    }
    if let Some(parent) = path.parent() {
        if !parent.as_os_str().is_empty() {
            fs::create_dir_all(parent).map_err(|e| format!("创建目录失败: {e}"))?;
        }
    }
    fs::write(&path, bytes).map_err(|e| format!("保存图片失败: {e}"))?;
    Ok(path.to_string_lossy().to_string())
}

fn decode_data_url(s: &str) -> Result<Vec<u8>, String> {
    let (_, b64) = s
        .split_once(',')
        .ok_or_else(|| "图片数据格式不对".to_string())?;
    B64.decode(b64.trim())
        .map_err(|e| format!("解码图片失败: {e}"))
}

fn save_output(dir: &PathBuf, bytes: &[u8]) -> Result<PathBuf, String> {
    fs::create_dir_all(dir).map_err(|e| format!("创建输出目录失败: {e}"))?;
    let ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let path = dir.join(format!("{ms}.png"));
    fs::write(&path, bytes).map_err(|e| format!("写入图片失败: {e}"))?;
    Ok(path)
}
