import { describe, expect, it } from 'vitest';
import {
  formatSampledLines,
  prepareLogLines,
  sampleLogLines,
  samplePreparedLines,
  splitLogLines,
  type SamplingOptions,
} from './sampler';

const LOGS = ['INFO one', 'INFO two', 'WARN three', 'ERROR four', 'INFO five'].join('\n');

function lineNumbers(input: string, options: Partial<SamplingOptions> = {}): number[] {
  return sampleLogLines(input, { count: 3, seed: 'trace-42', ...options }).lines.map(
    (line) => line.lineNumber,
  );
}

describe('log line sampling', () => {
  it('相同输入、参数和种子产生完全一致的结果', () => {
    const first = sampleLogLines(LOGS, { count: 3, seed: 'trace-42' });
    const second = sampleLogLines(LOGS, { count: 3, seed: 'trace-42' });

    expect(second).toEqual(first);
    expect(second.output).toBe(first.output);
  });

  it('不同种子可能得到不同的抽样集合', () => {
    const input = Array.from({ length: 100 }, (_, index) => `line-${index + 1}`).join('\n');
    const seeds = ['seed-a', 'seed-b', 'seed-c', 'seed-d'].map(
      (seed) => sampleLogLines(input, { count: 12, seed }).output,
    );

    expect(new Set(seeds).size).toBeGreaterThan(1);
  });

  it('无放回抽样不重复且数量准确', () => {
    const result = sampleLogLines(LOGS, { count: 4, seed: 20261219 });

    expect(result.sampledCount).toBe(4);
    expect(new Set(result.lines.map((line) => line.lineNumber)).size).toBe(4);
    expect(result.duplicateLineNumbers).toBe(0);
  });

  it('保留从 1 开始的原始行号和原始文本', () => {
    const input = '  first  \n\nthird\n  fourth';
    const result = sampleLogLines(input, {
      count: 2,
      seed: 'line-numbers',
      outputFormat: 'numbered',
    });

    for (const line of result.lines) {
      expect(line.text).toBe(input.split('\n')[line.lineNumber - 1]);
    }
    expect(result.output.split('\n').every((row) => /^\[\d+\] /.test(row))).toBe(true);
  });

  it('即使随机抽取顺序不同，输出仍按原始行号升序排列', () => {
    const input = Array.from({ length: 80 }, (_, index) => `line-${index + 1}`).join('\n');

    for (const seed of ['a', 'b', 'c', 'd', 'e']) {
      const numbers = lineNumbers(input, { count: 20, seed });
      expect(numbers).toEqual([...numbers].sort((a, b) => a - b));
    }
  });

  it('默认排除空行，原始行号不受过滤影响', () => {
    const input = 'first\n   \nthird\n\nfifth';
    const result = sampleLogLines(input, { count: 10, seed: 1 });

    expect(result.totalLines).toBe(5);
    expect(result.blankLineCount).toBe(2);
    expect(result.candidateCount).toBe(3);
    expect(result.lines.map((line) => line.lineNumber)).toEqual([1, 3, 5]);
    expect(result.output).toBe('first\nthird\nfifth');
  });

  it('包含空行时空行可被抽中且保留其位置', () => {
    const input = 'first\n\nthird';
    const result = sampleLogLines(input, {
      count: 3,
      seed: 1,
      includeBlankLines: true,
      outputFormat: 'numbered',
    });

    expect(result.candidateCount).toBe(3);
    expect(result.lines.map((line) => line.lineNumber)).toEqual([1, 2, 3]);
    expect(result.output).toBe('[1] first\n[2] \n[3] third');
  });

  it('样本数大于候选数时提示截断并抽取全部且不重复', () => {
    const result = sampleLogLines('a\n\nb', { count: 99, seed: 'x' });

    expect(result.requestedCount).toBe(99);
    expect(result.candidateCount).toBe(2);
    expect(result.sampledCount).toBe(2);
    expect(result.isCapped).toBe(true);
    expect(result.duplicateLineNumbers).toBe(0);
    expect(result.output).toBe('a\nb');
  });

  it('样本数等于候选数时直接返回全部行', () => {
    const result = sampleLogLines(LOGS, { count: 5, seed: 'different' });

    expect(result.isCapped).toBe(false);
    expect(result.output).toBe(LOGS);
  });

  it('0、负数和非整数样本数抛出明确错误', () => {
    expect(() => sampleLogLines(LOGS, { count: 0, seed: 1 })).toThrow(/大于 0/);
    expect(() => sampleLogLines(LOGS, { count: -2, seed: 1 })).toThrow(/大于 0/);
    expect(() => sampleLogLines(LOGS, { count: 1.5, seed: 1 })).toThrow(/整数/);
  });

  it('空输入和没有非空候选时返回空结果', () => {
    const empty = sampleLogLines('', { count: 3, seed: 1 });
    expect(empty.totalLines).toBe(0);
    expect(empty.candidateCount).toBe(0);
    expect(empty.output).toBe('');
    expect(empty.lines).toEqual([]);

    const blankOnly = sampleLogLines('\n  \n', { count: 3, seed: 1 });
    expect(blankOnly.totalLines).toBe(2);
    expect(blankOnly.candidateCount).toBe(0);
    expect(blankOnly.blankLineCount).toBe(2);
    expect(blankOnly.output).toBe('');
    expect(blankOnly.isCapped).toBe(true);
  });

  it('兼容 CRLF，移除行尾 CR 并保留正确行号', () => {
    const input = 'alpha\r\n\r\ngamma\r\n';
    expect(splitLogLines(input)).toEqual(['alpha', '', 'gamma']);

    const result = sampleLogLines(input, {
      count: 10,
      seed: 1,
      outputFormat: 'numbered',
    });
    expect(result.output).toBe('[1] alpha\n[3] gamma');
    expect(result.output).not.toContain('\r');
  });

  it('支持仅原文与带原始行号前缀两种格式', () => {
    const lines = [
      { lineNumber: 8, text: 'alpha' },
      { lineNumber: 13, text: ' beta ' },
    ];

    expect(formatSampledLines(lines, 'raw')).toBe('alpha\n beta ');
    expect(formatSampledLines(lines, 'numbered')).toBe('[8] alpha\n[13]  beta ');
  });

  it('系统等距抽样无重复、按行号排序且同种子稳定', () => {
    const input = Array.from({ length: 40 }, (_, index) => `line-${index + 1}`).join('\n');
    const options: SamplingOptions = { count: 7, seed: 'systematic', mode: 'systematic' };
    const first = sampleLogLines(input, options);
    const second = sampleLogLines(input, options);

    expect(second).toEqual(first);
    expect(first.sampledCount).toBe(7);
    expect(first.duplicateLineNumbers).toBe(0);
    expect(first.lines.map((line) => line.lineNumber)).toEqual(
      [...new Set(first.lines.map((line) => line.lineNumber))].sort((a, b) => a - b),
    );
  });

  it('可复用预处理结果，统计候选数与空行数', () => {
    const prepared = prepareLogLines('a\n\nb\n');
    const result = samplePreparedLines(prepared, { count: 1, seed: 'same' });

    expect(prepared.totalLines).toBe(3);
    expect(prepared.candidates.map((line) => line.lineNumber)).toEqual([1, 3]);
    expect(result.candidateCount).toBe(2);
    expect(result.sampledCount).toBe(1);
  });
});
