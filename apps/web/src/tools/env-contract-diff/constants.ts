import type { ContractStatus, StatusFilter } from "./types";

export const MAX_INPUT_CHARS = 1_000_000;
export const MAX_INPUT_LINES = 20_000;
export const PAGE_SIZE = 50;
export const ISSUE_PAGE_SIZE = 50;

export const DEFAULT_TEMPLATE_INPUT = `# 部署契约：值不会被读取到差异报告中
APP_ENV=production
DATABASE_URL="postgres://***@db.example.com/app"
API_TOKEN=replace-me
FEATURE_FLAGS=auth,audit
LOG_LEVEL=info
OPTIONAL_CACHE=
REQUIRED_FEATURE_FLAG=on
`;

export const DEFAULT_CURRENT_INPUT = `# 当前环境配置
APP_ENV=production
DATABASE_URL='postgres://***@db.internal/app'
API_TOKEN=
FEATURE_FLAGS=auth,audit
NEW_REGION=cn-shanghai
LOG_LEVEL=debug
OPTIONAL_CACHE=redis://cache.internal:6379
HTTP_PORT=8080
`;

export const STATUS_ORDER: ContractStatus[] = [
  "missing",
  "extra",
  "empty",
  "template-empty",
  "matched",
];

export const STATUS_META: Record<
  ContractStatus,
  { label: string; tone: "danger" | "warning" | "success" | "neutral" }
> = {
  missing: { label: "当前缺失", tone: "danger" },
  extra: { label: "当前多出", tone: "warning" },
  empty: { label: "当前为空", tone: "warning" },
  "template-empty": { label: "仅模板为空", tone: "neutral" },
  matched: { label: "已匹配", tone: "success" },
};

export const FILTER_OPTIONS: Array<{
  value: StatusFilter;
  label: string;
}> = [
  { value: "all", label: "全部键" },
  { value: "missing", label: "缺失" },
  { value: "extra", label: "多余" },
  { value: "empty", label: "当前为空" },
  { value: "template-empty", label: "仅模板为空" },
  { value: "matched", label: "一致" },
  { value: "duplicate", label: "重复键" },
  { value: "invalid", label: "非法行" },
];
