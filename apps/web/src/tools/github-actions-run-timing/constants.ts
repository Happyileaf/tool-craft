/** 缺失名称、时间或结论时统一展示的文案。 */
export const UNKNOWN_TEXT = '未知';

/** 最慢 step 排行最多展示的条数。 */
export const TOP_STEPS_LIMIT = 10;

/** 已知 GitHub Actions conclusion/status 的中文标签。 */
export const CONCLUSION_LABELS: Record<string, string> = {
  success: '成功',
  failure: '失败',
  cancelled: '已取消',
  skipped: '已跳过',
  timed_out: '超时',
  action_required: '待处理',
  neutral: '中性',
  stale: '已过期',
  startup_failure: '启动失败',
  in_progress: '进行中',
  queued: '排队中',
  waiting: '等待中',
  requested: '已请求',
  pending: '等待中',
};

export function getConclusionLabel(value: string): string {
  return Object.hasOwn(CONCLUSION_LABELS, value) ? CONCLUSION_LABELS[value]! : value;
}

/** 结论筛选的常用选项；输入中出现的其他状态会动态补充。 */
export const CONCLUSION_FILTER_VALUES = [
  'success',
  'failure',
  'skipped',
  'cancelled',
  'timed_out',
  'startup_failure',
  'in_progress',
  'queued',
] as const;

/** 可直接粘贴到输入框的单次 workflow run jobs API 示例。 */
export const DEFAULT_SAMPLE_INPUT = `{
  "total_count": 3,
  "jobs": [
    {
      "id": 1001,
      "name": "Build & Test",
      "status": "completed",
      "conclusion": "success",
      "started_at": "2026-12-18T02:00:00Z",
      "completed_at": "2026-12-18T02:02:15Z",
      "steps": [
        {
          "number": 1,
          "name": "Checkout",
          "status": "completed",
          "conclusion": "success",
          "started_at": "2026-12-18T02:00:00Z",
          "completed_at": "2026-12-18T02:00:05Z"
        },
        {
          "number": 2,
          "name": "Setup Node",
          "status": "completed",
          "conclusion": "success",
          "started_at": "2026-12-18T02:00:05Z",
          "completed_at": "2026-12-18T02:00:20Z"
        },
        {
          "number": 3,
          "name": "Install dependencies",
          "status": "completed",
          "conclusion": "success",
          "started_at": "2026-12-18T02:00:20Z",
          "completed_at": "2026-12-18T02:01:10Z"
        },
        {
          "number": 4,
          "name": "Run tests",
          "status": "completed",
          "conclusion": "success",
          "started_at": "2026-12-18T02:01:10Z",
          "completed_at": "2026-12-18T02:02:10Z"
        },
        {
          "number": 5,
          "name": "Upload coverage",
          "status": "completed",
          "conclusion": "skipped",
          "started_at": null,
          "completed_at": null
        }
      ]
    },
    {
      "id": 1002,
      "name": "Lint",
      "status": "completed",
      "conclusion": "failure",
      "started_at": "2026-12-18T02:00:10Z",
      "completed_at": "2026-12-18T02:00:40Z",
      "steps": [
        {
          "number": 1,
          "name": "Checkout",
          "status": "completed",
          "conclusion": "success",
          "started_at": "2026-12-18T02:00:10Z",
          "completed_at": "2026-12-18T02:00:15Z"
        },
        {
          "number": 2,
          "name": "Run linter",
          "status": "completed",
          "conclusion": "failure",
          "started_at": "2026-12-18T02:00:15Z",
          "completed_at": "2026-12-18T02:00:40Z"
        }
      ]
    },
    {
      "id": 1003,
      "name": "Deploy",
      "status": "completed",
      "conclusion": "skipped",
      "started_at": null,
      "completed_at": null,
      "steps": [
        {
          "number": 1,
          "name": "Deploy preview",
          "status": "completed",
          "conclusion": "skipped",
          "started_at": null,
          "completed_at": null
        }
      ]
    }
  ]
}`;
