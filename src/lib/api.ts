import { invoke } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";
import type { ConfigView, InpaintReply, OptimizeReply } from "./types";

export const isTauri = () =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

function ensureTauri() {
  if (!isTauri()) {
    throw new Error("当前在浏览器里预览，Rust 能力不可用，请用 npm run tauri dev 打开桌面应用");
  }
}

export async function getConfig(): Promise<ConfigView> {
  ensureTauri();
  return invoke<ConfigView>("get_config");
}

export async function saveConfig(input: {
  base_url: string;
  image_model: string;
  prompt_model: string;
  api_key: string | null;
}): Promise<ConfigView> {
  ensureTauri();
  return invoke<ConfigView>("save_config", { input });
}

export async function clearApiKey(): Promise<ConfigView> {
  ensureTauri();
  return invoke<ConfigView>("clear_api_key");
}

export async function optimizePrompt(input: {
  preview_data_url: string;
  brief: string;
  style: string;
  width: number;
  height: number;
  regions: {
    index: number;
    x: number;
    y: number;
    width: number;
    height: number;
    note: string;
  }[];
}): Promise<OptimizeReply> {
  ensureTauri();
  return invoke<OptimizeReply>("optimize_prompt", { req: input });
}

export async function inpaint(input: {
  image_data_url: string;
  mask_data_url: string;
  prompt: string;
  size: string;
}): Promise<InpaintReply> {
  ensureTauri();
  return invoke<InpaintReply>("inpaint", { req: input });
}

export async function saveCopy(dataUrl: string): Promise<string | null> {
  ensureTauri();
  const target = await save({
    title: "保存图片",
    defaultPath: "design-workbench.png",
    filters: [{ name: "PNG 图片", extensions: ["png"] }],
  });
  if (!target) return null;
  return invoke<string>("save_image_copy", { dataUrl, targetPath: target });
}
