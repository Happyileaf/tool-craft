/**
 * RFC 7807 Problem Details 工具的静态文案与示例
 */

/** 常用 HTTP 错误状态码快捷选项 */
export const STATUS_PRESETS: ReadonlyArray<{ label: string; value: number }> = [
  { label: '400 Bad Request', value: 400 },
  { label: '401 Unauthorized', value: 401 },
  { label: '403 Forbidden', value: 403 },
  { label: '404 Not Found', value: 404 },
  { label: '409 Conflict', value: 409 },
  { label: '422 Unprocessable Entity', value: 422 },
  { label: '429 Too Many Requests', value: 429 },
  { label: '500 Internal Server Error', value: 500 },
  { label: '503 Service Unavailable', value: 503 },
];

/** 生成方向默认填充的样例 */
export const DEFAULT_PROBLEM = {
  type: 'https://example.com/probs/out-of-credit',
  title: 'You do not have enough credit',
  status: 403,
  detail: 'Your current balance is 30, but that costs 50',
  instance: '/account/12345/msgs/abc',
};

/** 解析方向默认填充的样例 JSON */
export const SAMPLE_PROBLEM_JSON = `{
  "type": "https://example.com/probs/out-of-credit",
  "title": "You do not have enough credit.",
  "detail": "Your current balance is 30, but that costs 50.",
  "instance": "/account/12345/msgs/abc",
  "status": 403,
  "balance": 30,
  "accounts": ["/account/12345", "/account/67890"]
}`;

/** 扩展字段编辑区的占位提示 */
export const EXTENSION_PLACEHOLDER = `以 JSON 对象填写扩展字段，例如：
{
  "balance": 30,
  "accounts": ["/account/12345"]
}`;
