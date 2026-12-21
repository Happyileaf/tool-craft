/** JSON → Dart Model 生成器支持的序列化风格 */
export type DartStyle = 'plain' | 'json_serializable' | 'freezed';

export const DEFAULT_SAMPLE = `{
  "id": 1024,
  "user_name": "Ada Lovelace",
  "is_active": true,
  "score": 9.5,
  "profile": {
    "email": "ada@example.com",
    "website": null
  },
  "tags": ["dart", "flutter"],
  "orders": [
    { "order_id": "A-1", "total": 99 },
    { "order_id": "A-2", "total": 128.5, "note": "gift" }
  ]
}`;

export const DEFAULT_ROOT_NAME = 'Root';

export const DEFAULT_DART_STYLE: DartStyle = 'plain';

export const DART_STYLE_OPTIONS: Array<{ label: string; value: DartStyle; description: string }> = [
  { label: '普通 Dart', value: 'plain', description: 'final 字段、const 构造函数与手写 fromJson / toJson' },
  { label: 'json_serializable', value: 'json_serializable', description: '@JsonSerializable 与 .g.dart part 文件' },
  { label: 'freezed', value: 'freezed', description: '@freezed、abstract class / mixin 与 union factory 风格' },
];

export const MAX_INPUT_LENGTH = 200_000;
export const MAX_JSON_NODES = 5_000;
export const MAX_JSON_DEPTH = 64;
