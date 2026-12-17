import {
  ACCEPTED_IMAGE_TYPES,
  MAX_FILE_BYTES,
  MAX_IMAGE_PIXELS,
} from "../constants";
import { analyzeRgba, type HistogramAnalysis } from "./stats";

/** 已在本地解码并完成统计的图片 */
export interface DecodedHistogramImage {
  /** 仅指向当前本地文件的 blob URL */
  previewUrl: string;
  width: number;
  height: number;
  fileSize: number;
  analysis: HistogramAnalysis;
  /** 原始 RGBA 像素，供本地线性拉伸预览重复使用 */
  pixelData: Uint8ClampedArray;
}

/** 将字节数格式化为便于阅读的文件大小 */
export function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

function loadImageElement(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("decode failed"));
    image.src = url;
  });
}

/**
 * 校验并在本地解码图片，再通过 Canvas 读取完整 RGBA 像素。
 * 成功时 previewUrl 的所有权转移给调用方；失败时在此立即释放。
 */
export async function decodeImageFile(
  file: File,
): Promise<DecodedHistogramImage> {
  if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
    throw new Error("仅支持 PNG、JPEG、WebP、GIF、AVIF 图片");
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error("图片文件不能超过 20 MB");
  }

  const previewUrl = URL.createObjectURL(file);
  let image: HTMLImageElement;
  try {
    image = await loadImageElement(previewUrl);
  } catch {
    URL.revokeObjectURL(previewUrl);
    throw new Error("图片解码失败，文件可能已损坏或格式不受当前浏览器支持");
  }

  const width = image.naturalWidth;
  const height = image.naturalHeight;
  if (width <= 0 || height <= 0) {
    URL.revokeObjectURL(previewUrl);
    throw new Error("无法读取图片尺寸，请尝试其他图片");
  }
  if (width * height > MAX_IMAGE_PIXELS) {
    URL.revokeObjectURL(previewUrl);
    throw new Error(
      `图片为 ${(width * height).toLocaleString("zh-CN")} 像素，超过 1600 万像素上限`,
    );
  }

  try {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("Canvas 2D unavailable");
    context.drawImage(image, 0, 0);
    const imageData = context.getImageData(0, 0, width, height);
    const analysis = analyzeRgba(imageData.data);
    return {
      previewUrl,
      width,
      height,
      fileSize: file.size,
      analysis,
      pixelData: imageData.data,
    };
  } catch {
    URL.revokeObjectURL(previewUrl);
    throw new Error("无法读取图片像素，浏览器可能限制了 Canvas 访问");
  }
}

/** 生成一张包含渐变、纯色块与透明区域的本地 PNG 示例 */
export function createSampleFile(): File {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 400;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("当前浏览器不支持 Canvas 2D");

  const gradient = context.createLinearGradient(0, 0, 640, 0);
  gradient.addColorStop(0, "#000000");
  gradient.addColorStop(0.5, "#777777");
  gradient.addColorStop(1, "#ffffff");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 640, 280);

  context.fillStyle = "#ef4444";
  context.fillRect(40, 40, 150, 110);
  context.fillStyle = "#22c55e";
  context.fillRect(245, 70, 150, 110);
  context.fillStyle = "#3b82f6";
  context.fillRect(450, 40, 150, 110);
  context.clearRect(270, 175, 100, 70);

  const dataUrl = canvas.toDataURL("image/png");
  const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  const binary = atob(base64);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  return new File([bytes], "histogram-sample.png", { type: "image/png" });
}
