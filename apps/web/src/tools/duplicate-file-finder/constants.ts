/** 单次最多选择的文件数，避免目录枚举和结果列表消耗过多资源。 */
export const MAX_FILE_COUNT = 5000;

/** 单个文件的读取上限：2 GiB；超限文件单独跳过，不影响其他文件。 */
export const MAX_FILE_SIZE = 2 * 1024 * 1024 * 1024;

/** 空字节内容的 SHA-256，无需再次读取空文件。 */
export const EMPTY_FILE_SHA256 =
  'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

export const CSV_HEADER = ['group', 'path', 'size', 'sha256', 'redundant'] as const;
