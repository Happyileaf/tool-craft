"use client";

import { useMemo, useState } from "react";
import type { ChannelKey, ChannelStatistics } from "../utils/stats";

type ChartMode = ChannelKey | "rgb";

const CHANNEL_OPTIONS: Array<{ key: ChartMode; label: string }> = [
  { key: "rgb", label: "RGB 叠加" },
  { key: "red", label: "R" },
  { key: "green", label: "G" },
  { key: "blue", label: "B" },
  { key: "luminance", label: "亮度" },
];

const CHART_COLORS: Record<ChannelKey, string> = {
  red: "#ef4444",
  green: "#22c55e",
  blue: "#3b82f6",
  luminance: "#64748b",
};

const WIDTH = 760;
const HEIGHT = 280;
const MARGIN = { top: 16, right: 12, bottom: 30, left: 48 };
const PLOT_WIDTH = WIDTH - MARGIN.left - MARGIN.right;
const PLOT_HEIGHT = HEIGHT - MARGIN.top - MARGIN.bottom;

function formatAxisCount(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  return String(Math.round(value));
}

function buildLinePath(histogram: readonly number[], maximum: number): string {
  return histogram
    .map((count, value) => {
      const x = MARGIN.left + (value / 255) * PLOT_WIDTH;
      const y = MARGIN.top + PLOT_HEIGHT - (count / maximum) * PLOT_HEIGHT;
      return `${value === 0 ? "M" : "L"}${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(" ");
}

function buildAreaPath(histogram: readonly number[], maximum: number): string {
  const baseline = MARGIN.top + PLOT_HEIGHT;
  return `${buildLinePath(histogram, maximum)} L${MARGIN.left + PLOT_WIDTH},${baseline} L${MARGIN.left},${baseline} Z`;
}

interface HistogramChartProps {
  channels: Record<ChannelKey, ChannelStatistics>;
}

/** 无第三方图表依赖的 256 bin SVG 直方图，可切换线性/对数纵轴。 */
export function HistogramChart({ channels }: HistogramChartProps) {
  const [mode, setMode] = useState<ChartMode>("rgb");
  const [logScale, setLogScale] = useState(false);
  const visibleKeys: ChannelKey[] =
    mode === "rgb" ? ["red", "green", "blue"] : [mode];

  const series = useMemo(() => {
    const prepared = visibleKeys.map((key) => {
      const raw = channels[key].histogram;
      const values = logScale ? raw.map((count) => Math.log1p(count)) : raw;
      return { key, raw, values };
    });
    const maximum = Math.max(1, ...prepared.flatMap((item) => item.values));
    return prepared.map((item) => ({ ...item, maximum }));
  }, [channels, logScale, mode]);

  const gridValues = [0, 0.25, 0.5, 0.75, 1];

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
        <div
          className="flex flex-wrap items-center gap-1"
          aria-label="直方图通道"
        >
          {CHANNEL_OPTIONS.map((option) => (
            <button
              key={option.key}
              type="button"
              aria-pressed={mode === option.key}
              onClick={() => setMode(option.key)}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                mode === option.key
                  ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                  : "text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
        <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
          <input
            type="checkbox"
            checked={logScale}
            onChange={(event) => setLogScale(event.target.checked)}
            className="h-3.5 w-3.5 accent-slate-900 dark:accent-slate-100"
          />
          对数纵轴
        </label>
      </div>

      <div className="min-h-0 flex-1 px-2 py-3">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          role="img"
          aria-label={`${CHANNEL_OPTIONS.find((option) => option.key === mode)?.label ?? ""} 256 级直方图`}
          className="h-auto w-full"
        >
          {gridValues.map((fraction) => {
            const y = MARGIN.top + PLOT_HEIGHT * (1 - fraction);
            const value = logScale
              ? Math.expm1(Math.log1p(series[0]?.maximum ?? 1) * fraction)
              : (series[0]?.maximum ?? 1) * fraction;
            return (
              <g key={fraction}>
                <line
                  x1={MARGIN.left}
                  x2={MARGIN.left + PLOT_WIDTH}
                  y1={y}
                  y2={y}
                  className="stroke-slate-100 dark:stroke-slate-800"
                  strokeWidth={1}
                />
                <text
                  x={MARGIN.left - 7}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-slate-400 text-[10px]"
                >
                  {formatAxisCount(value)}
                </text>
              </g>
            );
          })}

          {[0, 64, 128, 192, 255].map((value) => (
            <text
              key={value}
              x={MARGIN.left + (value / 255) * PLOT_WIDTH}
              y={HEIGHT - 9}
              textAnchor={
                value === 0 ? "start" : value === 255 ? "end" : "middle"
              }
              className="fill-slate-400 font-mono text-[10px]"
            >
              {value}
            </text>
          ))}
          <text
            x={MARGIN.left + PLOT_WIDTH / 2}
            y={HEIGHT - 9}
            textAnchor="middle"
            className="fill-slate-500 text-[10px]"
            dx={28}
          >
            像素值
          </text>

          {series.map(({ key, raw, values, maximum }) => {
            const histogram = logScale ? values : raw;
            const single = mode !== "rgb";
            return (
              <g key={key}>
                {single && (
                  <path
                    d={buildAreaPath(histogram, maximum)}
                    fill={CHART_COLORS[key]}
                    opacity={0.12}
                  />
                )}
                <path
                  d={buildLinePath(histogram, maximum)}
                  fill="none"
                  stroke={CHART_COLORS[key]}
                  strokeWidth={single ? 1.6 : 1.25}
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                  opacity={single ? 1 : 0.85}
                />
                <title>
                  {`${key}: 0–255，共 ${channels[key].count.toLocaleString("zh-CN")} 个有效像素`}
                </title>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-1 px-4 pb-3 text-[11px] text-slate-500 dark:text-slate-400">
        {visibleKeys.map((key) => (
          <span key={key} className="inline-flex items-center gap-1.5">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: CHART_COLORS[key] }}
            />
            {key === "luminance" ? "亮度" : key.toUpperCase()}
          </span>
        ))}
        <span className="ml-auto">
          {logScale ? "高度 = ln(像素数 + 1)" : "高度 = 该 bin 像素数"}
        </span>
      </div>
    </div>
  );
}
