"use client";

import { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Image as ImageIcon,
  Loader2,
  Upload,
} from "lucide-react";
import { HistogramChart } from "./components/histogram-chart";
import {
  ACCEPTED_IMAGE_TYPES,
  BLACK_THRESHOLD,
  BRIGHT_LUMINANCE_THRESHOLD,
  DARK_LUMINANCE_THRESHOLD,
  MAX_FILE_BYTES,
  MAX_IMAGE_PIXELS,
  WHITE_THRESHOLD,
} from "./constants";
import {
  createSampleFile,
  decodeImageFile,
  formatFileSize,
  type DecodedHistogramImage,
} from "./utils/image";
import type { ChannelKey, ChannelStatistics } from "./utils/stats";

const CHANNEL_ROWS: Array<{ key: ChannelKey; label: string; color: string }> = [
  { key: "red", label: "红色 R", color: "#ef4444" },
  { key: "green", label: "绿色 G", color: "#22c55e" },
  { key: "blue", label: "蓝色 B", color: "#3b82f6" },
  { key: "luminance", label: "亮度 Y", color: "#64748b" },
];

function formatNumber(value: number | null, digits = 2): string {
  return value === null ? "—" : value.toFixed(digits);
}

function formatPercent(numerator: number, denominator: number): string {
  if (denominator === 0) return "—";
  return `${((numerator / denominator) * 100).toFixed(2)}%`;
}

function CountPercent({ count, total }: { count: number; total: number }) {
  return (
    <span className="flex flex-col whitespace-nowrap">
      <span className="font-mono text-xs text-slate-700 dark:text-slate-200">
        {count.toLocaleString("zh-CN")}
      </span>
      <span className="text-[10px] text-slate-400 dark:text-slate-500">
        {formatPercent(count, total)}
      </span>
    </span>
  );
}

function SummaryCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
      <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
        {label}
      </div>
      <div className="mt-1.5 font-mono text-xl font-bold tracking-tight text-slate-900 dark:text-white">
        {value}
      </div>
      <div className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
        {hint}
      </div>
    </div>
  );
}

/** 图像直方图分析器：所有像素均在浏览器本地解码与统计，不上传图片。 */
function ImageHistogramAnalyzer() {
  const [image, setImage] = useState<DecodedHistogramImage | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewUrlRef = useRef<string | null>(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    return () => {
      requestIdRef.current += 1;
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    };
  }, []);

  function clearImage() {
    requestIdRef.current += 1;
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = null;
    setImage(null);
    setIsLoading(false);
    setErrorMessage(null);
  }

  async function handleFile(file: File) {
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;

    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = null;
    setImage(null);
    setErrorMessage(null);
    setIsLoading(true);

    try {
      const decoded = await decodeImageFile(file);
      if (requestId !== requestIdRef.current) {
        URL.revokeObjectURL(decoded.previewUrl);
        return;
      }
      previewUrlRef.current = decoded.previewUrl;
      setImage(decoded);
      setIsLoading(false);
    } catch (error) {
      if (requestId !== requestIdRef.current) return;
      setIsLoading(false);
      setErrorMessage(
        error instanceof Error ? error.message : "图片处理失败，请重试",
      );
    }
  }

  async function handleSample() {
    try {
      await handleFile(createSampleFile());
    } catch {
      setErrorMessage("示例图片生成失败，请改用本地图片");
    }
  }

  const analysis = image?.analysis ?? null;
  const analyzedPixels = analysis?.analyzedPixels ?? 0;

  return (
    <div
      className="flex flex-col gap-5"
      onDragOver={(event) => {
        event.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setIsDragging(false);
        const file = event.dataTransfer.files?.[0];
        if (file) void handleFile(file);
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPTED_IMAGE_TYPES.join(",")}
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void handleFile(file);
          event.target.value = "";
        }}
      />

      {!image ? (
        <section
          className={`flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
            isDragging
              ? "border-slate-900 bg-slate-100 dark:border-slate-300 dark:bg-slate-800"
              : "border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900"
          }`}
        >
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-slate-400 shadow-xs dark:bg-slate-800 dark:text-slate-500">
            {isLoading ? (
              <Loader2 className="h-7 w-7 animate-spin" />
            ) : (
              <ImageIcon className="h-7 w-7" />
            )}
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {isLoading
                ? "正在本地解码并统计像素…"
                : "拖入图片，或选择本地图片"}
            </h2>
            <p className="mt-1.5 text-xs leading-5 text-slate-500 dark:text-slate-400">
              PNG / JPEG / WebP / GIF / AVIF · 文件 ≤{" "}
              {formatFileSize(MAX_FILE_BYTES)} · 解码后 ≤{" "}
              {MAX_IMAGE_PIXELS.toLocaleString("zh-CN")} 像素
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isLoading}
              className="flex items-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white shadow-xs transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
            >
              <Upload className="h-4 w-4" />
              选择图片
            </button>
            <button
              type="button"
              onClick={() => void handleSample()}
              disabled={isLoading}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
            >
              生成并分析示例
            </button>
          </div>
          <span className="inline-flex items-center gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="h-3.5 w-3.5" />
            仅在浏览器本地处理，不上传图片
          </span>
        </section>
      ) : (
        <section
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 transition-colors ${
            isDragging
              ? "border-slate-900 bg-slate-100 dark:border-slate-300 dark:bg-slate-800"
              : "border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
          }`}
        >
          <div className="min-w-0">
            <div className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
              原图预览 · {image.width} × {image.height} px
            </div>
            <div className="mt-0.5 font-mono text-[11px] text-slate-400 dark:text-slate-500">
              {formatFileSize(image.fileSize)} ·{" "}
              {analysis?.totalPixels.toLocaleString("zh-CN")} 像素
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
            >
              <Upload className="h-3.5 w-3.5" />
              更换图片
            </button>
            <button
              type="button"
              onClick={() => void handleSample()}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              示例
            </button>
            <button
              type="button"
              onClick={clearImage}
              className="rounded-lg px-2.5 py-1.5 text-xs text-slate-400 hover:bg-slate-50 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              清空
            </button>
          </div>
        </section>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs leading-5 text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
        >
          {errorMessage}
        </div>
      )}

      {image && analysis && (
        <>
          {analyzedPixels === 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
              图片完全透明（alpha=0），没有可统计的 RGB 或亮度像素。
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <SummaryCard
              label="有效像素"
              value={analyzedPixels.toLocaleString("zh-CN")}
              hint={`不透明 ${analysis.opaquePixels.toLocaleString("zh-CN")} · 半透明 ${analysis.translucentPixels.toLocaleString("zh-CN")}`}
            />
            <SummaryCard
              label="平均亮度 Y"
              value={formatNumber(analysis.channels.luminance.mean)}
              hint="0–255，仅统计 alpha > 0"
            />
            <SummaryCard
              label={`欠曝 Y < ${DARK_LUMINANCE_THRESHOLD}`}
              value={formatPercent(analysis.darkPixels, analyzedPixels)}
              hint={`${analysis.darkPixels.toLocaleString("zh-CN")} 个有效像素`}
            />
            <SummaryCard
              label={`过曝 Y > ${BRIGHT_LUMINANCE_THRESHOLD}`}
              value={formatPercent(analysis.brightPixels, analyzedPixels)}
              hint={`${analysis.brightPixels.toLocaleString("zh-CN")} 个有效像素`}
            />
          </div>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-5">
            <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900 xl:col-span-2">
              <div className="border-b border-slate-100 px-4 py-3 text-xs font-semibold text-slate-700 dark:border-slate-800 dark:text-slate-200">
                图片预览
              </div>
              <div
                className="flex min-h-64 items-center justify-center p-4"
                style={{
                  backgroundColor: "#f1f5f9",
                  backgroundImage:
                    "linear-gradient(45deg, #e2e8f0 25%, transparent 25%), linear-gradient(-45deg, #e2e8f0 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e2e8f0 75%), linear-gradient(-45deg, transparent 75%, #e2e8f0 75%)",
                  backgroundSize: "20px 20px",
                  backgroundPosition: "0 0, 0 10px, 10px -10px, -10px 0",
                }}
              >
                <img
                  src={image.previewUrl}
                  alt="待分析的本地图片预览"
                  className="max-h-80 max-w-full rounded object-contain shadow-md"
                />
              </div>
              <div className="border-t border-slate-100 px-4 py-2.5 text-[11px] leading-5 text-slate-400 dark:border-slate-800 dark:text-slate-500">
                棋盘格用于显示透明区域；alpha=0 不参与统计，半透明像素保留原
                RGB，不与背景合成。
              </div>
            </section>

            <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900 xl:col-span-3">
              <div className="border-b border-slate-100 px-4 py-3">
                <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  256 级通道直方图
                </h3>
                <p className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">
                  横轴 0–255，纵轴为像素数；亮度按整数 bin 分箱。
                </p>
              </div>
              <HistogramChart channels={analysis.channels} />
            </section>
          </div>

          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                通道统计与黑白场比例
              </h3>
              <span className="text-[11px] text-slate-400">
                所有比例均以 {analyzedPixels.toLocaleString("zh-CN")}{" "}
                个有效像素为分母
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[960px] border-collapse text-left">
                <thead>
                  <tr className="bg-slate-50 text-[11px] text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
                    <th className="px-4 py-2.5 font-medium">通道</th>
                    <th className="px-3 py-2.5 font-medium">均值</th>
                    <th className="px-3 py-2.5 font-medium">标准差（总体）</th>
                    <th className="px-3 py-2.5 font-medium">中位数</th>
                    <th className="px-3 py-2.5 font-medium">最小值 / 最大值</th>
                    <th className="px-3 py-2.5 font-medium" title="值等于 0">
                      严格黑场 =0
                    </th>
                    <th className="px-3 py-2.5 font-medium" title="值等于 255">
                      严格白场 =255
                    </th>
                    <th
                      className="px-3 py-2.5 font-medium"
                      title={`值小于等于 ${BLACK_THRESHOLD}`}
                    >
                      近黑 ≤{BLACK_THRESHOLD}
                    </th>
                    <th
                      className="px-3 py-2.5 font-medium"
                      title={`值大于等于 ${WHITE_THRESHOLD}`}
                    >
                      近白 ≥{WHITE_THRESHOLD}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {CHANNEL_ROWS.map((row) => {
                    const channel: ChannelStatistics =
                      analysis.channels[row.key];
                    const digits = row.key === "luminance" ? 2 : 0;
                    return (
                      <tr
                        key={row.key}
                        className="border-t border-slate-100 dark:border-slate-800"
                      >
                        <td className="whitespace-nowrap px-4 py-3 text-xs font-semibold text-slate-700 dark:text-slate-200">
                          <span
                            className="mr-2 inline-block h-2 w-2 rounded-full"
                            style={{ backgroundColor: row.color }}
                          />
                          {row.label}
                        </td>
                        <td className="px-3 py-3 font-mono text-xs text-slate-600 dark:text-slate-300">
                          {formatNumber(channel.mean)}
                        </td>
                        <td className="px-3 py-3 font-mono text-xs text-slate-600 dark:text-slate-300">
                          {formatNumber(channel.standardDeviation)}
                        </td>
                        <td className="px-3 py-3 font-mono text-xs text-slate-600 dark:text-slate-300">
                          {formatNumber(channel.median, 1)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 font-mono text-xs text-slate-500 dark:text-slate-400">
                          {formatNumber(channel.min, digits)} /{" "}
                          {formatNumber(channel.max, digits)}
                        </td>
                        <td className="px-3 py-3">
                          <CountPercent
                            count={channel.blackPixels}
                            total={analyzedPixels}
                          />
                        </td>
                        <td className="px-3 py-3">
                          <CountPercent
                            count={channel.whitePixels}
                            total={analyzedPixels}
                          />
                        </td>
                        <td className="px-3 py-3">
                          <CountPercent
                            count={channel.nearBlackPixels}
                            total={analyzedPixels}
                          />
                        </td>
                        <td className="px-3 py-3">
                          <CountPercent
                            count={channel.nearWhitePixels}
                            total={analyzedPixels}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="border-t border-slate-100 px-4 py-3 text-[11px] leading-5 text-slate-400 dark:border-slate-800 dark:text-slate-500">
              亮度 Y = 0.2126R + 0.7152G +
              0.0722B。黑/白场同时提供严格端点（0、255）与包含边界的阈值口径（≤
              {BLACK_THRESHOLD}、≥{WHITE_THRESHOLD}
              ）；欠曝与过曝仅按未取整亮度分别使用 Y&lt;
              {DARK_LUMINANCE_THRESHOLD}、Y&gt;{BRIGHT_LUMINANCE_THRESHOLD}
              。中位数由 256 bin 累计频数计算，偶数个像素取中间两 bin 的平均值。
            </div>
          </section>
        </>
      )}
    </div>
  );
}

export default ImageHistogramAnalyzer;
