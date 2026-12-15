/**
 * redis-uri-codec 工具内常量
 */

/** 常用 query 参数快捷项 */
export const QUERY_PRESETS: { key: string; value: string; label: string }[] = [
  { key: 'ssl', value: 'true', label: 'ssl=true（TLS）' },
  { key: 'sentinel_master', value: 'mymaster', label: '哨兵主节点名' },
  { key: 'timeout', value: '5000', label: '连接超时(ms)' },
  { key: 'dial_timeout', value: '5000', label: '拨号超时(ms)' },
  { key: 'read_timeout', value: '3000', label: '读超时(ms)' },
];

/** 构建页签的示例输入（默认配置已在纯函数中给出，这里用于解析页占位） */
export const SAMPLE_REDIS_URI =
  'rediss://default:p%40ss%3Aw%2Frd%3F%23@h1:6380,h2:6381/2?ssl=true&timeout=5000';
