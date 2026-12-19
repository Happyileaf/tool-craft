/** 规则编辑器默认样例：覆盖常见通配、目录排除、锚定与取反。 */
export const DEFAULT_GITIGNORE = `# 注释与空行会被忽略
*.log
!important.log
build/
!build/keep.js
/root-only.txt
docs/*.tmp
?at.txt
*.py[cod]
**/cache/**`;

/** 默认测试路径，每行一个，均相对于仓库根目录。 */
export const DEFAULT_PATHS = [
  'logs/debug.log',
  'nested/important.log',
  'build/output.js',
  'build/keep.js',
  'root-only.txt',
  'nested/root-only.txt',
  'docs/a.tmp',
  'a.pyc',
  'a/b/cache/data.bin',
].join('\n');

/** 空字符串表示仓库根目录的 .gitignore。 */
export const DEFAULT_BASE_DIR = '';
