export type CalculatorMode = 'request' | 'response';

export interface RangeExample {
  label: string;
  size: string;
  header: string;
}

export interface ContentRangeExample {
  label: string;
  size: string;
  header: string;
}

export const DEFAULT_RESOURCE_SIZE = '10000';
export const DEFAULT_RANGE_HEADER = 'bytes=0-499';
export const DEFAULT_CONTENT_RANGE = 'bytes 0-499/10000';

export const RANGE_EXAMPLES: readonly RangeExample[] = [
  { label: '闭区间', size: '10000', header: 'bytes=0-499' },
  { label: '起点到末尾', size: '10000', header: 'bytes=9500-' },
  { label: '最后 N 字节', size: '10000', header: 'bytes=-500' },
  { label: '终点越界截断', size: '10000', header: 'bytes=9900-20000' },
  { label: '起点越界 416', size: '10000', header: 'bytes=10000-10500' },
  { label: '空资源', size: '0', header: 'bytes=0-0' },
  { label: '后缀为 0', size: '10000', header: 'bytes=-0' },
];

export const CONTENT_RANGE_EXAMPLES: readonly ContentRangeExample[] = [
  { label: '有效 206', size: '10000', header: 'bytes 0-499/10000' },
  { label: '完整响应头', size: '10000', header: 'Content-Range: bytes 9500-9999/10000' },
  { label: '总大小不一致', size: '10000', header: 'bytes 0-499/20000' },
  { label: '终点越界', size: '10000', header: 'bytes 9900-10000/10000' },
  { label: '起止倒置', size: '10000', header: 'bytes 500-499/10000' },
];

export const CALCULATOR_NOTES: readonly string[] = [
  '位置从 0 开始，start 与 end 均包含在传输范围内；长度 = end - start + 1。',
  'bytes=start- 会取到资源末尾；bytes=-N 表示最后 N 字节，N 大于资源大小时返回整个资源。',
  'end 超过 size - 1 时截断为 size - 1；start >= size 时无法满足，返回 416。',
  '当前仅处理单个区间。逗号分隔的多区间请求、非 bytes 单位及非法数字都会明确提示，不会模拟 multipart 响应。',
  '所有解析与计算均在浏览器本地完成，不发送任何 HTTP 请求。',
];
