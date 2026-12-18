import type { MatchReason, PathStatus } from './utils/matcher';

export const DEFAULT_GITIGNORE_SAMPLE = `# 构建产物
build/
*.log
!build/keep.log

# 仅根目录生效
/root-only

# 目录与通配符
docs/
**/node_modules/foo.js
a/**/b
[abc].tmp`;

export const DEFAULT_PATHS_SAMPLE = `build/output.log
build/keep.log
build/nested/output.log
debug.log
root-only
nested/root-only
docs/guide.md
docs
node_modules/foo.js
a/x/y/b
a.tmp
d.tmp
../outside.txt`;

export const STATUS_LABELS: Record<PathStatus, string> = {
  ignored: 'ignored · 被忽略',
  'not-ignored': 'not ignored · 未忽略',
  'invalid-path': 'invalid · 路径无效',
};

export const MATCH_REASON_LABELS: Record<MatchReason, string> = {
  literal: '字面量完整路径匹配',
  basename: '无斜杠规则匹配路径段',
  wildcard: '* 或 ? 通配符匹配（不跨 /）',
  globstar: '** 跨目录匹配',
  'character-class': '字符类匹配',
  'directory-only': '模式匹配，但普通文件不满足末尾 / 的目录条件',
  'ancestor-directory': '命中祖先目录，由目录继承影响当前路径',
  'no-match': '不匹配',
};

export const SUPPORTED_SYNTAX_NOTES = [
  '空行与 # 注释；行内 # 按普通字符处理；支持 \\#、\\!、\\*、\\? 与转义尾空格。',
  '前导 / 锚定；含内部 / 的模式相对仓库根；不含 / 的模式可匹配任意层级同名路径。',
  '目录尾 /、*、?、**/、/**、中间 **，以及 [abc]、[a-z]、[!a]、[^a] 字符类。',
  '! 按规则顺序覆盖同一节点的最后匹配；若祖先目录已被排除，子路径取反不能让它重新包含。',
];

export const LIMIT_NOTES =
  '仅解析一份以仓库根为基准的 .gitignore，不合并 .git/info/exclude、全局 excludesFile、子目录 .gitignore 或 .gitignore 之外的规则；不读取磁盘、不调用 Git、不判断 tracked 状态。无尾 / 且未勾选目录的路径按普通文件处理，也不会查询目标是否真实存在。首版不实现完整 Git 配置与转义方言的所有边角（例如含未转义斜杠的字符类、复杂连续 * 写法）；实际删除或提交前请用 git check-ignore -v 复核。';
