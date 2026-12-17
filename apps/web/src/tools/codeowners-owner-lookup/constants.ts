export const DEFAULT_CODEOWNERS_SAMPLE = `# 每行一条规则；越靠后的命中规则优先级越高。
* @default-team

# 无斜杠 pattern 匹配任意层级的同名文件或目录
*.ts @typescript-team
/docs/ @docs-team

# 含斜杠的 pattern 默认锚定仓库根；docs/* 不深入未列出的子目录
src/* @src-team
src/special.ts @special-user

# 完整路径段 ** 可跨目录
src/generated/** @bot-team

# 空格需要转义
docs/API\\ Guide.md @api-team

# 无 Owner 规则会清除此前命中规则的 Owner
/apps/legacy @legacy-team
/apps/legacy/generated`;

export const DEFAULT_PATHS_SAMPLE = `README.md
src/index.ts
src/components/Button.tsx
src/special.ts
src/generated/schema.ts
docs/getting-started.md
docs/guides/advanced.md
docs/API Guide.md
apps/web/index.tsx
apps/legacy/generated/model.ts
unknown.txt`;

export const MATCHING_NOTES = [
  '查询路径按仓库根相对路径处理，\\ 会统一为 /；支持批量逐行输入，空行会被忽略。',
  '规则按文件顺序求值，最后一条命中规则生效；最后一条没有 Owner 时，最终 Owner 为空。',
  '无斜杠 pattern 可匹配任意层级的同名文件或目录；含斜杠时锚定仓库根，**/ 前缀例外。',
  '* 与 ? 不跨越 /；只有独立路径段 ** 按跨目录通配处理。目录规则可作用于其内部路径。',
  '未转义 # 开始注释；空格需写成 \\ 。非法 Owner 或非法 pattern 的整行不会参与匹配。',
  '这是本地实用子集，不是 GitHub 全部特殊语义的完整复刻；可疑语法会显示警告，Owner 是否真实存在不会联网验证。',
];
