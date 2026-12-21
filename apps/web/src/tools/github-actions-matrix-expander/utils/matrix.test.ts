import { describe, expect, it } from 'vitest';
import { DEFAULT_SAMPLE_INPUT } from '../constants';
import {
  analyzeMatrixInput,
  expandMatrix,
  matrixToCsv,
  matrixToJson,
  type MatrixConfiguration,
} from './matrix';

function expand(input: string) {
  const result = analyzeMatrixInput(input);
  if (!result.ok) throw new Error(result.error);
  return result.value;
}

function expectError(input: string, message: string) {
  const result = analyzeMatrixInput(input);
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.error).toContain(message);
}

const officialFruitMatrix = `fruit: [apple, pear]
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

const officialCombinations = [
  { fruit: 'apple', animal: 'cat', color: 'pink', shape: 'circle' },
  { fruit: 'apple', animal: 'dog', color: 'green', shape: 'circle' },
  { fruit: 'pear', animal: 'cat', color: 'pink' },
  { fruit: 'pear', animal: 'dog', color: 'green' },
  { fruit: 'banana' },
  { fruit: 'banana', animal: 'cat' },
];

describe('GitHub Actions 官方 include 示例', () => {
  it('得到精确的 6 组：4 个原组合更新后加 2 个追加组合', () => {
    const result = expand(officialFruitMatrix);
    expect(result.stats).toEqual({
      baseProduct: 4,
      excluded: 0,
      retainedOriginal: 4,
      appended: 2,
      total: 6,
    });
    expect(result.expanded).toEqual(officialCombinations);
    expect(matrixToJson(result.expanded)).toBe(JSON.stringify(officialCombinations, null, 2));
  });

  it('默认示例就是官方示例', () => {
    expect(DEFAULT_SAMPLE_INPUT).toBe(officialFruitMatrix);
    expect(expand(DEFAULT_SAMPLE_INPUT).expanded).toEqual(officialCombinations);
  });
});

describe('基础笛卡尔积与 exclude', () => {
  it('按维度声明顺序生成完整笛卡尔积', () => {
    const result = expand('os: [linux, windows]\nnode: [20, 22]');
    expect(result.expanded).toEqual([
      { os: 'linux', node: 20 },
      { os: 'linux', node: 22 },
      { os: 'windows', node: 20 },
      { os: 'windows', node: 22 },
    ]);
    expect(result.stats.total).toBe(4);
  });

  it('exclude 只要求部分键匹配，并在 include 前删除原组合', () => {
    const result = expand(`os: [linux, windows]
node: [20, 22]
exclude:
  - os: windows
    node: 20`);
    expect(result.expanded).toEqual([
      { os: 'linux', node: 20 },
      { os: 'linux', node: 22 },
      { os: 'windows', node: 22 },
    ]);
    expect(result.stats).toMatchObject({ baseProduct: 4, excluded: 1, retainedOriginal: 3 });
  });

  it('exclude 先执行：被排除的原组合不能被 include 复活，冲突 include 会追加', () => {
    const result = expand(`os: [linux, windows]
exclude:
  - os: windows
include:
  - os: windows
    special: true
  - os: linux
    extra: yes`);
    expect(result.expanded).toEqual([
      { os: 'linux', extra: 'yes' },
      { os: 'windows', special: true },
    ]);
    expect(result.stats).toMatchObject({ excluded: 1, retainedOriginal: 1, appended: 1 });
  });

  it('exclude 不会再次过滤已追加组合', () => {
    const result = expand(`os: [linux]
exclude:
  - os: windows
include:
  - os: windows`);
    expect(result.expanded).toEqual([{ os: 'linux' }, { os: 'windows' }]);
    expect(result.warnings.join('\n')).toContain('不会删除后续追加');
  });

  it('已知键但值不匹配只给警告，不报错', () => {
    const result = expand(`os: [linux]
exclude:
  - os: windows`);
    expect(result.expanded).toEqual([{ os: 'linux' }]);
    expect(result.warnings.join('\n')).toContain('第 1 条 exclude');
    expect(result.warnings.join('\n')).toContain('没有匹配任何原组合');
  });

  it('exclude 引用非基础维度键时跳过该条并警告，include 的额外键则允许', () => {
    const result = expand('os: [linux]\nexclude:\n  - browser: chrome\n');
    expect(result.expanded).toEqual([{ os: 'linux' }]);
    expect(result.warnings.join('\n')).toContain('未在基础 matrix 中声明');
    expect(result.warnings.join('\n')).toContain('已跳过');
    const includeResult = expand('os: [linux]\ninclude:\n  - browser: chrome\n');
    expect(includeResult.expanded).toEqual([{ os: 'linux', browser: 'chrome' }]);
  });
});

describe('include 的顺序、合并与追加', () => {
  it('color green 可被后续 color pink 覆盖，但 pink 只合并到 animal=cat 的原组合', () => {
    const result = expand(`fruit: [apple, pear]
animal: [cat, dog]
include:
  - color: green
  - color: pink
    animal: cat`);
    expect(result.expanded).toEqual([
      { fruit: 'apple', animal: 'cat', color: 'pink' },
      { fruit: 'apple', animal: 'dog', color: 'green' },
      { fruit: 'pear', animal: 'cat', color: 'pink' },
      { fruit: 'pear', animal: 'dog', color: 'green' },
    ]);
  });

  it('不能覆盖原始基础键；冲突条目逐条追加，且后续 include 不合并到追加项', () => {
    const result = expand(`os: [linux]
include:
  - os: windows
    channel: stable
  - os: windows
    channel: preview
    extra: true
  - os: linux
    channel: stable`);
    expect(result.expanded).toEqual([
      { os: 'linux', channel: 'stable' },
      { os: 'windows', channel: 'stable' },
      { os: 'windows', channel: 'preview', extra: true },
    ]);
    expect(result.stats.appended).toBe(2);
  });

  it('一个 include 可以合并到所有兼容原组合，并覆盖此前 include 添加的同名字段', () => {
    const result = expand(`os: [linux, windows]
include:
  - reviewer: first
  - reviewer: second`);
    expect(result.expanded).toEqual([
      { os: 'linux', reviewer: 'second' },
      { os: 'windows', reviewer: 'second' },
    ]);
    expect(result.stats.appended).toBe(0);
  });

  it('基础键只用于筛选，部分对象匹配不会覆盖原变量中的其他字段', () => {
    const result = expand(`region:
  - name: cn
    zones: [a, b]
include:
  - region:
      name: cn
    reviewer: local`);
    expect(result.expanded).toEqual([
      { region: { name: 'cn', zones: ['a', 'b'] }, reviewer: 'local' },
    ]);
  });

  it('只有 include 时 original=[]，每条都独立追加而不是合并到虚拟空组合', () => {
    const result = expand(`include:
  - os: linux
    node: 20
  - os: windows
    node: 22
  - os: linux
    node: 20`);
    expect(result.expanded).toEqual([
      { os: 'linux', node: 20 },
      { os: 'windows', node: 22 },
      { os: 'linux', node: 20 },
    ]);
    expect(result.stats).toEqual({
      baseProduct: 0,
      excluded: 0,
      retainedOriginal: 0,
      appended: 3,
      total: 3,
    });
  });
});

describe('空数组、重复值与未去重清单', () => {
  it('空维度是合法的零组合结果，并给出 warning', () => {
    const result = expand('os: []\nnode: [20]');
    expect(result.expanded).toEqual([]);
    expect(result.columns).toEqual(['os', 'node']);
    expect(result.stats).toMatchObject({ baseProduct: 0, retainedOriginal: 0, total: 0 });
    expect(result.warnings.join('\n')).toContain('基础笛卡尔积为 0');
  });

  it('空维度 + include 时，所有 include 逐条追加', () => {
    const result = expand(`os: []
include:
  - os: linux
    extra: one
  - os: linux
    extra: one`);
    expect(result.expanded).toEqual([
      { os: 'linux', extra: 'one' },
      { os: 'linux', extra: 'one' },
    ]);
    expect(result.stats).toMatchObject({ baseProduct: 0, appended: 2, total: 2 });
    expect(result.warnings.join('\n')).toContain('空数组');
  });

  it('重复基础值不去重；重复且无法匹配的 include 也逐条保留', () => {
    const result = expand(`os: [linux, linux]
include:
  - os: windows
    channel: stable
  - os: windows
    channel: stable`);
    expect(result.expanded).toEqual([
      { os: 'linux' },
      { os: 'linux' },
      { os: 'windows', channel: 'stable' },
      { os: 'windows', channel: 'stable' },
    ]);
    expect(result.stats).toMatchObject({ baseProduct: 2, appended: 2, total: 4 });
    expect(result.warnings.some((warning) => warning.includes('去重'))).toBe(false);
  });

  it('字符串 "20" 与数字 20 严格区分，不做隐式类型转换', () => {
    const result = expand('node: [20, "20", true, "true"]');
    expect(result.stats.total).toBe(4);
    expect(expand('node: [20]\nexclude:\n  - node: "20"').stats.excluded).toBe(0);
  });
});

describe('对象与数组的路径子集匹配', () => {
  it('exclude 对象只需给出的叶路径匹配，不要求整个对象相等', () => {
    const result = expand(`region:
  - name: cn
    zones: [a, b]
  - name: us
    zones: [a]
exclude:
  - region:
      name: cn`);
    expect(result.expanded).toEqual([{ region: { name: 'us', zones: ['a'] } }]);
    expect(result.stats.excluded).toBe(1);
  });

  it('数组按索引路径匹配，不要求长度相同；嵌套对象与数组可递归组合', () => {
    const result = expand(`region:
  - name: cn
    zones: [a, b]
  - name: cn
    zones: [b, a]
exclude:
  - region:
      zones: [a]`);
    expect(result.expanded).toEqual([
      { region: { name: 'cn', zones: ['b', 'a'] } },
    ]);
    expect(result.stats.excluded).toBe(1);
  });

  it('路径不存在或某个叶值不同均不匹配，并产生已知键未匹配警告', () => {
    const result = expand(`region:
  - name: cn
exclude:
  - region:
      missing: value`);
    expect(result.expanded).toEqual([{ region: { name: 'cn' } }]);
    expect(result.warnings.join('\n')).toContain('没有匹配');
  });
});

describe('输入解析、类型和表达式错误', () => {
  it('自动识别 JSON', () => {
    const result = expand('{"os":["linux"],"node":[20,22],"include":[{"extra":true}]}');
    expect(result.expanded).toEqual([
      { os: 'linux', node: 20, extra: true },
      { os: 'linux', node: 22, extra: true },
    ]);
  });

  it('非法 YAML 明确报错并给出解析器行列位置', () => {
    const result = analyzeMatrixInput('os: [linux\n');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toMatch(/YAML\/JSON 格式错误（第 \d+ 行，第 \d+ 列）/);
    }
    expectError('os: [linux\n', 'Flow sequence');
  });

  it('重复键不会被 YAML 解析器静默覆盖', () => {
    expectError('os: [linux]\nos: [windows]\n', '重复的对象键');
    expectError(
      'os: [linux]\ninclude:\n  - os: linux\n    os: windows\n',
      '重复的对象键',
    );
  });

  it('拒绝多文档、空输入、根数组和完整 workflow 外层', () => {
    expectError('---\nos: [linux]\n---\nos: [windows]\n', '仅支持一个');
    expectError('   \n', '请粘贴');
    expectError('- linux\n- windows\n', '根节点必须是对象');
    expectError(
      'jobs:\n  test:\n    strategy:\n      matrix:\n        os: [linux]\n',
      '不定位完整 workflow',
    );
    expectError('strategy:\n  matrix:\n    os: [linux]\n', '不要包含外层 strategy');
  });

  it('标量维度、错误的 include/exclude 类型和空条目均明确报错', () => {
    expectError('os: linux\n', '必须是数组');
    expectError('include: {os: linux}\n', 'include 必须是对象数组');
    expectError('exclude: [linux]\n', 'exclude[0] 必须是对象');
    expectError('include: []\n', 'include 是空数组');
    expectError('exclude: []\n', 'exclude 是空数组');
    expectError('include:\n  - {}\n', 'include[0] 不能为空对象');
    expectError('exclude:\n  - {}\n', 'exclude[0] 不能为空对象');
    expectError('exclude:\n  - os: null\n', '不能为 null');
    expectError('exclude:\n  - os: linux\n', '至少需要一个基础维度');
  });

  it('字符串或键名中的 ${{ }} 不做静态求值，直接指出表达式位置', () => {
    expectError('os: ["${{ matrix.os }}"]\n', '不支持 ${{ }} 表达式');
    expectError('${{ matrix.key }}: [linux]\n', '键名');
    expectError('os: ${{ fromJSON(inputs.os) }}\n', '无法静态解析');
  });

  it('拒绝非有限数字、循环 YAML 别名和超过上限的笛卡尔积', () => {
    expectError('value: [.inf]\n', '有限数字');
    expectError('a: &a [self, *a]\n', '循环引用');
    const large = expandMatrix({
      a: Array.from({ length: 101 }, (_, i) => i),
      b: Array.from({ length: 101 }, (_, i) => i),
    });
    expect(large.ok).toBe(false);
    if (!large.ok) expect(large.error).toContain('上限');
  });
});

describe('JSON/CSV 序列化', () => {
  it('CSV 转义逗号、引号和换行，复杂值使用 JSON 文本', () => {
    const combinations: MatrixConfiguration[] = [
      { os: 'linux, "x"', node: 20, nested: { ok: true }, list: [1, 2] },
      { os: 'win\nline', node: 22 },
    ];
    const csv = matrixToCsv(combinations, ['os', 'node', 'nested', 'list']);
    expect(csv).toBe(
      'os,node,nested,list\r\n' +
        '"linux, ""x""",20,"{""ok"":true}","[1,2]"\r\n' +
        '"win\nline",22,,',
    );
  });

  it('空列集合仍可安全生成表头', () => {
    expect(matrixToCsv([{}], [])).toBe('\r\n');
  });
});
