import type { CsvDelimiter, ObjectArrayMode } from "./utils/nestedCsv";

/** 自动检测记录数组 */
export const DATA_PATH_AUTO = "auto";

/** 根节点就是记录数组 */
export const DATA_PATH_ROOT = "$";

/** 默认数据路径模式 */
export const DEFAULT_DATA_PATH = DATA_PATH_AUTO;

/** 默认字段分隔符 */
export const DEFAULT_DELIMITER: CsvDelimiter = ",";

/** 默认不添加 BOM，保持 CSV 正文与复制结果一致 */
export const DEFAULT_INCLUDE_BOM = false;

/** 下载文件名 */
export const DEFAULT_CSV_FILE_NAME = "nested-records.csv";

/** 数据路径快捷选项 */
export const DATA_PATH_OPTIONS = [
  { value: DATA_PATH_AUTO, label: "自动检测 data / items / list / records" },
  { value: DATA_PATH_ROOT, label: "根数组 $" },
  { value: "data", label: "data" },
  { value: "items", label: "items" },
  { value: "list", label: "list" },
  { value: "records", label: "records" },
];

/** 对象数组展开方式 */
export const ARRAY_MODE_OPTIONS: { label: string; value: ObjectArrayMode }[] = [
  { label: "展开为多行（笛卡尔组合）", value: "expand" },
  { label: "序列化为 JSON 单元格", value: "json" },
];

/** 分隔符选项 */
export const DELIMITER_OPTIONS: { label: string; value: CsvDelimiter }[] = [
  { label: "逗号 (,)", value: "," },
  { label: "分号 (;)", value: ";" },
  { label: "Tab", value: "\t" },
];

/** 同时覆盖嵌套对象、标量数组和两个对象数组的示例 */
export const DEFAULT_JSON_SAMPLE = `{
  "data": [
    {
      "id": "A-1001",
      "customer": {
        "name": "张三",
        "address": { "city": "上海" }
      },
      "tags": ["急件", "线上"],
      "items": [
        { "sku": "KB-01", "price": 299 },
        { "sku": "MS-02", "price": 99 }
      ],
      "payments": [
        { "method": "alipay", "amount": 398 },
        { "method": "coupon", "amount": -20 }
      ],
      "note": "含,逗号"
    },
    {
      "id": "A-1002",
      "customer": { "name": "李四", "address": { "city": "北京" } },
      "items": [{ "sku": "HD-03", "price": 599 }],
      "payments": [{ "method": "wechat", "amount": 599 }],
      "remark": null
    }
  ]
}`;
