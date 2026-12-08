export type Tool = "brush" | "lasso";

export type Stroke = {
  id: string;
  /** 图像坐标系下的扁平点集 [x1,y1,x2,y2,...] */
  points: number[];
  size: number;
  /** 套索圈选：点集闭合后填充成面，而不是按笔宽描边 */
  lasso?: boolean;
  /** 用户在这个区域写的中文说明 */
  note?: string;
  /** 大模型改写后的英文 prompt */
  refined?: string;
};

export type RegionMeta = {
  id: string;
  index: number;
  x: number;
  y: number;
  width: number;
  height: number;
  note: string;
  refined?: string;
};

export type Version = {
  id: string;
  dataUrl: string;
  label: string;
  prompt?: string;
  width: number;
  height: number;
  createdAt: number;
};

export type ConfigView = {
  base_url: string;
  image_model: string;
  prompt_model: string;
  has_key: boolean;
  key_hint: string;
};

export type RegionPrompt = { index: number; prompt: string };

export type OptimizeReply = { regions: RegionPrompt[]; notes: string };

export type InpaintReply = {
  image_data_url: string;
  revised_prompt?: string;
  saved_path: string;
};

export type ToastState = {
  id: number;
  kind: "info" | "error" | "success";
  text: string;
};
