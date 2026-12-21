/** 官方 include 示例，同时用于注册表默认输入和页面“官方 include 示例”。 */
export const DEFAULT_SAMPLE_INPUT = `fruit: [apple, pear]
animal: [cat, dog]
include:
  - color: green
  - color: pink
    animal: cat
  - fruit: apple
    shape: circle
  - fruit: banana
  - fruit: banana
    animal: cat`;

/** 部分匹配 exclude 示例。 */
export const EXCLUDE_SAMPLE_INPUT = `os: [ubuntu-latest, windows-latest]
node: [20, 22]
exclude:
  - os: windows-latest
    node: 20
include:
  - node: 22
    experimental: true
  - os: ubuntu-latest
    node: 24`;

/** 防止误粘贴大规模矩阵后长时间占用主线程。 */
export const MAX_COMBINATIONS = 10_000;

/** 表格每页行数；复制与下载始终包含全部去重组合。 */
export const TABLE_PAGE_SIZE = 10;
