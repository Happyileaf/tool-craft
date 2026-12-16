import type { HashAlgorithm, HttpMethod } from './utils/etag';

export const DEFAULT_TEXT = 'abc';
export const DEFAULT_MD5_OPAQUE = '900150983cd24fb0d6963f7d28e17f72';
export const DEFAULT_CURRENT_ETAG = `"${DEFAULT_MD5_OPAQUE}"`;
export const DEFAULT_IF_NONE_MATCH = `W/"${DEFAULT_MD5_OPAQUE}"`;

export const ALGORITHM_OPTIONS: Array<{ label: string; value: HashAlgorithm }> = [
  { label: 'MD5', value: 'MD5' },
  { label: 'SHA-1', value: 'SHA-1' },
  { label: 'SHA-256', value: 'SHA-256' },
];

export const METHOD_OPTIONS: Array<{ label: string; value: HttpMethod }> = [
  { label: 'GET', value: 'GET' },
  { label: 'HEAD', value: 'HEAD' },
  { label: 'PUT', value: 'PUT' },
  { label: 'DELETE', value: 'DELETE' },
  { label: 'PATCH', value: 'PATCH' },
];

export const PART_SIZE_OPTIONS = [
  { label: '5 MiB', value: 5 * 1024 * 1024 },
  { label: '8 MiB', value: 8 * 1024 * 1024 },
  { label: '16 MiB', value: 16 * 1024 * 1024 },
];

/** 仅提示大文件，不作为读取上限。 */
export const LARGE_FILE_WARNING_BYTES = 100 * 1024 * 1024;
