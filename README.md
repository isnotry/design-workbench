# 设计工作台 · Design Workbench

**简体中文** | [English](README.en.md)

![局部重绘](https://img.shields.io/badge/inpaint-region--only-brightgreen)
![Tauri 2](https://img.shields.io/badge/shell-Tauri%202-lightgrey)
![Rust + React](https://img.shields.io/badge/stack-Rust%20%2B%20React-blue)
![数据不出本机](https://img.shields.io/badge/data-local--only-orange)
![License: MIT](https://img.shields.io/badge/license-MIT-blue)

> 在图上圈出要改的地方，写下这块想变成什么，只重绘这一块，其余像素保持原样。

![界面预览](https://cdn.jsdelivr.net/gh/isnotry/design-workbench@main/docs/preview.png)

---

## 它是什么

一个本地跑的 macOS 桌面小工具：载入一张图，用画笔涂抹或套索圈选局部，写清这块想改成什么，一键交给 `gpt-image-1` 的 `images/edits` 只重绘圈出来的区域。

Tauri 2（Rust）做壳、React 18 + Konva 做画布，提示词改写走视觉模型（默认 `gpt-4o-mini`）。

API Key 与生成结果都只存本机，模型请求由 Rust 侧直发，WebView 里没有明文密钥。

## 特性

- **只改圈出来的地方** —— 笔迹与套索导出成 mask，透明处才是可编辑区域，其余像素不动
- **画完一笔就问** —— 松手就在区域旁弹出说明框，`⌘↵` 确认；不写说明，这一笔自动撤销
- **套索闭合填充** —— 按 `L` 圈住物体，松手后整块填充成区域，比一点点涂更省力
- **区域带编号和坐标** —— 每块区域有 `x/y/w/h`，画布上点编号可以回头改说明
- **提示词自动专业化** —— 视觉模型看着带红标和编号的预览图，把中文说明改写成英文 prompt
- **坐标进提示词** —— 最终文本形如 `Region 1 at x=…, y=…, w=…, h=…: …`，方位可复核、可手改
- **历史版本来回比** —— 每轮结果入栈，可切回任意一版继续涂，也可导出 PNG
- **三档重绘规格** —— 载入时等比铺满裁切到 `1024×1024`、`1536×1024`、`1024×1536`
- **Key 不进前端** —— 前端只拿到 `has_key` 和尾号，密钥只在 Rust 侧的配置文件里
- **可换网关** —— Base URL 填到 `/v1` 为止，兼容任意 OpenAI 协议的中转

## 快速开始

### 环境要求

- macOS 11 或更高，目前只出 `.app` / `.dmg`
- Node.js 18+ 与 Rust 工具链（`rustup`），外加 Xcode Command Line Tools

### 本地开发

```bash
npm install
npm run tauri dev      # 自动拉起 Vite（1420），改前端代码热更新
```

### 打包

```bash
npm run tauri build    # 产物在 src-tauri/target/release/bundle/
```

产物是 ad-hoc 签名，本机双击可直接打开；拷到别的机器首次打开会被 Gatekeeper 拦，右键「打开」放行一次即可。

## 使用流程

1. 打开图片：原图会被等比铺满裁切到最接近的重绘规格，界面上会提示实际尺寸
2. 用画笔涂一块，或按 `L` 用套索圈住物体；松手就在该区域旁弹出说明框，写「这块想改成什么」，`⌘↵` 确认
3. 继续涂下一块，会得到编号 2、3…；点画布上的编号可以改说明，`Esc` 取消会撤销这一笔
4. 「优化提示词」：模型看着带编号的标注图，逐区域改写成英文；右侧能看到每块的中英文和坐标
5. 「重新生图」：最终提示词带上区域编号与坐标，和遮罩一起提交
6. 结果进入历史版本；基于新图继续涂抹，再来一轮

## 界面说明

| 位置 | 元素 | 作用 |
|---|---|---|
| 顶栏 | 打开图片、Key 状态、设置齿轮 | 载入图片；看密钥是否配好；改 Base URL 与模型 |
| 画布 | 涂抹层与编号徽标 | 显示要改的区域，点编号回到那条说明 |
| 画布底部 | 画笔、套索、笔宽滑块、撤销、清空 | 切换工具、调笔刷直径（6–200px）、撤销上一笔、清空全部涂抹 |
| 右侧第 1 步 | 涂抹要改的地方 | 显示当前区域数量 |
| 右侧第 2 步 | 区域说明 | 每块区域的中文说明与 `x/y/w/h`，可逐条改或删 |
| 区域说明下方 | 整体要求、风格标签 | 追加全局约束，标签如「写实摄影」「3D 渲染」「极简图形」 |
| 右侧第 3 步 | 最终提示词 | 拼好的英文 prompt，可复制、可展开看全文 |
| 右侧底部 | 重新生图 | 提交原图 + 遮罩 + 提示词，生成期间按钮置灰 |
| 画面底部 | 历史版本、导出 PNG | 切换历史结果、把当前版本另存为 PNG |

## 快捷键

| 按键 | 作用 |
|---|---|
| `B` | 切到画笔 |
| `L` | 切到套索 |
| `[` / `]` | 笔刷直径 ×0.8 / ×1.25，范围 6–200px |
| `⌘Z` | 撤销上一笔（说明框输入时不触发） |
| `⌘↵` | 确认当前区域的说明 |
| `Esc` | 取消当前这一笔，或关闭说明框 |

## 提示词与遮罩

- **mask 语义**：`gpt-image-1` 认「透明 = 要重绘」，与 Stable Diffusion 的「白色 = 重绘」相反。导出时先铺满不透明白底，再用 `destination-out` 把笔迹和套索挖成透明；画布上的半透明红只是预览层。
- **尺寸对齐**：遮罩必须和原图同尺寸、同为 PNG。图片载入时就裁到三档规格之一，此后画布坐标恒等于图像像素坐标，缩放只影响显示。
- **区域提示词**：前端把「原图 + 红色标注 + 编号」压成 768px JPEG，连同各区域坐标与中文说明交给视觉模型，要求按 `{regions:[{index,prompt}], notes}` 返回，并禁止描述区域之外的改动。
- **最终文本**：第一行锁定「只改掩码区域」，随后每块区域一行 `Region N at x=…, y=…, w=…, h=…: 英文说明`。模型没有框参数，坐标是给它方位与尺度线索，也让人能逐字复核到底发了什么。

```text
Edit only the masked regions of this 1536x1024 image; keep every unmasked area unchanged.
Overall direction: 保持原图色调
Region 1 at x=528, y=412, w=508, h=215: frosted glass, warm light glowing through
Region 2 at x=221, y=282, w=48, h=375: white marble with the original vertical grooves
```

## 配置

打开右上角齿轮即可修改，保存在本机，不随仓库分发。

| 字段 | 默认值 | 说明 |
|---|---|---|
| Base URL | `https://api.openai.com/v1` | 填到 `/v1` 为止，兼容 OpenAI 协议网关 |
| API Key | 空 | 保存后只显示尾号；留空保存表示不修改 |
| 生图模型 | `gpt-image-1` | 走 `images/edits`，必须支持遮罩重绘 |
| 提示词模型 | `gpt-4o-mini` | 走 Chat Completions，需支持图片输入 |

## 数据与隐私

- **只存本机**：配置和生成结果都写在 `~/Library/Application Support/work.kingsir.design-workbench/`，没有账号、统计和云端同步。
- **前端不持密钥**：密钥只在 Rust 进程里读写，DevTools、localStorage、崩溃日志里都不会出现明文。
- **唯一外发是模型请求**：原图、遮罩、提示词只发往你填的 Base URL；换网关时就发往那个网关。

| 路径 | 内容 |
|---|---|
| `config.json` | Base URL、两个模型名、明文 API Key |
| `images/<时间戳>.png` | 每轮生成结果的本机副本 |

## 目录结构

```text
design-workbench/
├── src/                        # 前端
│   ├── App.tsx                 # 状态编排：图片、笔迹、版本、生成流程
│   ├── components/
│   │   ├── CanvasStage.tsx     # Konva 舞台、遮罩绘制、指针坐标换算
│   │   ├── PromptPanel.tsx     # 三步式右侧面板
│   │   ├── VersionStrip.tsx    # 历史版本
│   │   └── SettingsDialog.tsx  # 模型与密钥设置
│   └── lib/
│       ├── image.ts            # 尺寸适配、遮罩导出、提示词拼装
│       ├── api.ts              # invoke 封装
│       └── types.ts
├── src-tauri/                  # 桌面壳与后端
│   ├── src/lib.rs              # Builder、目录初始化
│   ├── src/commands.rs         # Tauri commands
│   ├── src/openai.rs           # 提示词改写 + 图像重绘
│   ├── src/config.rs           # 配置读写
│   └── icons/                  # 应用图标
├── app-icon.png                # 图标设计源文件，1024×1024，tauri icon 从这里生成
├── docs/
│   ├── preview.png             # 界面截图
│   └── design.md               # 架构与接口契约
└── README.md
```

## 开发说明

- **跑起来**：`npm run tauri dev`；只调前端样式可用 `npm run dev` 直接开浏览器，但 `invoke` 相关能力不可用。
- **后端测试**：`cd src-tauri && cargo test`，3 个用例覆盖提示词 JSON 解析、multipart 组包、缺 key 拦截。
- **不能动的约定**：显示与导出共用同一份 `Stroke[]`；图像坐标不变量在载入时建立，后续不做二次缩放；密钥只在 Rust 侧，前端任何状态都不存明文。

## 系统要求与已知限制

- 只在 macOS 11+ 上构建和验证，Windows / Linux 未测。
- 单次重绘约 20–60 秒，网络不佳时更久；失败会把接口错误原样抛回来。
- 重绘不保证掩码之外的像素完全不变，边缘可能有轻微变化。
- 大图会先裁切再重绘，不保留原始 4K 分辨率。
- 批量生成、图层、局部放大镜还没做，后续清单记在 `docs/design.md`。

## 许可

[MIT](LICENSE) © 2026 isnotry
