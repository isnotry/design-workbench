# 设计工作台 · 设计说明

## 1. 目标与边界

做一件事：**在一张图上圈定局部，交给模型只改这一块，并且让提示词自动变专业。**

边界：

- 单机、单人、本地文件，不做账号与云端存储
- 一次只处理一张图，不做画布合成 / 多图层
- 重绘规格锁定 `gpt-image-1` 支持的三档：`1024×1024`、`1536×1024`、`1024×1536`
- 密钥本机保存，Rust 直连模型接口

## 2. 架构

```
┌──────────────────────────── Tauri 窗口（WebView） ────────────────────────────┐
│  React 18 + Konva                                                              │
│  ├─ CanvasStage   原图 Layer + 遮罩 Layer（红笔迹）                           │
│  ├─ PromptPanel   涂抹说明 → 优化 → 可编辑 prompt → 重绘                        │
│  └─ VersionStrip  历史版本缩略图                                                │
└───────────────▲───────────────────────────────────────────┬───────────────────┘
                │ invoke（JSON + base64 PNG）                 │
┌───────────────┴───────────────────────────────────────────▼───────────────────┐
│  Rust                                                                          │
│  ├─ commands   get_config / save_config / optimize_prompt / inpaint / save_copy │
│  ├─ openai     chat/completions（视觉） + images/edits（multipart）             │
│  └─ config     config.json 读写，key 只落在本机                                 │
└───────────────────────────────────┬────────────────────────────────────────────┘
                                    │ HTTPS
                             OpenAI 兼容接口
```

前端不持有密钥，也从不直接发外网请求：所有模型调用都在 Rust 侧完成，避开 WebView 的 CORS 和密钥暴露。

## 3. 一次重绘的数据流

1. 载入图片 → `pickSize` 选档 → `coverCanvas` 等比铺满裁切 → 得到基准画布 `base`（同时作为原图版本的 dataURL）
2. 指针事件在 Stage 上触发，坐标除以 `scale` 换算到图像像素坐标，写入 `Stroke.points`
3. 松手提交这一笔：画笔按笔宽描边，套索把点集闭合后填充成面（`Stroke.lasso = true`）；随后立刻弹出说明框（`editing`），输入中文说明；确认后写入 `Stroke.note`，取消/留空则删除这笔
4. 每个笔迹按创建顺序编号，`strokeBounds()` 实时算外接框，得到 `RegionMeta { index, x, y, w, h, note, refined }`
5. 显示层：`drawMaskCanvas(mode="display")` 画出半透明红 + 画布上的编号徽标
6. 「优化提示词」：`buildPreviewDataUrl` 叠加编号 → `optimize_prompt`（带每个区域的坐标与说明）→ 返回 `{regions:[{index,prompt}], notes}` → 按 index 回填 `Stroke.refined`
7. 「重新生图」：
   - `assemblePrompt()` 拼出 `Region N at x=…, y=…, w=…, h=…: 英文/中文说明`
   - `drawMaskCanvas(mode="export")`：白底不透明，画笔笔迹按线宽、套索按闭合多边形用 `destination-out` 挖成透明
   - `inpaint` 发 multipart：`model / image / mask / prompt / size / n`
   - 返回 `b64_json` → Rust 落盘到 `images/<timestamp>.png` → 以 dataURL 回前端
8. 前端把结果作为新版本入栈、设为当前基准、清空笔迹，进入下一轮

## 4. 前端状态模型

| 状态 | 类型 | 说明 |
| --- | --- | --- |
| `versions` | `Version[]` | 原图 + 每轮结果，含 dataURL、尺寸、prompt |
| `activeId` | `string` | 当前基准版本 |
| `base` | `{canvas,width,height}` | 当前用于重绘的画布，尺寸恒为三档之一 |
| `strokes` | `Stroke[]` | 已提交笔迹，图像坐标系；`lasso` 表示闭合填充，画笔/套索都带 `note` / `refined` |
| `draft` | `Stroke \| null` | 正在画的这一笔，实时预览 |
| `editing` | `{id, value, isNew} \| null` | 说明弹框，锚定到对应区域的 bbox |
| `tool` / `brushSize` | `'brush'\|'lasso'` / `number` | 工具状态，笔刷直径按图像像素计 |

笔迹只存点集和粗细，不存位图：撤销是数组截断，导出时按同一份数据重放，显示与 mask 永远一致。

## 5. 后端命令契约

```rust
get_config() -> { base_url, image_model, prompt_model, has_key, key_hint }
save_config(input: { base_url, image_model, prompt_model, api_key?: string|null }) -> ConfigView
clear_api_key() -> ConfigView

optimize_prompt(req: {
  preview_data_url: string,   // jpeg dataURL，带红色标注 + 区域编号
  brief: string,              // 整体要求，可空
  style: string,              // 风格词，可空
  width: number, height: number,
  regions: [{ index, x, y, width, height, note }]
}) -> { regions: [{ index, prompt }], notes: string }

inpaint(req: {
  image_data_url: string,     // PNG，尺寸必须等于 size
  mask_data_url: string,      // PNG，透明处=重绘
  prompt: string,
  size: "1024x1024" | "1536x1024" | "1024x1536"
}) -> { image_data_url, revised_prompt?, saved_path }

save_image_copy(data_url: string, target_path: string) -> string
```

错误统一 `Result<T, String>`，前端直接 toast 原文。

## 6. 关键决策

**为什么 mask 用「白底挖透明」**
`gpt-image-1` 文档规定 mask 的透明区域才是编辑区域，和 Stable Diffusion 的「白色=重绘」相反。如果直接把红色笔迹当 mask 发过去，会变成「重绘除笔迹外的所有地方」。导出函数因此单独走 `export` 分支，并且和显示分支共用同一份 `Stroke[]`。

**为什么载入时就裁切**
接口要求 image 与 mask 完全同尺寸，且只接受三档比例。与其在提交时临时缩放（还要同步缩放笔迹），不如把「图像坐标 = 最终像素坐标」这个不变量在入口处建立起来，后续所有逻辑都不需要换算，只有显示层有一个 `scale`。

**为什么让视觉模型看标注图**
只给一句「改成金属质感」，模型不知道涂的是杯子还是天空，容易写出泛化 prompt。把带红标和编号的预览图一起发过去，模型能判断被涂对象的材质、透视和光源，`notes` 还能反向告诉用户它理解成了什么，便于纠偏。

**为什么坐标一定要进 prompt**
图像模型没有 box 参数，只能吃文本；但同一句「改成玻璃」放在画面中央和放在角落，语义完全不同。把 `x/y/w/h` 和区域编号写进 prompt，一是给模型方位与尺度线索，二是让多区域修改可区分、可复现，三是用户能在「最终提示词」里逐字核对到底发了什么。

**为什么 key 不落前端**
前端只拿 `has_key` 与尾号；`save_config` 传空 key 表示保留。这样 DevTools、localStorage、崩溃日志里都不会出现明文密钥。

**超时与并发**
HTTP 客户端超时 300s；生成期间按钮置 disabled 并盖一层画布 loading，避免重复提交产生并发计费。

## 7. 后续可以做的

- 笔刷硬度 / 不透明度、套索加减选、放大镜
- 多轮对话式修改（把历史和 prompt 串起来）
- 结果对比模式（按住空格看原图）
- 批量队列与成本预估（`gpt-image-1` 按图计费）
- 本地 ComfyUI 适配器：同一套 mask 数据换一个后端
- 工程化：`pnpm` workspace、Vitest 覆盖 mask 导出、GitHub Actions 打包
