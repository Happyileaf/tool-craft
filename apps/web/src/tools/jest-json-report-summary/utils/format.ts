export function formatNumber(value: number | null): string {
  return value === null ? "未提供" : value.toLocaleString("zh-CN");
}

export function formatDuration(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "未提供";
  if (value < 1000) {
    return `${Number(value.toFixed(3)).toLocaleString("zh-CN")} ms`;
  }
  return `${(value / 1000).toFixed(3)} s`;
}

export function formatTimestamp(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "未提供";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "未提供";
  return date.toLocaleString("zh-CN", { hour12: false });
}

export function durationSourceLabel(
  source: "suite-sum" | "global-duration" | "global-range" | null,
): string {
  if (source === "suite-sum") return "已解析套件耗时合计";
  if (source === "global-duration") return "顶层 duration / testDuration";
  if (source === "global-range") return "顶层 endTime - startTime";
  return "未提供可用耗时";
}
