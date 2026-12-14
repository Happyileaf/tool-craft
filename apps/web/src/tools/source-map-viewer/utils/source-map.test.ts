import { describe, expect, it } from 'vitest';
import { decodeMappings, findOriginalPosition, parseSourceMap } from './source-map';

/** 最小可用 Source Map（单 source、含 sourcesContent 与 name） */
const SAMPLE_MAP = {
  version: 3,
  file: 'out.js',
  sourceRoot: '',
  sources: ['input.js'],
  sourcesContent: ['function add(a, b) {\n  return a + b;\n}\n'],
  names: ['add', 'a', 'b'],
  // 两行生成代码的映射
  mappings: 'AAAA,SAASA,IAAI;AACA,SAAUA,GAAG,EAAE',
};

describe('decodeMappings 分行分段与累计量', () => {
  it('分号正确分行、生成列在每行重置为 0', () => {
    const { entries } = decodeMappings(SAMPLE_MAP.mappings);
    const line0 = entries.filter((e) => e.generatedLine === 0);
    const line1 = entries.filter((e) => e.generatedLine === 1);
    expect(line0.length).toBe(3);
    expect(line1.length).toBe(4);
    // 每行第一个段的生成列从 0 累计
    expect(line0[0]?.generatedColumn).toBe(0);
    expect(line1[0]?.generatedColumn).toBe(0);
    // 行内生成列按增量累计：第二行末段列 = 9+3+2 = 14
    expect(line1[line1.length - 1]?.generatedColumn).toBe(14);
  });

  it('五字段段解析出 name 索引，四字段段 nameIndex 为 null', () => {
    const { entries } = decodeMappings(SAMPLE_MAP.mappings);
    // 第一段 AAAA：全 0，含 4 字段，无 name
    expect(entries[0]).toMatchObject({
      generatedLine: 0,
      generatedColumn: 0,
      sourceIndex: 0,
      originalLine: 0,
      originalColumn: 0,
      nameIndex: null,
    });
  });

  it('累计量跨行保持（source/原始行/原始列/name 不被分号重置）', () => {
    const { entries } = decodeMappings(SAMPLE_MAP.mappings);
    // 第二行首段 AACA=[0,0,1,0]：生成列归 0，source 累计仍 0，
    // 原始行在上一行末值基础上 +1，原始列增量 0，累计保持上一行末值 13
    const firstOfLine1 = entries.find((e) => e.generatedLine === 1);
    expect(firstOfLine1?.generatedColumn).toBe(0);
    expect(firstOfLine1?.sourceIndex).toBe(0);
    expect(firstOfLine1?.originalLine).toBe(1);
    expect(firstOfLine1?.originalColumn).toBe(13);
  });

  it('空 mappings 得到空数组', () => {
    expect(decodeMappings('').entries).toEqual([]);
    expect(decodeMappings(';;').entries).toEqual([]);
  });

  it('非法字段数量（2/3 字段）抛错', () => {
    // AA 解为两个值，非法段
    expect(() => decodeMappings('AA')).toThrow(/合法数量/);
  });
});

describe('parseSourceMap 完整解析与校验', () => {
  it('正确解析基本信息与 sourcesContent', () => {
    const map = parseSourceMap(JSON.stringify(SAMPLE_MAP));
    expect(map.version).toBe(3);
    expect(map.file).toBe('out.js');
    expect(map.sources).toEqual(['input.js']);
    expect(map.sourcesContent[0]).toContain('function add');
    expect(map.names).toEqual(['add', 'a', 'b']);
    expect(map.mappings.length).toBe(7);
  });

  it('空输入、非 JSON、缺 version、缺 mappings 给明确错误', () => {
    expect(() => parseSourceMap('')).toThrow(/为空/);
    expect(() => parseSourceMap('{not json')).toThrow(/合法 JSON/);
    expect(() => parseSourceMap(JSON.stringify({ mappings: '' }))).toThrow(/version/);
    expect(() => parseSourceMap(JSON.stringify({ version: 3 }))).toThrow(/mappings/);
  });

  it('非法 VLQ 字符抛错且不泄露原始异常', () => {
    const bad = { version: 3, sources: [], names: [], mappings: 'AA**' };
    expect(() => parseSourceMap(JSON.stringify(bad))).toThrow(/VLQ/);
  });

  it('source 索引越界抛错', () => {
    // AAgB 解为 [0,16,...] 四字段段，source 累计到 16，但 sources 为空
    const bad = { version: 3, sources: [], names: [], mappings: 'AAgBC' };
    expect(() => parseSourceMap(JSON.stringify(bad))).toThrow(/source 索引/);
  });

  it('超大 map 触发截断标记', () => {
    const manyLines = Array.from({ length: 100 }, () => 'AAAA').join(';');
    const map = parseSourceMap(
      JSON.stringify({ version: 3, sources: ['a.js'], names: [], mappings: manyLines }),
    );
    // 默认上限 20000，100 段不会截断
    expect(map.truncated).toBe(false);
    const limited = decodeMappings(manyLines, 10);
    expect(limited.truncated).toBe(true);
    expect(limited.entries).toHaveLength(10);
  });
});

describe('findOriginalPosition 查询', () => {
  const map = parseSourceMap(JSON.stringify(SAMPLE_MAP));

  it('命中：第 1 行第 1 列（1-based）映射到原始 0:0', () => {
    const hit = findOriginalPosition(map, 1, 1);
    expect(hit).not.toBeNull();
    expect(hit?.sourceIndex).toBe(0);
    expect(hit?.originalLine).toBe(0);
    expect(hit?.originalColumn).toBe(0);
  });

  it('列查询返回不超过目标列的最后一个生效映射', () => {
    const hit = findOriginalPosition(map, 1, 100);
    expect(hit).not.toBeNull();
    // 第 1 行最后一个段
    expect(hit?.generatedLine).toBe(0);
  });

  it('未命中：超出范围的行返回 null', () => {
    expect(findOriginalPosition(map, 99, 1)).toBeNull();
  });
});
