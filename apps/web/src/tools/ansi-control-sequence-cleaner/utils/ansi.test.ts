import { describe, expect, it } from 'vitest';
import { cleanAnsiControlSequences, previewAnsiRaw } from './ansi';

const ESC = '\x1b';
const BEL = '\x07';

describe('cleanAnsiControlSequences', () => {
  it('空输入返回空结果和零统计', () => {
    const result = cleanAnsiControlSequences('');

    expect(result.output).toBe('');
    expect(result.totalRemoved).toBe(0);
    expect(result.counts).toEqual({ sgr: 0, csi: 0, osc: 0, other: 0 });
    expect(result.sequences).toEqual([]);
    expect(result.warnings).toEqual([]);
  });

  it('移除 SGR 颜色和样式，并按顺序列出明细', () => {
    const input = `${ESC}[31mred${ESC}[0m ${ESC}[1;4;32mgreen${ESC}[0m`;
    const result = cleanAnsiControlSequences(input);

    expect(result.output).toBe('red green');
    expect(result.totalRemoved).toBe(4);
    expect(result.counts.sgr).toBe(4);
    expect(result.sequences.map((item) => item.command)).toEqual(['m', 'm', 'm', 'm']);
    expect(result.sequences.map((item) => item.raw)).toEqual([
      `${ESC}[31m`,
      `${ESC}[0m`,
      `${ESC}[1;4;32m`,
      `${ESC}[0m`,
    ]);
  });

  it('移除光标、清屏等 CSI 控制但不模拟屏幕状态', () => {
    const input = `first${ESC}[2K\n${ESC}[1Asecond${ESC}[?25l${ESC}[0Jthird`;
    const result = cleanAnsiControlSequences(input);

    expect(result.output).toBe('first\nsecondthird');
    expect(result.counts).toMatchObject({ sgr: 0, csi: 4, osc: 0, other: 0 });
    expect(result.sequences.map((item) => item.command)).toEqual(['K', 'A', 'l', 'J']);
  });

  it('移除 OSC 标题与超链接，支持 BEL 和 ST 结束', () => {
    const input = [
      `${ESC}]0;CI logs${BEL}`,
      `${ESC}]8;;https://example.com${ESC}\\build${ESC}]8;;${ESC}\\`,
      ' passed',
    ].join('');
    const result = cleanAnsiControlSequences(input);

    expect(result.output).toBe('build passed');
    expect(result.counts.osc).toBe(3);
    expect(result.sequences.filter((item) => item.category === 'osc')).toHaveLength(3);
    expect(result.warnings).toEqual([]);
  });

  it('移除其他完整转义，同时保留普通文本', () => {
    const result = cleanAnsiControlSequences(`a${ESC}7b${ESC}8c${ESC}(0x${ESC}(Bd`);

    expect(result.output).toBe('abcxd');
    expect(result.counts.other).toBe(4);
  });

  it('保留 LF、统一 CRLF 为 LF，并保留单独的 CR', () => {
    const result = cleanAnsiControlSequences(
      `${ESC}[32mone\r\ntwo\rthree\nfour${ESC}[0m\r\n`,
    );

    expect(result.output).toBe('one\ntwo\rthree\nfour\n');
  });

  it('孤立 ESC 保留并警告，不吞掉后续普通文本', () => {
    const result = cleanAnsiControlSequences(`before${ESC}\nafter`);

    expect(result.output).toBe(`before${ESC}\nafter`);
    expect(result.totalRemoved).toBe(0);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toMatchObject({ index: 6, code: 'orphan-esc' });
  });

  it('未知双字节 ESC 不被猜测为控制序列，保留 ESC 并警告', () => {
    const result = cleanAnsiControlSequences(`before${ESC}qafter`);

    expect(result.output).toBe(`before${ESC}qafter`);
    expect(result.totalRemoved).toBe(0);
    expect(result.warnings[0]?.code).toBe('unsupported-escape');
  });

  it('字符串末尾的孤立 ESC 也保留并警告', () => {
    const result = cleanAnsiControlSequences(`text${ESC}`);

    expect(result.output).toBe(`text${ESC}`);
    expect(result.warnings).toEqual([
      { id: 1, index: 4, code: 'orphan-esc' },
    ]);
  });

  it('不完整 CSI 只保留 ESC，后续普通文本和有效序列继续处理', () => {
    const result = cleanAnsiControlSequences(`a${ESC}[31\nnext${ESC}[0mb`);

    expect(result.output).toBe(`a${ESC}[31\nnextb`);
    expect(result.counts.sgr).toBe(1);
    expect(result.totalRemoved).toBe(1);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]?.code).toBe('incomplete-sequence');
  });

  it('换行或下一个 ESC 会终止未闭合 OSC 的扫描，不吞掉后续日志', () => {
    const newlineResult = cleanAnsiControlSequences(`${ESC}]0;unfinished\nvisible`);
    expect(newlineResult.output).toBe(`${ESC}]0;unfinished\nvisible`);
    expect(newlineResult.warnings).toHaveLength(1);

    const nextEscResult = cleanAnsiControlSequences(
      `${ESC}]0;unfinished${ESC}[31mred${ESC}[0m`,
    );
    expect(nextEscResult.output).toBe(`${ESC}]0;unfinishedred`);
    expect(nextEscResult.counts.sgr).toBe(2);
    expect(nextEscResult.warnings).toHaveLength(1);
  });

  it('混合输入分别统计四类序列并返回顺序明细', () => {
    const result = cleanAnsiControlSequences(
      `${ESC}[31mA${ESC}[2JB${ESC}]0;title${BEL}C${ESC}7D`,
    );

    expect(result.output).toBe('ABCD');
    expect(result.counts).toEqual({ sgr: 1, csi: 1, osc: 1, other: 1 });
    expect(result.totalRemoved).toBe(4);
    expect(result.sequences.map((item) => item.category)).toEqual([
      'sgr',
      'csi',
      'osc',
      'other',
    ]);
  });

  it('支持常见 8 位 C1 CSI 与 OSC', () => {
    const result = cleanAnsiControlSequences('\u009b31mred\u009b0m\u009d0;title\u009cok');

    expect(result.output).toBe('redok');
    expect(result.counts).toMatchObject({ sgr: 2, osc: 1 });
  });

  it('预览将 ESC 等控制字符转为可见符号并限制长度', () => {
    expect(previewAnsiRaw(`${ESC}[31m`)).toBe('␛[31m');
    expect(previewAnsiRaw('x'.repeat(120), 10)).toBe(`${'x'.repeat(10)}…`);
  });
});
