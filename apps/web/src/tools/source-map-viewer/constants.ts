/** 内置示例 Source Map */
export const SAMPLE_SOURCE_MAP = JSON.stringify(
  {
    version: 3,
    file: 'bundle.min.js',
    sourceRoot: '',
    sources: ['src/add.js', 'src/main.js'],
    sourcesContent: [
      'function add(a, b) {\n  return a + b;\n}\n',
      "import { add } from './add';\nconsole.log(add(1, 2));\n",
    ],
    names: ['add', 'a', 'b', 'console', 'log'],
    mappings: 'AAAA,SAASA,IAAI;AACd,SAAUA,GAAG,EAAE',
  },
  null,
  2,
);

/** 映射表最大渲染行数（超出提示并分页） */
export const MAX_TABLE_ROWS = 500;

/** sourcesContent 预览截断长度 */
export const CONTENT_PREVIEW_LIMIT = 4000;

/** 1-based 展示的行/列占位 */
export const DEFAULT_QUERY_LINE = 1;
export const DEFAULT_QUERY_COLUMN = 1;
