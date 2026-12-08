# Design Workbench · 设计工作台

[简体中文](README.md) | **English**

![Region-only inpaint](https://img.shields.io/badge/inpaint-region--only-brightgreen)
![Tauri 2](https://img.shields.io/badge/shell-Tauri%202-lightgrey)
![Rust + React](https://img.shields.io/badge/stack-Rust%20%2B%20React-blue)
![Data stays local](https://img.shields.io/badge/data-local--only-orange)
![License: MIT](https://img.shields.io/badge/license-MIT-blue)

> Mark the part you want to change, say what it should become, and only that part gets repainted.

![UI preview](https://cdn.jsdelivr.net/gh/isnotry/design-workbench@main/docs/preview.png)

---

## What it is

A small local-first macOS desktop tool: load an image, paint or lasso a region, describe what that region should become, and let `gpt-image-1` `images/edits` repaint only the marked area.

Tauri 2 (Rust) for the shell, React 18 + Konva for the canvas, and a vision model (default `gpt-4o-mini`) to rewrite your notes into a proper prompt.

The API key and every generated image stay on this machine; model calls are made from Rust, so the WebView never holds a plaintext key.

## Features

- **Only the marked area** —— strokes and lasso shapes become the mask; transparent means editable, everything else is left alone
- **Ask right after you draw** —— a note box pops up next to the region, `⌘↵` confirms; leave it empty and the stroke is undone
- **Lasso closes into a region** —— press `L`, circle an object, release, and the shape is filled as a region
- **Indexed regions with coordinates** —— every region carries `x/y/w/h`, and clicking its badge on the canvas reopens the note
- **Prompts rewritten by a vision model** —— it sees the annotated preview with red marks and indices, then writes English per region
- **Coordinates inside the prompt** —— final text reads `Region 1 at x=…, y=…, w=…, h=…: …`, so placement is reviewable and editable
- **Version history to compare** —— each result is pushed onto a stack; jump back to any version and keep painting, or export PNG
- **Three repaint sizes** —— images are cover-cropped on load to `1024×1024`, `1536×1024` or `1024×1536`
- **Key never reaches the frontend** —— the UI only sees `has_key` and the last four digits; the key lives in a Rust-side config file
- **Any compatible gateway** —— set Base URL down to `/v1` and point it at whatever OpenAI-compatible endpoint you use

## Quick start

### Requirements

- macOS 11 or newer; only `.app` / `.dmg` bundles are produced today
- Node.js 18+ and a Rust toolchain (`rustup`), plus Xcode Command Line Tools

### Run it locally

```bash
npm install
npm run tauri dev      # starts Vite on 1420 with hot reload
```

### Build

```bash
npm run tauri build    # output under src-tauri/target/release/bundle/
```

The bundle is ad-hoc signed: double-click works on this machine. Copying it elsewhere triggers Gatekeeper once — right-click and choose Open.

## Workflow

1. Open an image: it is cover-cropped to the nearest repaint size, and the actual size is shown on screen
2. Paint a patch, or press `L` and circle an object; releasing opens a note box next to the region — describe the change and press `⌘↵`
3. Keep painting; regions are numbered 2, 3, … Click a badge to edit its note, press `Esc` to cancel the stroke
4. Optimize prompt: the vision model rewrites each region into English, and the panel shows both versions plus coordinates
5. Regenerate: the assembled prompt (with indices and coordinates) is submitted together with the mask
6. The result becomes a new version; paint on top of it and iterate

## UI reference

| Area | Element | What it does |
|---|---|---|
| Top bar | Open image, key status, settings gear | Load a file; see whether a key is configured; edit Base URL and models |
| Canvas | Paint layer and index badges | Shows the regions; click a badge to edit that note |
| Canvas bottom | Brush, lasso, width slider, undo, clear | Switch tools, set brush diameter (6–200px), undo the last stroke, clear all paint |
| Right, step 1 | Area to repaint | Shows how many regions exist |
| Right, step 2 | Region notes | Each region's note and `x/y/w/h`, editable and removable one by one |
| Below notes | Overall direction, style chips | Global constraints such as keeping the original tone; chips like photographic, 3D render, minimal vector |
| Right, step 3 | Final prompt | Assembled English prompt, copyable and expandable |
| Right, bottom | Regenerate | Sends image + mask + prompt; the button stays disabled while running |
| Bottom strip | Versions, export PNG | Switch between results, save the current version as PNG |

## Keyboard shortcuts

| Key | Action |
|---|---|
| `B` | Brush tool |
| `L` | Lasso tool |
| `[` / `]` | Brush diameter ×0.8 / ×1.25, clamped to 6–200px |
| `⌘Z` | Undo the last stroke (ignored while typing a note) |
| `⌘↵` | Confirm the current region's note |
| `Esc` | Cancel the current stroke or close the note box |

## Prompts and masks

- **Mask semantics**: `gpt-image-1` treats transparency as the editable area, the opposite of Stable Diffusion's "white means repaint". Export fills an opaque white background first, then punches strokes and lasso polygons out with `destination-out`; the translucent red on canvas is preview only.
- **Size alignment**: image and mask must match exactly and both be PNG. The image is cropped to one of the three sizes on load, so canvas coordinates always equal image pixels and zoom only affects display.
- **Region prompts**: the frontend flattens "image + red annotations + indices" into a 768px JPEG and sends it with each region's box and note; the model must answer with `{regions:[{index,prompt}], notes}` and must not describe changes outside the masked areas.
- **Final text**: the first line locks "only the masked regions", then one line per region, `Region N at x=…, y=…, w=…, h=…: description`. The image model takes no box parameters — coordinates give it placement and scale, and let you verify exactly what was sent.

```text
Edit only the masked regions of this 1536x1024 image; keep every unmasked area unchanged.
Overall direction: keep the original color tone
Region 1 at x=528, y=412, w=508, h=215: frosted glass, warm light glowing through
Region 2 at x=221, y=282, w=48, h=375: white marble with the original vertical grooves
```

## Configuration

Open the gear in the top right; everything is stored locally and never shipped with the repo.

| Field | Default | Notes |
|---|---|---|
| Base URL | `https://api.openai.com/v1` | Enter it up to `/v1`; any OpenAI-compatible gateway works |
| API Key | empty | Only the last four digits are shown after saving; saving empty keeps the old key |
| Image model | `gpt-image-1` | Called through `images/edits`; must support mask inpainting |
| Prompt model | `gpt-4o-mini` | Called through Chat Completions; must accept image input |

## Data and privacy

- **Local only**: config and generated images live under `~/Library/Application Support/work.kingsir.design-workbench/`. No account, no analytics, no cloud sync.
- **The frontend never holds the key**: the key is read and written only inside the Rust process, so it never shows up in DevTools, localStorage or crash logs.
- **The only outbound traffic** is the model request: image, mask and prompt go to the Base URL you configured, and nowhere else.

| Path | Content |
|---|---|
| `config.json` | Base URL, both model names, plaintext API key |
| `images/<timestamp>.png` | Local copy of every generated result |

## Project layout

```text
design-workbench/
├── src/                        # frontend
│   ├── App.tsx                 # state: image, strokes, versions, generation flow
│   ├── components/
│   │   ├── CanvasStage.tsx     # Konva stage, mask drawing, pointer-to-pixel mapping
│   │   ├── PromptPanel.tsx     # three-step side panel
│   │   ├── VersionStrip.tsx    # version history
│   │   └── SettingsDialog.tsx  # models and key
│   └── lib/
│       ├── image.ts            # sizing, mask export, prompt assembly
│       ├── api.ts              # invoke wrappers
│       └── types.ts
├── src-tauri/                  # desktop shell and backend
│   ├── src/lib.rs              # builder and directory setup
│   ├── src/commands.rs         # Tauri commands
│   ├── src/openai.rs           # prompt rewriting + image edits
│   ├── src/config.rs           # config read/write
│   └── icons/                  # app icons
├── app-icon.png                # icon source, 1024×1024, input to tauri icon
├── docs/
│   ├── preview.png             # UI screenshot
│   └── design.md               # architecture and command contracts
└── README.md
```

## Development notes

- **Run it**: `npm run tauri dev`. For pure CSS work you can use `npm run dev` in a browser, but `invoke` calls will not exist there.
- **Backend tests**: `cd src-tauri && cargo test` — three cases covering prompt JSON parsing, multipart assembly and the missing-key guard.
- **Conventions not to break**: display and export share the same `Stroke[]`; the image-coordinate invariant is established at load and never re-scaled; the key stays in Rust and never enters frontend state.

## Requirements and known limits

- Built and verified on macOS 11+ only; Windows and Linux are untested.
- One repaint takes roughly 20–60 seconds, longer on a slow network; failures surface the raw API error.
- Pixels outside the mask are not guaranteed to be identical — edges may shift slightly.
- Large images are cropped before repainting, so 4K detail is not preserved.
- Batches, layers and a magnifier are not implemented; the follow-up list lives in `docs/design.md`.

## License

[MIT](LICENSE) © 2026 isnotry
