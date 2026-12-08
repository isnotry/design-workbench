use crate::config::AppConfig;
use base64::engine::general_purpose::STANDARD as B64;
use base64::Engine;
use reqwest::multipart::{Form, Part};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RegionInput {
    pub index: u32,
    pub x: u32,
    pub y: u32,
    pub width: u32,
    pub height: u32,
    pub note: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct RegionPrompt {
    pub index: u32,
    pub prompt: String,
}

/// 提示词改写：把带编号的标注图 + 每个区域的中文说明交给视觉模型，
/// 逐区域产出可直接用于局部重绘的英文 prompt
pub async fn optimize_prompt(
    client: &reqwest::Client,
    cfg: &AppConfig,
    preview_data_url: &str,
    brief: &str,
    style: &str,
    width: u32,
    height: u32,
    regions: &[RegionInput],
) -> Result<(Vec<RegionPrompt>, String), String> {
    require_key(cfg)?;

    let system = "你是局部重绘（inpainting）提示词工程师。用户在一张图上用半透明红色涂抹了若干区域，图上用数字标注了区域编号，每个区域配有一句中文说明。\n\n\
请为每个区域分别写一条英文提示词，用于 OpenAI gpt-image-1 images/edits，要求：\n\
1. 只描述该区域内部应该出现的内容：主体、材质、颜色、光影、透视，以及与周围画面的衔接；\n\
2. 结合该区域的 bbox 判断它在画面中的方位和尺度，但提示词正文里不要出现坐标、像素、bbox、mask、region、inpainting 之类的词；\n\
3. 不要描述其他区域，也不要描述整张图；\n\
4. 每条不超过 50 个英文单词，以逗号分隔的名词短语和形容词为主，不要解释性长句；\n\
5. 用户说明模糊时按画面上下文补全最合理的细节，不要反问。\n\n\
严格输出 JSON，不要代码块：{\"regions\":[{\"index\":1,\"prompt\":\"...\"}],\"notes\":\"一句中文总体说明\"}";

    let mut lines = vec![format!("画布尺寸 {}x{}。", width, height)];
    for region in regions {
        lines.push(format!(
            "区域 {}：bbox x={}, y={}, w={}, h={}；说明：{}",
            region.index,
            region.x,
            region.y,
            region.width,
            region.height,
            if region.note.trim().is_empty() { "（未填写，请按画面补全）" } else { region.note.trim() }
        ));
    }
    lines.push(format!(
        "整体要求：{}",
        if brief.trim().is_empty() { "（无）" } else { brief.trim() }
    ));
    lines.push(format!(
        "风格参考：{}",
        if style.trim().is_empty() { "（保持与画面一致）" } else { style.trim() }
    ));
    lines.push("请按编号逐个给出英文提示词。".to_string());

    let body = json!({
        "model": cfg.prompt_model,
        "temperature": 0.7,
        "messages": [
            { "role": "system", "content": system },
            { "role": "user", "content": [
                { "type": "text", "text": lines.join("\n") },
                { "type": "image_url", "image_url": { "url": preview_data_url, "detail": "low" } }
            ]}
        ]
    });

    let resp = client
        .post(api_url(&cfg.base_url, "chat/completions"))
        .bearer_auth(&cfg.api_key)
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("连接提示词模型失败: {e}"))?;

    if !resp.status().is_success() {
        return Err(read_error(resp).await);
    }

    let value: Value = resp.json().await.map_err(|e| format!("解析提示词响应失败: {e}"))?;
    let content = value
        .pointer("/choices/0/message/content")
        .and_then(|v| v.as_str())
        .ok_or_else(|| format!("提示词模型没有返回内容: {}", truncate(&value.to_string(), 300)))?;

    let (prompts, notes) = parse_regions(content, regions);
    if prompts.is_empty() {
        return Err("提示词模型没有给出可用的区域提示词，请重试".to_string());
    }
    Ok((prompts, notes))
}

fn parse_regions(content: &str, regions: &[RegionInput]) -> (Vec<RegionPrompt>, String) {
    let cleaned = content
        .trim()
        .trim_start_matches("```json")
        .trim_start_matches("```")
        .trim_end_matches("```")
        .trim();

    let parsed: Option<Value> = serde_json::from_str::<Value>(cleaned).ok().or_else(|| {
        match (cleaned.find('{'), cleaned.rfind('}')) {
            (Some(start), Some(end)) if start < end => {
                serde_json::from_str::<Value>(&cleaned[start..=end]).ok()
            }
            _ => None,
        }
    });

    if let Some(value) = parsed {
        let notes = value
            .get("notes")
            .and_then(|x| x.as_str())
            .unwrap_or_default()
            .to_string();

        let mut prompts = Vec::new();
        if let Some(items) = value.get("regions").and_then(|x| x.as_array()) {
            for (pos, item) in items.iter().enumerate() {
                let index = item
                    .get("index")
                    .and_then(|x| x.as_u64())
                    .map(|x| x as u32)
                    .unwrap_or((pos + 1) as u32);
                let prompt = item
                    .get("prompt")
                    .and_then(|x| x.as_str())
                    .unwrap_or_default()
                    .trim()
                    .to_string();
                if !prompt.is_empty() {
                    prompts.push(RegionPrompt { index, prompt });
                }
            }
        }
        prompts.sort_by_key(|p| p.index);

        if !prompts.is_empty() {
            return (prompts, notes);
        }
    }

    // 兜底：只有一个区域时，把整段文本当成它的提示词
    if regions.len() == 1 {
        return (
            vec![RegionPrompt {
                index: regions[0].index,
                prompt: cleaned.to_string(),
            }],
            String::new(),
        );
    }

    (Vec::new(), String::new())
}

/// 调用 images/edits 做局部重绘，返回 PNG 字节与模型回写的 prompt
pub async fn edit_image(
    client: &reqwest::Client,
    cfg: &AppConfig,
    image_png: Vec<u8>,
    mask_png: Vec<u8>,
    prompt: &str,
    size: &str,
) -> Result<(Vec<u8>, Option<String>), String> {
    require_key(cfg)?;

    let image_part = Part::bytes(image_png)
        .file_name("image.png")
        .mime_str("image/png")
        .map_err(|e| e.to_string())?;
    let mask_part = Part::bytes(mask_png)
        .file_name("mask.png")
        .mime_str("image/png")
        .map_err(|e| e.to_string())?;

    let form = Form::new()
        .text("model", cfg.image_model.clone())
        .text("prompt", prompt.to_string())
        .text("size", size.to_string())
        .text("n", "1")
        .part("image", image_part)
        .part("mask", mask_part);

    let resp = client
        .post(api_url(&cfg.base_url, "images/edits"))
        .bearer_auth(&cfg.api_key)
        .multipart(form)
        .send()
        .await
        .map_err(|e| format!("连接图像模型失败: {e}"))?;

    if !resp.status().is_success() {
        return Err(read_error(resp).await);
    }

    let value: Value = resp.json().await.map_err(|e| format!("解析重绘响应失败: {e}"))?;
    let revised = value
        .pointer("/data/0/revised_prompt")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());

    if let Some(b64) = value.pointer("/data/0/b64_json").and_then(|v| v.as_str()) {
        let bytes = B64.decode(b64).map_err(|e| format!("解码生成图片失败: {e}"))?;
        return Ok((bytes, revised));
    }

    if let Some(url) = value.pointer("/data/0/url").and_then(|v| v.as_str()) {
        let bytes = client
            .get(url)
            .send()
            .await
            .map_err(|e| format!("下载生成图片失败: {e}"))?
            .bytes()
            .await
            .map_err(|e| format!("下载生成图片失败: {e}"))?
            .to_vec();
        return Ok((bytes, revised));
    }

    Err(format!("图像模型没有返回图片: {}", truncate(&value.to_string(), 300)))
}

fn require_key(cfg: &AppConfig) -> Result<(), String> {
    if cfg.api_key.trim().is_empty() {
        return Err("还没有配置 API Key，点右上角「设置」填一个再试".to_string());
    }
    if cfg.base_url.trim().is_empty() {
        return Err("Base URL 为空，请在设置里填写".to_string());
    }
    Ok(())
}

fn api_url(base: &str, path: &str) -> String {
    format!("{}/{}", base.trim_end_matches('/'), path)
}

async fn read_error(resp: reqwest::Response) -> String {
    let status = resp.status();
    let text = resp.text().await.unwrap_or_default();
    if let Ok(v) = serde_json::from_str::<Value>(&text) {
        if let Some(msg) = v.pointer("/error/message").and_then(|x| x.as_str()) {
            return format!("模型接口返回 {status}: {msg}");
        }
        if let Some(msg) = v.get("message").and_then(|x| x.as_str()) {
            return format!("模型接口返回 {status}: {msg}");
        }
    }
    format!("模型接口返回 {status}: {}", truncate(&text, 300))
}

fn truncate(s: &str, max: usize) -> String {
    if s.chars().count() <= max {
        s.to_string()
    } else {
        s.chars().take(max).collect::<String>() + "…"
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    fn test_config(base: String) -> AppConfig {
        AppConfig {
            base_url: format!("{base}/v1"),
            api_key: "sk-test".to_string(),
            image_model: "gpt-image-1".to_string(),
            prompt_model: "gpt-4o-mini".to_string(),
        }
    }

    fn sample_regions() -> Vec<RegionInput> {
        vec![RegionInput {
            index: 1,
            x: 120,
            y: 300,
            width: 260,
            height: 180,
            note: "改成磨砂玻璃".to_string(),
        }]
    }

    fn find_sub(haystack: &[u8], needle: &[u8]) -> Option<usize> {
        haystack.windows(needle.len()).position(|w| w == needle)
    }

    async fn mock_server(body: &'static str) -> (String, tokio::task::JoinHandle<String>) {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let handle = tokio::spawn(async move {
            let (mut socket, _) = listener.accept().await.unwrap();
            let mut buf: Vec<u8> = Vec::new();
            let mut tmp = [0u8; 8192];
            let mut header_end = 0usize;
            let mut content_length = 0usize;

            loop {
                if let Some(pos) = find_sub(&buf, b"\r\n\r\n") {
                    let head = String::from_utf8_lossy(&buf[..pos]).to_lowercase();
                    content_length = head
                        .lines()
                        .find_map(|l| l.trim().strip_prefix("content-length:"))
                        .and_then(|v| v.trim().parse::<usize>().ok())
                        .unwrap_or(0);
                    header_end = pos + 4;
                    break;
                }
                let n = socket.read(&mut tmp).await.unwrap();
                if n == 0 {
                    break;
                }
                buf.extend_from_slice(&tmp[..n]);
            }

            while buf.len() < header_end + content_length {
                let n = socket.read(&mut tmp).await.unwrap();
                if n == 0 {
                    break;
                }
                buf.extend_from_slice(&tmp[..n]);
            }

            let req = String::from_utf8_lossy(&buf).to_string();
            let resp = format!(
                "HTTP/1.1 200 OK\r\ncontent-type: application/json\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{}",
                body.as_bytes().len(),
                body
            );
            socket.write_all(resp.as_bytes()).await.unwrap();
            socket.flush().await.unwrap();
            req
        });
        (format!("http://{addr}"), handle)
    }

    #[tokio::test]
    async fn optimize_prompt_parses_regions() {
        let body = r#"{"choices":[{"message":{"content":"```json\n{\"regions\":[{\"index\":1,\"prompt\":\"frosted glass panel, warm backlight\"}],\"notes\":\"磨砂玻璃\"}\n```"}}]}"#;
        let (base, handle) = mock_server(body).await;
        let cfg = test_config(base);
        let client = reqwest::Client::new();
        let regions = sample_regions();

        let (prompts, notes) = optimize_prompt(
            &client,
            &cfg,
            "data:image/jpeg;base64,AAAA",
            "",
            "",
            1536,
            1024,
            &regions,
        )
        .await
        .unwrap();

        assert_eq!(prompts.len(), 1);
        assert_eq!(prompts[0].index, 1);
        assert_eq!(prompts[0].prompt, "frosted glass panel, warm backlight");
        assert_eq!(notes, "磨砂玻璃");

        let req = handle.await.unwrap();
        assert!(req.starts_with("POST /v1/chat/completions"), "{}", &req[..40.min(req.len())]);
        assert!(req.contains("image_url"));
        assert!(req.contains("x=120"));
        assert!(req.contains("gpt-4o-mini"));
    }

    #[tokio::test]
    async fn edit_image_sends_multipart_and_decodes_b64() {
        let body = r#"{"data":[{"b64_json":"aGVsbG8=","revised_prompt":"a red cup"}]}"#;
        let (base, handle) = mock_server(body).await;
        let cfg = test_config(base);
        let client = reqwest::Client::new();

        let (bytes, revised) = edit_image(
            &client,
            &cfg,
            vec![1, 2, 3],
            vec![4, 5, 6],
            "a red cup",
            "1024x1024",
        )
        .await
        .unwrap();

        assert_eq!(bytes, b"hello");
        assert_eq!(revised.as_deref(), Some("a red cup"));

        let req = handle.await.unwrap();
        assert!(req.contains("POST /v1/images/edits"));
        assert!(req.contains("multipart/form-data"));
        assert!(req.contains("name=\"mask\""));
        assert!(req.contains("name=\"image\""));
        assert!(req.contains("name=\"size\""));
    }

    #[tokio::test]
    async fn missing_key_is_rejected_before_network() {
        let cfg = AppConfig {
            api_key: String::new(),
            ..AppConfig::default()
        };
        let client = reqwest::Client::new();
        let err = optimize_prompt(
            &client,
            &cfg,
            "data:,",
            "",
            "",
            1024,
            1024,
            &sample_regions(),
        )
        .await
        .unwrap_err();
        assert!(err.contains("API Key"));
    }
}
