"use client";

import { useMemo, useState } from "react";
import {
  Check,
  Clipboard,
  Download,
  FileCode2,
  Image as ImageIcon,
  LoaderCircle,
} from "lucide-react";
import type { ToolComponentProps } from "../loaders";
import {
  DEFAULT_BACKGROUND_COLOR,
  DEFAULT_TEXT_COLOR,
  MAX_IMAGE_SIZE,
  MAX_TEXT_LENGTH,
  MIN_IMAGE_SIZE,
  PNG_MIME_TYPE,
  SVG_MIME_TYPE,
} from "./constants";
import {
  buildPlaceholderSvg,
  DEFAULT_PLACEHOLDER_INPUT,
  getPlaceholderFilename,
  svgToDataUri,
  validatePlaceholderInput,
  type PlaceholderInput,
} from "./utils/placeholder";

/** 可复制的输出格式 */
type OutputFormat = "svg" | "data-uri";

/**
 * 从默认样例中读取“宽 × 高”形式的初始尺寸。
 *
 * @param defaultInput - ToolMeta 提供的默认样例
 * @returns 初始表单值
 */
function createInitialInput(defaultInput?: string): PlaceholderInput {
  const match = /^\s*(\d+)\s*[×xX*]\s*(\d+)\s*$/.exec(defaultInput ?? "");
  if (!match) {
    return { ...DEFAULT_PLACEHOLDER_INPUT };
  }

  const width = Number(match[1]);
  const height = Number(match[2]);
  const validation = validatePlaceholderInput({
    ...DEFAULT_PLACEHOLDER_INPUT,
    width,
    height,
    text: `${width} × ${height}`,
  });

  return validation.options
    ? {
        ...DEFAULT_PLACEHOLDER_INPUT,
        width: validation.options.width,
        height: validation.options.height,
        text: validation.options.text,
      }
    : { ...DEFAULT_PLACEHOLDER_INPUT };
}

/**
 * 通过临时对象 URL 下载文本或二进制内容。
 *
 * @param blob - 待下载内容
 * @param filename - 下载文件名
 */
function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * 占位图片生成器：本地生成 SVG / PNG、data URI，支持复制与下载。
 * PNG 仅在导出时通过 Canvas 光栅化，预览和复制不使用 Canvas。
 *
 * @param props - 工具组件属性
 * @param props.defaultInput - 可选的“宽 × 高”默认样例
 * @returns 占位图片生成器界面
 */
export default function PlaceholderImageGenerator({
  defaultInput,
}: ToolComponentProps) {
  const [input, setInput] = useState<PlaceholderInput>(() =>
    createInitialInput(defaultInput),
  );
  const [outputFormat, setOutputFormat] = useState<OutputFormat>("svg");
  const [copiedFormat, setCopiedFormat] = useState<OutputFormat | null>(null);
  const [isExportingPng, setIsExportingPng] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  const validation = useMemo(() => validatePlaceholderInput(input), [input]);
  const { options, error } = validation;
  const svg = useMemo(
    () => (options ? buildPlaceholderSvg(options) : ""),
    [options],
  );
  const dataUri = useMemo(() => (svg ? svgToDataUri(svg) : ""), [svg]);
  const output = outputFormat === "svg" ? svg : dataUri;

  /**
   * 更新一个表单字段，并清除上一次操作反馈。
   *
   * @param field - 字段名
   * @param value - 新值
   */
  function updateField<K extends keyof PlaceholderInput>(
    field: K,
    value: PlaceholderInput[K],
  ): void {
    setInput((current) => ({ ...current, [field]: value }));
    setStatusMessage("");
    setErrorMessage("");
  }

  /**
   * 复制当前选中的 SVG 或 data URI 文本。
   */
  async function handleCopy(): Promise<void> {
    if (!output) {
      return;
    }

    try {
      await navigator.clipboard.writeText(output);
      setCopiedFormat(outputFormat);
      setErrorMessage("");
      setStatusMessage(
        outputFormat === "svg" ? "SVG 代码已复制" : "Data URI 已复制",
      );
      window.setTimeout(() => setCopiedFormat(null), 2000);
    } catch {
      setStatusMessage("");
      setErrorMessage("复制失败，请手动选中输出文本后复制");
    }
  }

  /**
   * 下载当前配置的 SVG 文件。
   */
  function handleSvgDownload(): void {
    if (!options) {
      return;
    }

    downloadBlob(
      new Blob([svg], { type: SVG_MIME_TYPE }),
      getPlaceholderFilename(options, "svg"),
    );
    setErrorMessage("");
    setStatusMessage("SVG 文件已开始下载");
  }

  /**
   * 将 SVG 绘制到 Canvas 并导出 PNG；Canvas 仅用于此导出操作。
   */
  async function handlePngDownload(): Promise<void> {
    if (!options) {
      return;
    }

    setIsExportingPng(true);
    setStatusMessage("");
    setErrorMessage("");

    try {
      const image = new Image();
      image.decoding = "async";
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error("SVG image load failed"));
        image.src = dataUri;
      });

      const canvas = document.createElement("canvas");
      canvas.width = options.width;
      canvas.height = options.height;
      const context = canvas.getContext("2d");
      if (!context) {
        throw new Error("Canvas 2D context unavailable");
      }
      context.drawImage(image, 0, 0, options.width, options.height);

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((result) => {
          if (result) {
            resolve(result);
          } else {
            reject(new Error("PNG encoding failed"));
          }
        }, PNG_MIME_TYPE);
      });

      downloadBlob(blob, getPlaceholderFilename(options, "png"));
      setStatusMessage("PNG 文件已开始下载");
    } catch {
      setErrorMessage("PNG 导出失败，请尝试导出 SVG 或使用较小尺寸");
    } finally {
      setIsExportingPng(false);
    }
  }

  const colorPickerValue = (value: string, fallback: string): string =>
    /^#[\da-f]{6}$/i.test(value.trim())
      ? value.trim()
      : /^#[\da-f]{3}$/i.test(value.trim())
        ? `#${value
            .trim()
            .slice(1)
            .split("")
            .map((character) => character + character)
            .join("")}`
        : fallback;

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-5 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
        <section
          aria-label="图片设置"
          className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-800/60"
        >
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
              宽度（px）
              <input
                type="number"
                min={MIN_IMAGE_SIZE}
                max={MAX_IMAGE_SIZE}
                step={1}
                value={input.width}
                onChange={(event) => updateField("width", event.target.value)}
                className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-200 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:focus:ring-slate-700"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
              高度（px）
              <input
                type="number"
                min={MIN_IMAGE_SIZE}
                max={MAX_IMAGE_SIZE}
                step={1}
                value={input.height}
                onChange={(event) => updateField("height", event.target.value)}
                className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-200 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:focus:ring-slate-700"
              />
            </label>
          </div>
          <p className="mt-1.5 text-[11px] text-slate-400">
            边长范围 {MIN_IMAGE_SIZE}–{MAX_IMAGE_SIZE} px
          </p>

          <div className="mt-4 grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
              背景色
              <span className="flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-2 dark:border-slate-600 dark:bg-slate-900">
                <input
                  type="color"
                  aria-label="选择背景色"
                  value={colorPickerValue(
                    input.backgroundColor,
                    DEFAULT_BACKGROUND_COLOR,
                  )}
                  onChange={(event) =>
                    updateField("backgroundColor", event.target.value)
                  }
                  className="h-6 w-7 cursor-pointer rounded border-0 bg-transparent p-0"
                />
                <input
                  type="text"
                  aria-label="背景色 HEX 值"
                  value={input.backgroundColor}
                  onChange={(event) =>
                    updateField("backgroundColor", event.target.value)
                  }
                  spellCheck={false}
                  maxLength={7}
                  className="min-w-0 flex-1 bg-transparent font-mono text-xs uppercase text-slate-700 outline-none dark:text-slate-200"
                />
              </span>
            </label>
            <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
              文字颜色
              <span className="flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-2 dark:border-slate-600 dark:bg-slate-900">
                <input
                  type="color"
                  aria-label="选择文字颜色"
                  value={colorPickerValue(input.textColor, DEFAULT_TEXT_COLOR)}
                  onChange={(event) =>
                    updateField("textColor", event.target.value)
                  }
                  className="h-6 w-7 cursor-pointer rounded border-0 bg-transparent p-0"
                />
                <input
                  type="text"
                  aria-label="文字颜色 HEX 值"
                  value={input.textColor}
                  onChange={(event) =>
                    updateField("textColor", event.target.value)
                  }
                  spellCheck={false}
                  maxLength={7}
                  className="min-w-0 flex-1 bg-transparent font-mono text-xs uppercase text-slate-700 outline-none dark:text-slate-200"
                />
              </span>
            </label>
          </div>

          <label className="mt-4 flex flex-col gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
            自定义文字
            <input
              type="text"
              value={input.text}
              onChange={(event) => updateField("text", event.target.value)}
              placeholder="留空则不显示文字"
              spellCheck={false}
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-slate-400 focus:ring-2 focus:ring-slate-200 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:focus:ring-slate-700"
            />
          </label>
          <p className="mt-1.5 text-[11px] text-slate-400">
            留空仅显示背景，最多 {MAX_TEXT_LENGTH} 个字符
          </p>

          {error ? (
            <p
              role="alert"
              className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-600 dark:bg-rose-950/40 dark:text-rose-300"
            >
              {error}
            </p>
          ) : null}
        </section>

        <section
          aria-label="图片预览"
          className="flex min-w-0 flex-col rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-800/60"
        >
          <div className="mb-3 flex items-center justify-between gap-3 text-xs font-medium text-slate-600 dark:text-slate-300">
            <span>实时预览</span>
            {options ? (
              <span className="font-mono text-[11px] text-slate-400">
                {options.width} × {options.height}
              </span>
            ) : null}
          </div>
          <div className="flex min-h-64 flex-1 items-center justify-center overflow-auto rounded-lg bg-slate-100 p-4 dark:bg-slate-950/60">
            {options && dataUri ? (
              <img
                src={dataUri}
                alt={
                  options.text || `${options.width} × ${options.height} 占位图`
                }
                width={options.width}
                height={options.height}
                className="block h-auto max-h-[420px] w-auto max-w-full shadow-sm"
              />
            ) : (
              <p className="text-sm text-slate-400">修正左侧设置后显示预览</p>
            )}
          </div>
        </section>
      </div>

      <section
        aria-label="导出代码"
        className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-800/60"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-1 text-xs dark:border-slate-600 dark:bg-slate-900">
            <button
              type="button"
              aria-pressed={outputFormat === "svg"}
              onClick={() => setOutputFormat("svg")}
              className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                outputFormat === "svg"
                  ? "bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white"
                  : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
              }`}
            >
              SVG 代码
            </button>
            <button
              type="button"
              aria-pressed={outputFormat === "data-uri"}
              onClick={() => setOutputFormat("data-uri")}
              className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                outputFormat === "data-uri"
                  ? "bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white"
                  : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
              }`}
            >
              Data URI
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              disabled={!output}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-700"
            >
              {copiedFormat === outputFormat ? (
                <Check className="h-3.5 w-3.5 text-emerald-500" />
              ) : (
                <Clipboard className="h-3.5 w-3.5" />
              )}
              复制文本
            </button>
            <button
              type="button"
              onClick={handleSvgDownload}
              disabled={!options}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-700"
            >
              <FileCode2 className="h-3.5 w-3.5" />
              下载 SVG
            </button>
            <button
              type="button"
              onClick={handlePngDownload}
              disabled={!options || isExportingPng}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-medium text-white transition-colors hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-300"
            >
              {isExportingPng ? (
                <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              {isExportingPng ? "导出中…" : "下载 PNG"}
            </button>
          </div>
        </div>

        <textarea
          readOnly
          value={output}
          rows={6}
          spellCheck={false}
          aria-label={outputFormat === "svg" ? "SVG 代码" : "SVG Data URI"}
          onFocus={(event) => event.currentTarget.select()}
          className="block w-full resize-y rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] leading-5 text-slate-700 outline-none focus:border-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
        />

        <div className="mt-2 flex min-h-5 items-center justify-between gap-3 text-xs">
          <p role="status" className="text-emerald-600 dark:text-emerald-400">
            {statusMessage}
          </p>
          <span className="inline-flex items-center gap-1 text-slate-400">
            <ImageIcon className="h-3.5 w-3.5" />
            全部在浏览器本地生成
          </span>
        </div>
        {errorMessage ? (
          <p
            role="alert"
            className="mt-1 text-xs text-rose-600 dark:text-rose-400"
          >
            {errorMessage}
          </p>
        ) : null}
      </section>
    </div>
  );
}
