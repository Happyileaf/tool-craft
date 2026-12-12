/** W3C Trace Context 工具的静态常量与默认样例 */

/** W3C 规范文档中的示例 traceparent（Level 2 附录） */
export const SAMPLE_TRACEPARENT =
  '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01';

/** 默认 tracestate 样例（多 vendor、保持顺序） */
export const SAMPLE_TRACESTATE =
  'congo=t61rcWkgMzE,rojo=00f067aa0ba902b7';

/** trace-flags 位含义说明 */
export const TRACE_FLAG_BITS = [
  { mask: 0x01, name: 'sampled', label: '已采样（bit 0）' },
] as const;

/** traceparent 各字段长度（hex 字符数） */
export const FIELD_LENGTHS = {
  version: 2,
  traceId: 32,
  parentId: 16,
  traceFlags: 2,
} as const;
